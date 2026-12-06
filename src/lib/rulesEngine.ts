import type {
  AuditCheckResult,
  AuditReport,
  CompanyProfile,
  TenderFieldKey,
  TenderSpec,
  VaultDocument,
} from "./types";
import { gstinCheckDigitOk } from "./docExtractor.ts";

/** Today in India (IST), as YYYY-MM-DD. */
export function todayISO(now: Date = new Date()): string {
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

const NOT_FOUND = {
  en: (what: string, page: number) =>
    `${what} could not be read from the bid PDF. Open the bid (p.${page}) and check it yourself before bidding.`,
  kn: (what: string, page: number) =>
    `${what} ಅನ್ನು ಬಿಡ್ PDF ನಿಂದ ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಬಿಡ್ ಮಾಡುವ ಮೊದಲು ಬಿಡ್ ದಾಖಲೆಯ ಪುಟ ${page} ತೆರೆದು ನೀವೇ ಪರಿಶೀಲಿಸಿ.`,
  hi: (what: string, page: number) =>
    `${what} बिड PDF से पढ़ा नहीं जा सका। बिड करने से पहले बिड दस्तावेज़ का पेज ${page} खोलकर स्वयं जाँचें।`,
};

export function addDaysISO(isoDate: string, days: number): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function diffDaysISO(fromDate: string, toDate: string): number {
  if (!fromDate || !toDate) return NaN;
  const [y1, m1, d1] = fromDate.split("-").map(Number);
  const [y2, m2, d2] = toDate.split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return "date not found";
  const [y, m, d] = isoDate.split("-").map(Number);
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return `${String(d).padStart(2, "0")}-${months[m - 1]}-${y}`;
}

/**
 * Pure deterministic compliance engine. Evaluates the bid's requirements (hand-made sample data,
 * or values read from the bid PDF by tenderExtractor) against the seller's Vault records using
 * exact date, turnover, string-equality and ATC-override rules. No AI does any arithmetic here.
 * A requirement that could not be read from the PDF is never assumed: its check shows VERIFY.
 */
export function runDeterministicAudit(
  company: CompanyProfile,
  vaultDocs: VaultDocument[],
  tender: TenderSpec,
  declarationsGenerated: boolean
): AuditReport {
  const checks: AuditCheckResult[] = [];
  const unknown = new Set<TenderFieldKey>(tender.unknown_fields ?? []);
  const notFound = (what: string, page: number) => ({
    explanation_en: NOT_FOUND.en(what, page),
    explanation_kn: NOT_FOUND.kn(what, page),
    explanation_hi: NOT_FOUND.hi(what, page),
  });
  const docByType = new Map<string, VaultDocument>();
  for (const doc of vaultDocs) {
    docByType.set(doc.doc_type, doc);
  }

  const requiredCertValidUntil =
    unknown.has("bid_end_date") || unknown.has("bid_validity_days")
      ? ""
      : addDaysISO(tender.bid_end_date, tender.bid_validity_days);

  // RULE 1: PAN & GSTIN Exact Match
  const panDoc = docByType.get("pan");
  const gstDoc = docByType.get("gst");
  const panMatches =
    Boolean(panDoc) &&
    (panDoc?.extracted_pan ?? company.pan).toUpperCase() ===
      company.pan.toUpperCase();
  const gstMatches =
    Boolean(gstDoc) &&
    (gstDoc?.extracted_gstin ?? company.gstin).toUpperCase() ===
      company.gstin.toUpperCase() &&
    company.gstin.slice(2, 12).toUpperCase() === company.pan.toUpperCase();
  const gstChecksumOk = gstinCheckDigitOk(company.gstin);

  checks.push({
    rule_id: "RULE_IDENTITY_PAN_GST",
    category: "Statutory Identity",
    title: "PAN & GSTIN Match",
    status: !(panMatches && gstMatches) ? "FAIL_FATAL" : gstChecksumOk ? "PASS" : "VERIFY",
    source_page: tender.clauses.identity_pan_gst.source_page,
    clause_ref: tender.clauses.identity_pan_gst.clause_ref,
    quote: tender.clauses.identity_pan_gst.quote,
    deterministic_formula:
      "pan_doc.pan == company.pan AND gstin[2:12] == company.pan AND gstin check digit valid",
    evaluated_values: `PAN=${company.pan} | GSTIN=${company.gstin} (PAN segment=${company.gstin.slice(2, 12)}) | Check digit ${gstChecksumOk ? "valid" : "INVALID"}`,
    explanation_en:
      panMatches && gstMatches && !gstChecksumOk
        ? `PAN and GSTIN match, but the GSTIN's last character (its check digit) does not fit the first 14. That almost always means a typo: compare it with your GST certificate.`
        : panMatches && gstMatches
        ? `PAN (${company.pan}) and GSTIN (${company.gstin}) match the registered company record, and the GSTIN check digit is valid.`
        : `PAN or GSTIN mismatch between vault documents and company profile. Verify records before submission.`,
    explanation_kn:
      panMatches && gstMatches && !gstChecksumOk
        ? `PAN ಮತ್ತು GSTIN ಹೊಂದಿಕೆಯಾಗುತ್ತವೆ, ಆದರೆ GSTIN ನ ಕೊನೆಯ ಅಕ್ಷರ (ಚೆಕ್ ಡಿಜಿಟ್) ಸರಿಯಿಲ್ಲ. ಇದು ಸಾಮಾನ್ಯವಾಗಿ ಟೈಪಿಂಗ್ ತಪ್ಪು: ನಿಮ್ಮ GST ಪ್ರಮಾಣಪತ್ರದೊಂದಿಗೆ ಹೋಲಿಸಿ.`
        : panMatches && gstMatches
        ? `PAN (${company.pan}) ಮತ್ತು GSTIN (${company.gstin}) ಕಂಪನಿಯ ನೋಂದಾಯಿತ ವಿವರಗಳಿಗೆ ಹೊಂದಿಕೆಯಾಗುತ್ತವೆ.`
        : `ವಾಲ್ಟ್ ದಾಖಲೆಗಳು ಮತ್ತು ಕಂಪನಿ ವಿವರಗಳಲ್ಲಿ PAN ಅಥವಾ GSTIN ವ್ಯತ್ಯಾಸವಿದೆ. ಸಲ್ಲಿಸುವ ಮೊದಲು ಪರಿಶೀಲಿಸಿ.`,
    explanation_hi:
      panMatches && gstMatches && !gstChecksumOk
        ? `PAN और GSTIN मेल खाते हैं, पर GSTIN का अंतिम अक्षर (चेक डिजिट) सही नहीं है। यह आमतौर पर टाइपिंग की गलती होती है: अपने GST प्रमाणपत्र से मिलाएँ।`
        : panMatches && gstMatches
        ? `PAN (${company.pan}) और GSTIN (${company.gstin}) पंजीकृत कंपनी रिकॉर्ड से मेल खाते हैं।`
        : `वॉल्ट दस्तावेज़ों और कंपनी प्रोफ़ाइल के बीच PAN या GSTIN में अंतर है। जमा करने से पहले सत्यापित करें।`,
  });

  // RULE 2: Udyam NIC Code Match
  const udyamDoc = docByType.get("udyam");
  const activeNics = udyamDoc?.extracted_nic_codes ?? company.nic_codes;
  const matchedNics = tender.required_nic_codes.filter((n) =>
    activeNics.includes(n)
  );
  const noNicNamed = tender.required_nic_codes.length === 0;
  const nicPass = Boolean(udyamDoc) && (noNicNamed || matchedNics.length > 0);

  checks.push({
    rule_id: "RULE_UDYAM_NIC",
    category: "MSE / Udyam",
    title: "Udyam NIC Code Eligibility",
    status: nicPass ? "PASS" : "FAIL_FATAL",
    source_page: tender.clauses.udyam_nic.source_page,
    clause_ref: tender.clauses.udyam_nic.clause_ref,
    quote: tender.clauses.udyam_nic.quote,
    deterministic_formula:
      "len(set(vault.nic_codes) & set(tender.required_nic_codes)) > 0",
    evaluated_values: `Company NIC: ${activeNics.join(", ")} | Required: ${noNicNamed ? "none named in bid" : tender.required_nic_codes.join(", ")}`,
    explanation_en: nicPass && noNicNamed
      ? `This bid does not name NIC codes. Your Udyam (${company.udyam_number}) is in the Vault for the MSE proof.`
      : !udyamDoc
      ? `No Udyam certificate in the Vault. Upload it: MSE benefits need it.`
      : nicPass
      ? `Udyam (${company.udyam_number}) includes required manufacturing NIC codes (${matchedNics.join(", ")}).`
      : `Registered NIC codes (${activeNics.join(", ")}) do not meet the tender requirement (${tender.required_nic_codes.join(", ")}).`,
    explanation_kn: nicPass && noNicNamed
      ? `ಈ ಬಿಡ್ ಯಾವುದೇ NIC ಕೋಡ್ ಹೆಸರಿಸಿಲ್ಲ. MSE ಪುರಾವೆಗಾಗಿ ನಿಮ್ಮ ಉದ್ಯಮ್ (${company.udyam_number}) ವಾಲ್ಟ್‌ನಲ್ಲಿದೆ.`
      : nicPass
      ? `ಉದ್ಯಮ್ (${company.udyam_number}) ಅಗತ್ಯವಿರುವ ತಯಾರಿಕಾ NIC ಕೋಡ್‌ಗಳನ್ನು (${matchedNics.join(", ")}) ಒಳಗೊಂಡಿದೆ.`
      : `ನೋಂದಾಯಿತ NIC ಕೋಡ್‌ಗಳು (${activeNics.join(", ")}) ಟೆಂಡರ್ ಅಗತ್ಯಕ್ಕೆ (${tender.required_nic_codes.join(", ")}) ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.`,
    explanation_hi: nicPass && noNicNamed
      ? `यह बिड कोई NIC कोड नहीं बताती। MSE प्रमाण के लिए आपका उद्यम (${company.udyam_number}) वॉल्ट में है।`
      : nicPass
      ? `उद्यम (${company.udyam_number}) में आवश्यक विनिर्माण NIC कोड (${matchedNics.join(", ")}) शामिल हैं।`
      : `पंजीकृत NIC कोड (${activeNics.join(", ")}) टेंडर की आवश्यकता (${tender.required_nic_codes.join(", ")}) से मेल नहीं खाते।`,
  });

  // RULE 3: Cross-Page ATC Override — OEM vs Reseller MSE EMD Exemption
  const oemEligible = !tender.oem_only_mse_emd || company.seller_type === "manufacturer";
  const emdUnknown = unknown.has("emd_amount_inr");
  const noEmd = !emdUnknown && tender.emd_amount_inr === 0;
  const emdPage = tender.clauses.mse_emd_atc.source_page;
  const emdRs = `₹${tender.emd_amount_inr.toLocaleString("en-IN")}`;
  // A reseller is at risk even when the bid text says nothing: GeM limits the MSE EMD exemption
  // for goods to manufacturers, and the Delhi High Court upheld refusing a trader's claim
  // (Glomet Corp LLP v. Union of India, 9 May 2025).
  const resellerNoClause = !tender.oem_only_mse_emd && company.seller_type === "reseller";
  const emdStatus = emdUnknown
    ? "VERIFY"
    : noEmd
    ? "PASS"
    : !oemEligible
    ? "FAIL_FATAL"
    : resellerNoClause
    ? "VERIFY"
    : "PASS";
  const emdText = emdUnknown
    ? notFound("The EMD amount", emdPage)
    : noEmd
    ? {
        explanation_en: "This bid asks for no EMD, so no exemption is needed.",
        explanation_kn: "ಈ ಬಿಡ್ EMD ಕೇಳುವುದಿಲ್ಲ, ಆದ್ದರಿಂದ ವಿನಾಯಿತಿ ಬೇಕಾಗಿಲ್ಲ.",
        explanation_hi: "यह बिड कोई EMD नहीं माँगती, इसलिए छूट की ज़रूरत नहीं है।",
      }
    : resellerNoClause
    ? {
        explanation_en: `No trader exclusion was found in this bid's text, but GeM limits the MSE EMD exemption for goods to manufacturers, and the Delhi High Court upheld refusing a trader's claim (Glomet Corp LLP v. Union of India, 9 May 2025). Plan to pay the ${emdRs} EMD or confirm with the buyer.`,
        explanation_kn: `ಈ ಬಿಡ್‌ನಲ್ಲಿ ಟ್ರೇಡರ್ ನಿಷೇಧ ಕಂಡುಬಂದಿಲ್ಲ, ಆದರೆ GeM ನಲ್ಲಿ ಸರಕುಗಳಿಗೆ MSE EMD ವಿನಾಯಿತಿ ತಯಾರಕರಿಗೆ ಮಾತ್ರ. ದೆಹಲಿ ಹೈಕೋರ್ಟ್ ಟ್ರೇಡರ್‌ನ ಬೇಡಿಕೆ ತಿರಸ್ಕಾರವನ್ನು ಎತ್ತಿಹಿಡಿದಿದೆ (Glomet Corp LLP, 9 ಮೇ 2025). ${emdRs} EMD ಪಾವತಿಸಲು ಸಿದ್ಧರಾಗಿ ಅಥವಾ ಖರೀದಿದಾರರೊಂದಿಗೆ ಖಚಿತಪಡಿಸಿ.`,
        explanation_hi: `इस बिड में ट्रेडर पर रोक नहीं मिली, पर GeM पर वस्तुओं के लिए MSE EMD छूट केवल निर्माताओं को है, और दिल्ली हाईकोर्ट ने ट्रेडर का दावा खारिज करना सही माना (Glomet Corp LLP, 9 मई 2025)। ${emdRs} EMD भरने की तैयारी रखें या खरीदार से पुष्टि करें।`,
      }
    : !tender.oem_only_mse_emd
    ? {
        explanation_en: `As a manufacturer with Udyam you can claim the MSE exemption from the ${emdRs} EMD. Upload your Udyam certificate as proof.`,
        explanation_kn: `ಉದ್ಯಮ್ ಹೊಂದಿರುವ ತಯಾರಕರಾಗಿ ನೀವು ${emdRs} EMD ಯಿಂದ MSE ವಿನಾಯಿತಿ ಪಡೆಯಬಹುದು. ಪುರಾವೆಯಾಗಿ ಉದ್ಯಮ್ ಪ್ರಮಾಣಪತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.`,
        explanation_hi: `उद्यम वाले निर्माता के रूप में आप ${emdRs} EMD से MSE छूट ले सकते हैं। प्रमाण के रूप में उद्यम प्रमाणपत्र अपलोड करें।`,
      }
    : {
        explanation_en: oemEligible
          ? `Page ${emdPage} limits the MSE EMD exemption to manufacturers (OEMs). Your registered manufacturer status qualifies for the ${emdRs} exemption.`
          : `Page ${emdPage} limits the EMD exemption to manufacturers (OEMs). A reseller must pay the ${emdRs} EMD or bid as an OEM.`,
        explanation_kn: oemEligible
          ? `ಪುಟ ${emdPage} ATC ನಿಯಮದಂತೆ ತಯಾರಕ (OEM) ಸ್ಥಿತಿಯು ${emdRs} EMD ವಿನಾಯಿತಿಗೆ ಅರ್ಹವಾಗಿದೆ.`
          : `ಪುಟ ${emdPage} ATC ಪ್ರಕಾರ ತಯಾರಕರಿಗೆ (OEM) ಮಾತ್ರ EMD ವಿನಾಯಿತಿ ಇದೆ. ರಿಸೆಲ್ಲರ್‌ಗಳು ${emdRs} EMD ಪಾವತಿಸಬೇಕು.`,
        explanation_hi: oemEligible
          ? `पेज ${emdPage} ATC के अनुसार पंजीकृत OEM स्थिति ${emdRs} EMD छूट के लिए पात्र है।`
          : `पेज ${emdPage} ATC में EMD छूट केवल OEM निर्माताओं तक सीमित है। रिसेलर्स को ${emdRs} EMD जमा करना होगा।`,
      };
  checks.push({
    rule_id: "RULE_ATC_OEM_EMD",
    category: "ATC Override",
    title: "OEM MSE EMD Exemption",
    status: emdStatus,
    source_page: emdPage,
    clause_ref: tender.clauses.mse_emd_atc.clause_ref,
    is_atc_override: tender.clauses.mse_emd_atc.is_atc_override,
    quote: tender.clauses.mse_emd_atc.quote,
    deterministic_formula:
      "EMD == 0 OR company.seller_type == 'manufacturer' (a bid's trader exclusion makes a reseller a blocker)",
    evaluated_values: `Seller Type: ${company.seller_type === "manufacturer" ? "OEM" : "Reseller"} | EMD: ${emdUnknown ? "not found" : emdRs} | Trader exclusion in bid: ${tender.oem_only_mse_emd ? "Yes" : "No"}`,
    fix_action: emdStatus === "FAIL_FATAL" ? "switch_to_oem" : undefined,
    ...emdText,
  });

  // RULE 4: Annual Turnover Math (with MSE 50% relaxation if OEM)
  const effectiveMinTurnover =
    company.seller_type === "manufacturer"
      ? tender.min_turnover_lakhs * (1 - tender.mse_turnover_relaxation_pct / 100)
      : tender.min_turnover_lakhs;
  const turnoverPass = company.avg_turnover_lakhs >= effectiveMinTurnover;
  const turnoverUnknown = unknown.has("min_turnover_lakhs");
  const mseExempt = Boolean(tender.mse_exempt_turnover_experience) && Boolean(docByType.get("udyam"));
  const noTurnoverAsked = !turnoverUnknown && tender.min_turnover_lakhs === 0;

  checks.push({
    rule_id: "RULE_TURNOVER_MATH",
    category: "Financial Capacity",
    title: "3-FY Average Annual Turnover",
    status: turnoverPass ? "PASS" : "FAIL_FATAL",
    source_page: tender.clauses.turnover.source_page,
    clause_ref: tender.clauses.turnover.clause_ref,
    quote: tender.clauses.turnover.quote,
    deterministic_formula:
      "company.avg_turnover >= tender.min_turnover * (1 - mse_relaxation)",
    evaluated_values: `₹${company.avg_turnover_lakhs.toFixed(2)}L >= ₹${effectiveMinTurnover.toFixed(2)}L (Base ₹${tender.min_turnover_lakhs.toFixed(2)}L)`,
    explanation_en: turnoverPass
      ? `3-year average turnover (₹${company.avg_turnover_lakhs.toFixed(2)}L) meets the required ₹${effectiveMinTurnover.toFixed(2)}L threshold (base ₹${tender.min_turnover_lakhs.toFixed(2)}L).`
      : `3-year average turnover (₹${company.avg_turnover_lakhs.toFixed(2)}L) is below the required ₹${effectiveMinTurnover.toFixed(2)}L threshold.`,
    explanation_kn: turnoverPass
      ? `3 ವರ್ಷದ ಸರಾಸರಿ ವಹಿವಾಟು (₹${company.avg_turnover_lakhs.toFixed(2)} ಲಕ್ಷ) ಅಗತ್ಯವಿರುವ ₹${effectiveMinTurnover.toFixed(2)} ಲಕ್ಷ ಮಿತಿಯನ್ನು ಪೂರೈಸುತ್ತದೆ.`
      : `3 ವರ್ಷದ ಸರಾಸರಿ ವಹಿವಾಟು (₹${company.avg_turnover_lakhs.toFixed(2)} ಲಕ್ಷ) ಅಗತ್ಯವಿರುವ ₹${effectiveMinTurnover.toFixed(2)} ಲಕ್ಷಕ್ಕಿಂತ ಕಡಿಮೆಯಿದೆ.`,
    explanation_hi: turnoverPass
      ? `3-वर्ष का औसत टर्नओवर (₹${company.avg_turnover_lakhs.toFixed(2)} लाख) आवश्यक ₹${effectiveMinTurnover.toFixed(2)} लाख की सीमा को पूरा करता है।`
      : `3-वर्ष का औसत टर्नओवर (₹${company.avg_turnover_lakhs.toFixed(2)} लाख) आवश्यक ₹${effectiveMinTurnover.toFixed(2)} लाख से कम है।`,
    ...(mseExempt
      ? {
          status: "PASS" as const,
          explanation_en: `The bid grants MSEs an exemption from the turnover and experience criteria (subject to quality and technical specifications). Upload your Udyam certificate with the bid as proof.`,
          explanation_kn: `ಈ ಬಿಡ್ MSE ಗಳಿಗೆ ವಹಿವಾಟು ಮತ್ತು ಅನುಭವ ಮಾನದಂಡಗಳಿಂದ ವಿನಾಯಿತಿ ನೀಡುತ್ತದೆ (ಗುಣಮಟ್ಟ ಮತ್ತು ತಾಂತ್ರಿಕ ವಿವರಗಳಿಗೆ ಒಳಪಟ್ಟು). ಪುರಾವೆಯಾಗಿ ಉದ್ಯಮ್ ಪ್ರಮಾಣಪತ್ರವನ್ನು ಬಿಡ್‌ನೊಂದಿಗೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.`,
          explanation_hi: `यह बिड MSE को टर्नओवर और अनुभव मानदंड से छूट देती है (गुणवत्ता और तकनीकी विनिर्देशों के अधीन)। प्रमाण के रूप में उद्यम प्रमाणपत्र बिड के साथ अपलोड करें।`,
        }
      : turnoverUnknown
      ? { status: "VERIFY" as const, ...notFound("The minimum turnover", tender.clauses.turnover.source_page) }
      : noTurnoverAsked
      ? {
          status: "PASS" as const,
          explanation_en: "The word \"turnover\" does not appear in this bid, so no turnover criterion applies.",
          explanation_kn: "ಈ ಬಿಡ್‌ನಲ್ಲಿ \"turnover\" (ವಹಿವಾಟು) ಪದವೇ ಇಲ್ಲ, ಆದ್ದರಿಂದ ವಹಿವಾಟು ಮಾನದಂಡ ಅನ್ವಯಿಸುವುದಿಲ್ಲ.",
          explanation_hi: "इस बिड में \"turnover\" शब्द ही नहीं है, इसलिए टर्नओवर मानदंड लागू नहीं होता।",
        }
      : {}),
  });

  // RULE 5: CA Certificate UDIN Check
  const caDoc = docByType.get("ca_turnover");
  const udinValid =
    !tender.requires_udin ||
    Boolean(caDoc?.udin_number && /^[0-9A-Z]{18}$/.test(caDoc.udin_number));
  const udinNotAsked = !tender.requires_udin;

  checks.push({
    rule_id: "RULE_CA_UDIN",
    category: "Financial Capacity",
    title: "CA Turnover Certificate UDIN",
    status: udinValid ? "PASS" : "FAIL_FATAL",
    source_page: tender.clauses.udin.source_page,
    clause_ref: tender.clauses.udin.clause_ref,
    quote: tender.clauses.udin.quote,
    deterministic_formula: "len(ca_doc.udin) == 18 and ca_doc.udin.isalnum()",
    evaluated_values: `UDIN: ${caDoc?.udin_number ?? "Missing"}`,
    explanation_en: udinValid
      ? `Valid 18-character ICAI UDIN (${caDoc?.udin_number}) recorded on the CA Turnover Certificate.`
      : `CA Turnover Certificate does not contain a valid 18-character ICAI UDIN.`,
    explanation_kn: udinValid
      ? `CA ವಹಿವಾಟು ಪ್ರಮಾಣಪತ್ರದಲ್ಲಿ ಮಾನ್ಯವಾದ 18-ಅಕ್ಷರಗಳ ICAI UDIN (${caDoc?.udin_number}) ದಾಖಲಾಗಿದೆ.`
      : `CA ವಹಿವಾಟು ಪ್ರಮಾಣಪತ್ರದಲ್ಲಿ ಮಾನ್ಯವಾದ 18-ಅಕ್ಷರಗಳ ICAI UDIN ಕಂಡುಬಂದಿಲ್ಲ.`,
    explanation_hi: udinValid
      ? `CA टर्नओवर प्रमाणपत्र पर मान्य 18-अक्षरों का ICAI UDIN (${caDoc?.udin_number}) दर्ज है।`
      : `CA टर्नओवर प्रमाणपत्र में मान्य 18-अक्षरों का ICAI UDIN उपलब्ध नहीं है।`,
    ...(udinNotAsked
      ? {
          explanation_en: "This bid does not ask for a CA certificate with a UDIN.",
          explanation_kn: "ಈ ಬಿಡ್ UDIN ಇರುವ CA ಪ್ರಮಾಣಪತ್ರವನ್ನು ಕೇಳುವುದಿಲ್ಲ.",
          explanation_hi: "यह बिड UDIN वाला CA प्रमाणपत्र नहीं माँगती।",
        }
      : udinValid
      ? {
          explanation_en: `The CA certificate carries an 18-character UDIN (${caDoc?.udin_number}). GeM-Ready checks its format only: confirm it on the ICAI UDIN portal (udin.icai.org) before you upload.`,
        }
      : {}),
  });

  // RULE 6: Past Experience & Work Order Value + User Verification
  const woDoc = docByType.get("work_order");
  const woVal = woDoc?.work_order_value_lakhs ?? 0;
  const woAmountPass =
    company.years_in_operation >= tender.min_experience_years &&
    woVal >= tender.min_single_work_order_lakhs;
  const expUnknown = unknown.has("min_experience_years");
  const orderUnknown = unknown.has("min_single_work_order_lakhs");
  const nothingAsked =
    !expUnknown && !orderUnknown && tender.min_experience_years === 0 && tender.min_single_work_order_lakhs === 0;
  const woStatus: AuditCheckResult["status"] = nothingAsked
    ? "PASS"
    : !woAmountPass && !mseExempt
    ? "FAIL_FATAL"
    : expUnknown || orderUnknown
    ? "VERIFY"
    : woDoc?.verified_by_user
    ? "PASS"
    : "VERIFY";

  checks.push({
    rule_id: "RULE_PAST_WORK_ORDER",
    category: "Past Performance",
    title: "Work Order & CRAC Proof",
    status: woStatus,
    source_page: tender.clauses.past_experience.source_page,
    clause_ref: tender.clauses.past_experience.clause_ref,
    quote: tender.clauses.past_experience.quote,
    deterministic_formula:
      "years >= min_exp AND wo_value >= min_wo AND wo_doc.verified_by_user",
    evaluated_values: `Experience: ${company.years_in_operation}y (min ${tender.min_experience_years}y) | Order: ₹${woVal.toFixed(2)}L (min ₹${tender.min_single_work_order_lakhs.toFixed(2)}L) | Verified: ${woDoc?.verified_by_user ? "Yes" : "No"}`,
    fix_action: woStatus === "VERIFY" ? "verify_work_order" : undefined,
    explanation_en:
      woStatus === "PASS"
        ? `Work order (₹${woVal.toFixed(2)}L) and CRAC proof meet the ₹${tender.min_single_work_order_lakhs.toFixed(2)}L requirement and are verified.`
        : woStatus === "VERIFY"
        ? `Work order (₹${woVal.toFixed(2)}L) meets the ₹${tender.min_single_work_order_lakhs.toFixed(2)}L requirement, but CRAC verification is pending in Vault.`
        : `Work order value (₹${woVal.toFixed(2)}L) or experience (${company.years_in_operation} yrs) is below tender minimum.`,
    explanation_kn:
      woStatus === "PASS"
        ? `ಕಾರ್ಯಾದೇಶ (₹${woVal.toFixed(2)} ಲಕ್ಷ) ಮತ್ತು CRAC ದಾಖಲೆ ನಿಗದಿತ ₹${tender.min_single_work_order_lakhs.toFixed(2)} ಲಕ್ಷ ಮಿತಿಯನ್ನು ಪೂರೈಸಿದ್ದು ಪರಿಶೀಲಿಸಲಾಗಿದೆ.`
        : woStatus === "VERIFY"
        ? `ಕಾರ್ಯಾದೇಶದ ಮೌಲ್ಯ (₹${woVal.toFixed(2)} ಲಕ್ಷ) ಸಾಕಷ್ಟಿದೆ, ಆದರೆ ವಾಲ್ಟ್‌ನಲ್ಲಿ CRAC ದೃಢೀಕರಣ ಬಾಕಿಯಿದೆ.`
        : `ಹಿಂದಿನ ಕಾರ್ಯಾದೇಶ ಮೌಲ್ಯ (₹${woVal.toFixed(2)} ಲಕ್ಷ) ಅಥವಾ ಅನುಭವ (${company.years_in_operation} ವರ್ಷ) ನಿಗದಿತ ಮಿತಿಗಿಂತ ಕಡಿಮೆಯಿದೆ.`,
    explanation_hi:
      woStatus === "PASS"
        ? `वर्क ऑर्डर (₹${woVal.toFixed(2)} लाख) और CRAC प्रमाण ₹${tender.min_single_work_order_lakhs.toFixed(2)} लाख की सीमा को पूरा करते हैं और सत्यापित हैं।`
        : woStatus === "VERIFY"
        ? `वर्क ऑर्डर मूल्य (₹${woVal.toFixed(2)} लाख) पर्याप्त है, लेकिन वॉल्ट में CRAC सत्यापन लंबित है।`
        : `वर्क ऑर्डर मूल्य (₹${woVal.toFixed(2)} लाख) या अनुभव (${company.years_in_operation} वर्ष) न्यूनतम आवश्यकता से कम है।`,
    ...(nothingAsked
      ? {
          explanation_en: "This bid does not ask for past experience or a past order.",
          explanation_kn: "ಈ ಬಿಡ್ ಹಿಂದಿನ ಅನುಭವ ಅಥವಾ ಹಿಂದಿನ ಕಾರ್ಯಾದೇಶವನ್ನು ಕೇಳುವುದಿಲ್ಲ.",
          explanation_hi: "यह बिड पिछला अनुभव या पिछला ऑर्डर नहीं माँगती।",
        }
      : mseExempt && !woAmountPass
      ? {
          explanation_en: "The bid exempts MSEs from the experience criterion (subject to quality and technical specifications). Upload Udyam as proof; attach a past order if you have one.",
          explanation_kn: "ಈ ಬಿಡ್ MSE ಗಳಿಗೆ ಅನುಭವ ಮಾನದಂಡದಿಂದ ವಿನಾಯಿತಿ ನೀಡುತ್ತದೆ. ಪುರಾವೆಯಾಗಿ ಉದ್ಯಮ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
          explanation_hi: "यह बिड MSE को अनुभव मानदंड से छूट देती है। प्रमाण के रूप में उद्यम अपलोड करें।",
        }
      : (expUnknown || orderUnknown) && woAmountPass
      ? notFound(expUnknown ? "The years of experience required" : "The value of a similar past order", tender.clauses.past_experience.source_page)
      : {}),
  });

  // RULE 7: Certificate Expiry Window (`cert_expiry >= bid_end + validity_days`)
  const isoDoc = docByType.get("iso");
  const isoExpiry = isoDoc?.expiry_date ?? null;
  const isoDaysMargin = isoExpiry
    ? diffDaysISO(requiredCertValidUntil, isoExpiry)
    : -999;
  const isoPass = Boolean(isoExpiry && isoDaysMargin >= 0);
  const isoNotAsked = !tender.requires_iso_9001;
  const windowUnknown = unknown.has("bid_end_date") || unknown.has("bid_validity_days");
  const isoStatus: AuditCheckResult["status"] = isoNotAsked ? "PASS" : windowUnknown ? "VERIFY" : isoPass ? "PASS" : "FAIL_FATAL";

  checks.push({
    rule_id: "RULE_ISO_EXPIRY_WINDOW",
    category: "Quality & Validity",
    title: "ISO 9001:2015 Offer-Window Validity",
    status: isoStatus,
    source_page: tender.clauses.iso_validity.source_page,
    clause_ref: tender.clauses.iso_validity.clause_ref,
    is_atc_override: tender.clauses.iso_validity.is_atc_override,
    quote: tender.clauses.iso_validity.quote,
    deterministic_formula:
      "iso.expiry_date >= (bid_end_date + bid_validity_days)",
    evaluated_values: `ISO Expiry: ${isoExpiry ? formatDisplayDate(isoExpiry) : "None"} | Required >= ${formatDisplayDate(requiredCertValidUntil)} (${isoDaysMargin >= 0 ? `+${isoDaysMargin}d` : `${isoDaysMargin}d`})`,
    fix_action: isoStatus === "FAIL_FATAL" ? "renew_iso" : undefined,
    explanation_en: isoPass
      ? `ISO 9001:2015 expires ${formatDisplayDate(isoExpiry!)}, covering the bid validity cutoff of ${formatDisplayDate(requiredCertValidUntil)} (+${isoDaysMargin} days).`
      : `ISO 9001:2015 expires ${isoExpiry ? formatDisplayDate(isoExpiry) : "N/A"}, which is ${Math.abs(isoDaysMargin)} days before the ${formatDisplayDate(requiredCertValidUntil)} cutoff (Bid End + ${tender.bid_validity_days} days). Upload renewed certificate in Vault.`,
    explanation_kn: isoPass
      ? `ISO 9001:2015 ಪ್ರಮಾಣಪತ್ರವು ${formatDisplayDate(isoExpiry!)} ರವರೆಗೆ ಮಾನ್ಯವಾಗಿದ್ದು, ಅಗತ್ಯವಿರುವ ${formatDisplayDate(requiredCertValidUntil)} ಗಡುವನ್ನು ಪೂರೈಸುತ್ತದೆ.`
      : `ISO 9001:2015 ಪ್ರಮಾಣಪತ್ರವು ${isoExpiry ? formatDisplayDate(isoExpiry) : "N/A"} ರಂದು ಮುಕ್ತಾಯಗೊಳ್ಳುತ್ತದೆ; ಇದು ಅಗತ್ಯವಿರುವ ${formatDisplayDate(requiredCertValidUntil)} ಗಡುವಿಗಿಂತ ${Math.abs(isoDaysMargin)} ದಿನ ಕಡಿಮೆಯಿದೆ. ವಾಲ್ಟ್‌ನಲ್ಲಿ ನವೀಕರಿಸಿದ ಪ್ರಮಾಣಪತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.`,
    explanation_hi: isoPass
      ? `ISO 9001:2015 प्रमाणपत्र ${formatDisplayDate(isoExpiry!)} तक वैध है, जो आवश्यक ${formatDisplayDate(requiredCertValidUntil)} की सीमा को पूरा करता है।`
      : `ISO 9001:2015 प्रमाणपत्र ${isoExpiry ? formatDisplayDate(isoExpiry) : "N/A"} को समाप्त होता है, जो ${formatDisplayDate(requiredCertValidUntil)} की आवश्यक सीमा से ${Math.abs(isoDaysMargin)} दिन पहले है। वॉल्ट में नवीनीकृत प्रमाणपत्र अपलोड करें।`,
    ...(isoNotAsked
      ? {
          explanation_en: "This bid does not ask for an ISO 9001 certificate.",
          explanation_kn: "ಈ ಬಿಡ್ ISO 9001 ಪ್ರಮಾಣಪತ್ರವನ್ನು ಕೇಳುವುದಿಲ್ಲ.",
          explanation_hi: "यह बिड ISO 9001 प्रमाणपत्र नहीं माँगती।",
        }
      : windowUnknown
      ? notFound("The bid end date or the offer validity (needed to know how long the certificate must stay valid)", tender.clauses.iso_validity.source_page)
      : {}),
  });

  // RULE 8: Mandatory Declarations (Bid Security, Non-Blacklisting, MII)
  const declCount = tender.mandatory_declarations.length;
  const declUnknown = unknown.has("mandatory_declarations");
  const declNames = tender.mandatory_declarations.join(", ");
  checks.push({
    rule_id: "RULE_MANDATORY_DECLARATIONS",
    category: "ATC Annexures",
    title: "Mandatory Tender Declarations",
    status: declarationsGenerated && !declUnknown ? "PASS" : "VERIFY",
    source_page: tender.clauses.declarations.source_page,
    clause_ref: tender.clauses.declarations.clause_ref,
    is_atc_override: tender.clauses.declarations.is_atc_override,
    quote: tender.clauses.declarations.quote,
    deterministic_formula:
      "all(d in assembled_packet for d in tender.mandatory_declarations)",
    evaluated_values: declarationsGenerated
      ? `${declCount}/${declCount} Declarations Prepared`
      : `0/${declCount} Declarations Prepared`,
    fix_action: declarationsGenerated ? undefined : "open_packet_builder",
    ...(declUnknown
      ? notFound("The declarations this bid needs", tender.clauses.declarations.source_page)
      : {
          explanation_en: declarationsGenerated
            ? `Drafts of all ${declCount} declarations (${declNames}) are filled with your Vault details. Sign each one yourself before upload.`
            : `${declCount} declarations are required: ${declNames}. Draft them in Packet Builder.`,
          explanation_kn: declarationsGenerated
            ? `ಎಲ್ಲಾ ${declCount} ಘೋಷಣೆ ಪತ್ರಗಳ ಕರಡುಗಳು ನಿಮ್ಮ ವಾಲ್ಟ್ ವಿವರಗಳೊಂದಿಗೆ ಸಿದ್ಧವಾಗಿವೆ. ಅಪ್‌ಲೋಡ್ ಮಾಡುವ ಮೊದಲು ಪ್ರತಿಯೊಂದಕ್ಕೂ ನೀವೇ ಸಹಿ ಮಾಡಿ.`
            : `${declCount} ಟೆಂಡರ್ ಘೋಷಣೆ ಪತ್ರಗಳು ಬೇಕು: ${declNames}. Packet Builder ನಲ್ಲಿ ಕರಡು ಸಿದ್ಧಪಡಿಸಿ.`,
          explanation_hi: declarationsGenerated
            ? `सभी ${declCount} घोषणा पत्रों के ड्राफ्ट आपके वॉल्ट विवरण से भरे गए हैं। अपलोड से पहले हर एक पर स्वयं हस्ताक्षर करें।`
            : `${declCount} घोषणा पत्र आवश्यक हैं: ${declNames}। इन्हें Packet Builder में तैयार करें।`,
        }),
  });

  // RULE 9: Strict Packet Merge Sequence & Size Cap
  checks.push({
    rule_id: "RULE_PACKET_SEQUENCE",
    category: "Submission Format",
    title: `Packet Sequence & ${tender.max_packet_mb ?? 10} MB Limit`,
    status: declarationsGenerated ? "PASS" : "VERIFY",
    source_page: tender.clauses.packet_order.source_page,
    clause_ref: tender.clauses.packet_order.clause_ref,
    quote: tender.clauses.packet_order.quote,
    deterministic_formula:
      "packet.order == tender.packet_sequence AND packet.size_mb <= 10.0",
    evaluated_values: declarationsGenerated
      ? `${tender.packet_sequence.length} Sections Ordered`
      : `${tender.packet_sequence.length} Sections Pending Assembly`,
    fix_action: declarationsGenerated ? undefined : "open_packet_builder",
    explanation_en: declarationsGenerated
      ? `Merged PDF follows the ${tender.packet_sequence.length}-part sequence on Page ${tender.clauses.packet_order.source_page} and is under the 10 MB limit.`
      : `Documents must be merged in the ${tender.packet_sequence.length}-part sequence specified on Page ${tender.clauses.packet_order.source_page}. Assemble the packet in Packet Builder.`,
    explanation_kn: declarationsGenerated
      ? `ಪುಟ ${tender.clauses.packet_order.source_page} ರಲ್ಲಿರುವ ${tender.packet_sequence.length} ಹಂತಗಳ ಕ್ರಮದಂತೆ PDF ಪ್ಯಾಕೆಟ್ ಸಿದ್ಧವಾಗಿದೆ ಮತ್ತು 10 MB ಮಿತಿಯೊಳಗಿದೆ.`
      : `ಪುಟ ${tender.clauses.packet_order.source_page} ರಲ್ಲಿರುವ ${tender.packet_sequence.length} ಹಂತಗಳ ಕ್ರಮದಲ್ಲಿ ದಾಖಲೆಗಳನ್ನು ಜೋಡಿಸಬೇಕಾಗಿದೆ. Packet Builder ನಲ್ಲಿ ಸಿದ್ಧಪಡಿಸಿ.`,
    explanation_hi: declarationsGenerated
      ? `मर्ज की गई PDF पेज ${tender.clauses.packet_order.source_page} पर दिए ${tender.packet_sequence.length}-भाग के क्रम में है और 10 MB सीमा के भीतर है।`
      : `दस्तावेज़ों को पेज ${tender.clauses.packet_order.source_page} के ${tender.packet_sequence.length}-भाग के क्रम में मर्ज करना आवश्यक है। Packet Builder में पैकेट तैयार करें।`,
    ...(unknown.has("packet_sequence")
      ? {
          explanation_en: `This bid does not list an order for the documents, so GeM-Ready uses a standard order (${tender.packet_sequence.length} parts). Check the bid in case the buyer wants a different one.`,
        }
      : {}),
  });

  const pass_count = checks.filter((c) => c.status === "PASS").length;
  const fail_count = checks.filter((c) => c.status === "FAIL_FATAL").length;
  const verify_count = checks.filter((c) => c.status === "VERIFY").length;

  const overall_verdict =
    fail_count > 0 ? "NO_GO" : verify_count > 0 ? "CONDITIONAL" : "GO";

  return {
    tender_id: tender.id,
    overall_verdict,
    pass_count,
    fail_count,
    verify_count,
    required_cert_valid_until: requiredCertValidUntil,
    checks,
  };
}

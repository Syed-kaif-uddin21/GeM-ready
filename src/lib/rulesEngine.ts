import type {
  AuditCheckResult,
  AuditReport,
  CompanyProfile,
  TenderFieldKey,
  TenderSpec,
  VaultDocument,
} from "./types";
import { gstinCheckDigitOk } from "./docExtractor.ts";
import { representationDays, representationDeadline } from "./atcReview.ts";
import { evaluateAtcRequirements } from "./atcRequirements.ts";
import { fixFields, type FixKey } from "./auditFixes.ts";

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
  const docPan = (panDoc?.extracted_pan ?? company.pan ?? "").trim().toUpperCase();
  const docGstin = (gstDoc?.extracted_gstin ?? company.gstin ?? "").trim().toUpperCase();
  const compPan = (company.pan ?? "").trim().toUpperCase();
  const compGstin = (company.gstin ?? "").trim().toUpperCase();
  const effectivePan = docPan || compPan;
  const effectiveGstin = docGstin || compGstin;
  const gstPanSegment = effectiveGstin.length >= 12 ? effectiveGstin.slice(2, 12) : "";

  const panMatches = Boolean(panDoc) && effectivePan === compPan && Boolean(compPan);
  const gstMatches =
    Boolean(gstDoc) &&
    effectiveGstin === compGstin &&
    Boolean(gstPanSegment) &&
    gstPanSegment === compPan;
  const gstChecksumOk = gstinCheckDigitOk(effectiveGstin || compGstin);

  const panText = effectivePan || "not set";
  const gstText = effectiveGstin || "not set";
  const identityStatus: AuditCheckResult["status"] =
    !(panMatches && gstMatches) ? "FAIL_FATAL" : gstChecksumOk ? "PASS" : "VERIFY";

  const hasPanGstinSegmentDiff =
    Boolean(effectivePan) && Boolean(gstPanSegment) && effectivePan !== gstPanSegment;

  checks.push({
    rule_id: "RULE_IDENTITY_PAN_GST",
    category: "Statutory Identity",
    title: "PAN & GSTIN Match",
    status: identityStatus,
    source_page: tender.clauses.identity_pan_gst.source_page,
    clause_ref: tender.clauses.identity_pan_gst.clause_ref,
    is_atc_override: tender.clauses.identity_pan_gst.is_atc_override,
    quote: tender.clauses.identity_pan_gst.quote,
    takeaway:
      identityStatus === "PASS"
        ? `${panText} · Verified`
        : hasPanGstinSegmentDiff
        ? `PAN ${effectivePan} ≠ GSTIN PAN ${gstPanSegment}`
        : !panDoc && !gstDoc
        ? "Missing PAN & GST certificates in Vault"
        : !panDoc
        ? "Missing PAN Card in Vault"
        : !gstDoc
        ? "Missing GST Certificate in Vault"
        : !gstChecksumOk
        ? "GSTIN check digit mismatch"
        : "PAN / GSTIN mismatch across Vault",
    requirement_summary: "Active company PAN and GSTIN matching legal entity profile.",
    vault_summary: hasPanGstinSegmentDiff
      ? `PAN ${effectivePan} ≠ GSTIN PAN ${gstPanSegment}`
      : panDoc && gstDoc
      ? `PAN ${panText} · GSTIN ${gstText}${gstChecksumOk ? "" : " (check digit issue)"}`
      : `${panDoc ? `PAN ${panText}` : "PAN certificate missing"} · ${gstDoc ? `GSTIN ${gstText}` : "GST certificate missing"}`,
    mismatch_pair: hasPanGstinSegmentDiff
      ? {
          leftLabel: "PAN",
          leftValue: effectivePan,
          operator: "≠",
          rightLabel: "GSTIN PAN",
          rightValue: gstPanSegment,
        }
      : identityStatus !== "PASS" && (!panDoc || !gstDoc)
      ? {
          leftLabel: "PAN Doc",
          leftValue: panDoc ? effectivePan : "Missing",
          operator: "·",
          rightLabel: "GSTIN Doc",
          rightValue: gstDoc ? effectiveGstin : "Missing",
        }
      : undefined,
    deterministic_formula:
      "pan_doc.pan == company.pan AND gstin[2:12] == company.pan AND gstin check digit valid",
    evaluated_values: `PAN=${panText} | GSTIN=${gstText} (PAN segment=${gstPanSegment || "none"}) | Check digit ${gstChecksumOk ? "valid" : "INVALID"}`,
    fix_action: identityStatus !== "PASS" ? "update_identity" : undefined,
    explanation_en:
      panMatches && gstMatches && !gstChecksumOk
        ? `PAN and GSTIN match, but the GSTIN's last character (its check digit) does not fit the first 14. Compare it with your GST certificate.`
        : panMatches && gstMatches
        ? `PAN (${panText}) and GSTIN (${gstText}) match the registered company record, and the GSTIN check digit is valid.`
        : `Upload valid PAN and GSTIN certificates matching your company profile before submission.`,
    explanation_kn:
      panMatches && gstMatches && !gstChecksumOk
        ? `PAN ಮತ್ತು GSTIN ಹೊಂದಿಕೆಯಾಗುತ್ತವೆ, ಆದರೆ GSTIN ನ ಕೊನೆಯ ಅಕ್ಷರ (ಚೆಕ್ ಡಿಜಿಟ್) ಸರಿಯಿಲ್ಲ. ನಿಮ್ಮ GST ಪ್ರಮಾಣಪತ್ರದೊಂದಿಗೆ ಹೋಲಿಸಿ.`
        : panMatches && gstMatches
        ? `PAN (${panText}) ಮತ್ತು GSTIN (${gstText}) ಕಂಪನಿಯ ನೋಂದಾಯಿತ ವಿವರಗಳಿಗೆ ಹೊಂದಿಕೆಯಾಗುತ್ತವೆ.`
        : `ಸಲ್ಲಿಸುವ ಮೊದಲು ಕಂಪನಿ ವಿವರಗಳಿಗೆ ಹೊಂದಿಕೆಯಾಗುವ PAN ಮತ್ತು GSTIN ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.`,
    explanation_hi:
      panMatches && gstMatches && !gstChecksumOk
        ? `PAN और GSTIN मेल खाते हैं, पर GSTIN का अंतिम अक्षर (चेक डिजिट) सही नहीं है। अपने GST प्रमाणपत्र से मिलाएँ।`
        : panMatches && gstMatches
        ? `PAN (${panText}) और GSTIN (${gstText}) पंजीकृत कंपनी रिकॉर्ड से मेल खाते हैं।`
        : `जमा करने से पहले कंपनी प्रोफ़ाइल से मेल खाने वाले PAN और GSTIN प्रमाणपत्र अपलोड करें।`,
  });

  // RULE 2: Udyam NIC Code Match
  const udyamDoc = docByType.get("udyam");
  const activeNics = udyamDoc?.extracted_nic_codes?.length
    ? udyamDoc.extracted_nic_codes
    : company.nic_codes;
  const matchedNics = tender.required_nic_codes.filter((n) =>
    activeNics.includes(n)
  );
  const noNicNamed = tender.required_nic_codes.length === 0;
  const nicPass = Boolean(udyamDoc) && (noNicNamed || matchedNics.length > 0);
  const udyamDisplay = company.udyam_number?.trim()
    ? `Udyam (${company.udyam_number.trim()})`
    : "Udyam certificate";

  checks.push({
    rule_id: "RULE_UDYAM_NIC",
    category: "MSE / Udyam",
    title: "Udyam NIC Code Eligibility",
    status: nicPass ? "PASS" : "FAIL_FATAL",
    source_page: tender.clauses.udyam_nic.source_page,
    clause_ref: tender.clauses.udyam_nic.clause_ref,
    is_atc_override: tender.clauses.udyam_nic.is_atc_override,
    quote: tender.clauses.udyam_nic.quote,
    takeaway: nicPass
      ? noNicNamed
        ? "Udyam proof uploaded"
        : `Matches NIC ${matchedNics.join(", ")}`
      : !udyamDoc
      ? "Udyam certificate not uploaded"
      : `Needs NIC ${tender.required_nic_codes.join(" or ")}`,
    requirement_summary: noNicNamed
      ? "Active Udyam registration certificate for MSE benefits."
      : `Udyam registration covering manufacturing NIC codes ${tender.required_nic_codes.join(", ")}.`,
    vault_summary: !udyamDoc
      ? "No Udyam certificate uploaded in Vault"
      : activeNics.length > 0
      ? `${udyamDisplay} · NIC ${activeNics.join(", ")}`
      : `${udyamDisplay} · NIC codes not listed`,
    deterministic_formula:
      "len(set(vault.nic_codes) & set(tender.required_nic_codes)) > 0",
    evaluated_values: `Company NIC: ${activeNics.join(", ") || "none"} | Required: ${noNicNamed ? "none named in bid" : tender.required_nic_codes.join(", ")}`,
    fix_action: !nicPass ? "update_udyam" : undefined,
    explanation_en: nicPass && noNicNamed
      ? `This bid does not name specific NIC codes. Your ${udyamDisplay} is stored in the Vault for MSE proof.`
      : !udyamDoc
      ? `No Udyam certificate is uploaded in your Vault. Upload it to claim MSE benefits.`
      : nicPass
      ? `Your ${udyamDisplay} includes the required manufacturing NIC codes (${matchedNics.join(", ")}).`
      : `Your registered NIC codes (${activeNics.length ? activeNics.join(", ") : "none recorded"}) do not cover the tender requirement (${tender.required_nic_codes.join(", ")}).`,
    explanation_kn: nicPass && noNicNamed
      ? `ಈ ಬಿಡ್ ಯಾವುದೇ NIC ಕೋಡ್ ಹೆಸರಿಸಿಲ್ಲ. MSE ಪುರಾವೆಗಾಗಿ ನಿಮ್ಮ ${udyamDisplay} ವಾಲ್ಟ್‌ನಲ್ಲಿದೆ.`
      : !udyamDoc
      ? `ವಾಲ್ಟ್‌ನಲ್ಲಿ ಉದ್ಯಮ್ ಪ್ರಮಾಣಪತ್ರ ಕಂಡುಬಂದಿಲ್ಲ. MSE ಸೌಲಭ್ಯಗಳಿಗಾಗಿ ಅದನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.`
      : nicPass
      ? `ನಿಮ್ಮ ${udyamDisplay} ಅಗತ್ಯವಿರುವ ತಯಾರಿಕಾ NIC ಕೋಡ್‌ಗಳನ್ನು (${matchedNics.join(", ")}) ಒಳಗೊಂಡಿದೆ.`
      : `ನೋಂದಾಯಿತ NIC ಕೋಡ್‌ಗಳು (${activeNics.length ? activeNics.join(", ") : "ಯಾವುದೂ ಇಲ್ಲ"}) ಟೆಂಡರ್ ಅಗತ್ಯಕ್ಕೆ (${tender.required_nic_codes.join(", ")}) ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.`,
    explanation_hi: nicPass && noNicNamed
      ? `यह बिड कोई विशेष NIC कोड नहीं बताती। MSE प्रमाण के लिए आपका ${udyamDisplay} वॉल्ट में है।`
      : !udyamDoc
      ? `वॉल्ट में उद्यम प्रमाणपत्र अपलोड नहीं है। MSE लाभ लेने के लिए इसे अपलोड करें।`
      : nicPass
      ? `आपका ${udyamDisplay} आवश्यक विनिर्माण NIC कोड (${matchedNics.join(", ")}) को पूरा करता है।`
      : `पंजीकृत NIC कोड (${activeNics.length ? activeNics.join(", ") : "कोई दर्ज नहीं"}) टेंडर आवश्यकता (${tender.required_nic_codes.join(", ")}) से मेल नहीं खाते।`,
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
    category: "EMD Eligibility",
    title: "OEM MSE EMD Exemption",
    status: emdStatus,
    source_page: emdPage,
    clause_ref: tender.clauses.mse_emd_atc.clause_ref,
    is_atc_override: tender.clauses.mse_emd_atc.is_atc_override,
    quote: tender.clauses.mse_emd_atc.quote,
    takeaway: noEmd
      ? "No EMD required"
      : emdUnknown
      ? "EMD value unreadable in PDF"
      : !oemEligible
      ? `Reseller excluded from ${emdRs} exemption`
      : resellerNoClause
      ? `Reseller may owe ${emdRs} EMD`
      : `${emdRs} exempted as OEM`,
    requirement_summary: noEmd
      ? "No Earnest Money Deposit (EMD) required for this bid."
      : emdUnknown
      ? "Check whether this bid requires an EMD or grants an OEM exemption."
      : tender.oem_only_mse_emd
      ? `MSE EMD exemption (${emdRs}) restricted strictly to Manufacturing OEMs.`
      : `MSE EMD (${emdRs}) — GeM rules grant exemption to manufacturing OEMs.`,
    vault_summary:
      company.seller_type === "manufacturer"
        ? "Registered as MSE Manufacturing OEM"
        : "Registered as Trader / Reseller",
    deterministic_formula:
      "EMD == 0 OR company.seller_type == 'manufacturer' (a bid's trader exclusion makes a reseller a blocker)",
    evaluated_values: `Seller Type: ${company.seller_type === "manufacturer" ? "OEM" : "Reseller"} | EMD: ${emdUnknown ? "not found" : emdRs} | Trader exclusion in bid: ${tender.oem_only_mse_emd ? "Yes" : "No"}`,
    fix_action: emdStatus === "FAIL_FATAL" || emdStatus === "VERIFY" ? "switch_to_oem" : undefined,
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
  // The ATC may take the exemption back or set its own turnover rule. A court applied the tender's own
  // clause over the "MSE relaxation: Yes" field (Canwork Amenities v. UoI, Rajasthan HC, 16 Sep 2026),
  // so the exemption alone no longer gives a PASS.
  const mseConflict = tender.atc_review?.conflicts?.find((c) => c.kind === "mse_exemption");
  const turnoverShortfall = Math.max(0, effectiveMinTurnover - company.avg_turnover_lakhs);

  checks.push({
    rule_id: "RULE_TURNOVER_MATH",
    category: "Financial Capacity",
    title: "3-FY Average Annual Turnover",
    status: turnoverPass ? "PASS" : "FAIL_FATAL",
    source_page: tender.clauses.turnover.source_page,
    clause_ref: tender.clauses.turnover.clause_ref,
    is_atc_override: tender.clauses.turnover.is_atc_override,
    quote: tender.clauses.turnover.quote,
    takeaway:
      mseExempt && mseConflict
        ? "ATC conflicts with MSE exemption"
        : mseExempt
        ? "Exempted via Udyam MSE"
        : turnoverUnknown
        ? "Turnover threshold not found in PDF"
        : noTurnoverAsked
        ? "No turnover minimum required"
        : turnoverPass
        ? `₹${company.avg_turnover_lakhs.toFixed(2)}L meets ₹${effectiveMinTurnover.toFixed(2)}L`
        : `₹${turnoverShortfall.toFixed(2)}L below threshold`,
    requirement_summary: noTurnoverAsked
      ? "No minimum average annual turnover specified."
      : turnoverUnknown
      ? "Confirm minimum 3-FY average annual turnover directly in the bid PDF."
      : company.seller_type === "manufacturer" && tender.mse_turnover_relaxation_pct > 0
      ? `Minimum ₹${effectiveMinTurnover.toFixed(2)}L 3-FY avg turnover (after ${tender.mse_turnover_relaxation_pct}% MSE relaxation from ₹${tender.min_turnover_lakhs.toFixed(2)}L).`
      : `Minimum ₹${effectiveMinTurnover.toFixed(2)}L 3-FY average annual turnover.`,
    vault_summary:
      company.avg_turnover_lakhs > 0
        ? `₹${company.avg_turnover_lakhs.toFixed(2)}L 3-FY average recorded`
        : "No CA turnover recorded in Vault",
    fix_action: !turnoverPass && !mseExempt && !noTurnoverAsked ? "update_turnover" : undefined,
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
    ...(mseExempt && mseConflict
      ? {
          status: "VERIFY" as const,
          explanation_en: `The bid details exempt MSEs from turnover and experience (p.${mseConflict.bidField.page}), but the buyer's ATC (p.${mseConflict.atc.page}) ${
            mseConflict.atc.value === "No exemption" ? "says the exemption does not apply" : `sets its own turnover rule (${mseConflict.atc.value})`
          }. A court has applied the tender's own clause over this field (Canwork Amenities v. Union of India, Rajasthan HC, 16 Sep 2026). Your 3-year average is ₹${company.avg_turnover_lakhs.toFixed(2)}L. Ask the buyer which applies before you bid.`,
          explanation_kn: `ಬಿಡ್ ವಿವರಗಳು MSE ಗಳಿಗೆ ವಹಿವಾಟು ಮತ್ತು ಅನುಭವದಿಂದ ವಿನಾಯಿತಿ ನೀಡುತ್ತವೆ (ಪುಟ ${mseConflict.bidField.page}), ಆದರೆ ಖರೀದಿದಾರರ ATC (ಪುಟ ${mseConflict.atc.page}) ಬೇರೆ ಹೇಳುತ್ತದೆ. ನ್ಯಾಯಾಲಯವು ಟೆಂಡರ್‌ನ ಸ್ವಂತ ಷರತ್ತನ್ನು ಅನ್ವಯಿಸಿದೆ (Canwork, ರಾಜಸ್ಥಾನ ಹೈಕೋರ್ಟ್, 16 Sep 2026). ಬಿಡ್ ಮಾಡುವ ಮೊದಲು ಯಾವುದು ಅನ್ವಯಿಸುತ್ತದೆ ಎಂದು ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.`,
          explanation_hi: `बिड विवरण MSE को टर्नओवर और अनुभव से छूट देते हैं (पेज ${mseConflict.bidField.page}), लेकिन खरीदार का ATC (पेज ${mseConflict.atc.page}) कुछ और कहता है। एक अदालत ने टेंडर की अपनी शर्त लागू की है (Canwork, राजस्थान हाईकोर्ट, 16 Sep 2026)। बिड करने से पहले खरीदार से पूछें कि कौन सी शर्त लागू होगी।`,
        }
      : mseExempt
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
          explanation_en: "This bid sets no minimum turnover for the bidder.",
          explanation_kn: "ಈ ಬಿಡ್ ಬಿಡ್ದಾರರಿಗೆ ಯಾವುದೇ ಕನಿಷ್ಠ ವಹಿವಾಟು ನಿಗದಿಪಡಿಸಿಲ್ಲ.",
          explanation_hi: "यह बिड बिडर के लिए कोई न्यूनतम टर्नओवर तय नहीं करती।",
        }
      : {}),
  });

  // RULE 4b: GeM's separate "OEM Average Turnover". A manufacturer bidding its own product is the OEM.
  // Whether the MSE relaxation also covers OEM turnover is not stated in the bid (UNVERIFIED), so
  // falling short gives VERIFY, never a silent PASS.
  const oemMin = tender.oem_min_turnover_lakhs ?? 0;
  let oemFixKey: FixKey | null = null;
  if (oemMin > 0) {
    const c = checks[checks.length - 1];
    const own = `₹${company.avg_turnover_lakhs.toFixed(2)}`;
    const need = `₹${oemMin.toFixed(2)}`;
    c.evaluated_values += ` | OEM average turnover asked: ${need}L`;
    c.requirement_summary = `Minimum ${need}L OEM average turnover required across 3 FYs.`;
    if (company.seller_type === "reseller") {
      if (c.status === "PASS") c.status = "VERIFY";
      c.takeaway = `Needs OEM proof (${need}L avg)`;
      oemFixKey = "oem_paper";
      c.fix_action = "update_turnover";
      c.explanation_en += ` The bid also asks the OEM (the maker) for an average turnover of ${need} lakh: get proof of it with the OEM authorisation.`;
      c.explanation_kn += ` ಬಿಡ್ OEM (ತಯಾರಕ) ನಿಂದ ${need} ಲಕ್ಷ ಸರಾಸರಿ ವಹಿವಾಟನ್ನೂ ಕೇಳುತ್ತದೆ: OEM ಅಧಿಕಾರ ಪತ್ರದೊಂದಿಗೆ ಅದರ ಪುರಾವೆ ಪಡೆಯಿರಿ.`;
      c.explanation_hi += ` बिड OEM (निर्माता) से ${need} लाख औसत टर्नओवर भी माँगती है: OEM ऑथराइज़ेशन के साथ उसका प्रमाण लें।`;
    } else if (company.avg_turnover_lakhs < oemMin) {
      if (c.status === "PASS") c.status = "VERIFY";
      c.takeaway = `Verify OEM MSE relaxation (${need}L asked)`;
      oemFixKey = "turnover_oem_relief";
      c.fix_action = "update_turnover";
      c.explanation_en += ` But the bid also asks the OEM for an average turnover of ${need} lakh. As the manufacturer you are the OEM, and your ${own} lakh is below it. The bid does not say whether the MSE relaxation covers OEM turnover too: ask the buyer through a GeM clarification before bidding.`;
      c.explanation_kn += ` ಆದರೆ ಬಿಡ್ OEM ನಿಂದ ${need} ಲಕ್ಷ ಸರಾಸರಿ ವಹಿವಾಟು ಕೇಳುತ್ತದೆ. ತಯಾರಕರಾಗಿ ನೀವೇ OEM; ನಿಮ್ಮ ${own} ಲಕ್ಷ ಅದಕ್ಕಿಂತ ಕಡಿಮೆ. MSE ಸಡಿಲಿಕೆ OEM ವಹಿವಾಟಿಗೂ ಅನ್ವಯಿಸುತ್ತದೆಯೇ ಎಂದು ಬಿಡ್ ಹೇಳುವುದಿಲ್ಲ: ಬಿಡ್ ಮಾಡುವ ಮೊದಲು ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.`;
      c.explanation_hi += ` पर बिड OEM से ${need} लाख औसत टर्नओवर भी माँगती है। निर्माता होने से आप ही OEM हैं, और आपका ${own} लाख उससे कम है। बिड यह नहीं बताती कि MSE छूट OEM टर्नओवर पर भी लागू है या नहीं: बिड से पहले खरीदार से पूछें।`;
    } else {
      c.explanation_en += ` Your ${own} lakh also meets the OEM average turnover of ${need} lakh the bid asks for.`;
      c.explanation_kn += ` ನಿಮ್ಮ ${own} ಲಕ್ಷ ಬಿಡ್ ಕೇಳುವ ${need} ಲಕ್ಷ OEM ವಹಿವಾಟನ್ನೂ ಪೂರೈಸುತ್ತದೆ.`;
      c.explanation_hi += ` आपका ${own} लाख बिड के ${need} लाख OEM टर्नओवर को भी पूरा करता है।`;
    }
  }

  // RULE 5: CA Certificate UDIN Check
  const caDoc = docByType.get("ca_turnover");
  const udinValid =
    !tender.requires_udin ||
    Boolean(caDoc?.udin_number && /^[0-9A-Z]{18}$/.test(caDoc.udin_number));
  const udinNotAsked = !tender.requires_udin;
  const udinDisplay = caDoc?.udin_number?.trim() || "missing";

  checks.push({
    rule_id: "RULE_CA_UDIN",
    category: "Financial Capacity",
    title: "CA Turnover Certificate UDIN",
    status: udinValid ? "PASS" : "FAIL_FATAL",
    source_page: tender.clauses.udin.source_page,
    clause_ref: tender.clauses.udin.clause_ref,
    is_atc_override: tender.clauses.udin.is_atc_override,
    quote: tender.clauses.udin.quote,
    takeaway: udinNotAsked
      ? "Not required in bid"
      : udinValid
      ? `UDIN ${udinDisplay}`
      : !caDoc
      ? "Missing CA turnover certificate"
      : "Invalid or missing 18-digit UDIN",
    requirement_summary: udinNotAsked
      ? "No CA Turnover Certificate UDIN requested."
      : "CA Audited Turnover Certificate carrying an 18-character ICAI UDIN.",
    vault_summary: !caDoc
      ? "No CA Turnover Certificate uploaded"
      : caDoc.udin_number
      ? `UDIN ${caDoc.udin_number} recorded`
      : "CA certificate uploaded without UDIN",
    fix_action: !udinValid ? "upload_udin" : undefined,
    deterministic_formula: "len(ca_doc.udin) == 18 and ca_doc.udin.isalnum()",
    evaluated_values: `UDIN: ${caDoc?.udin_number ?? "Missing"}`,
    explanation_en: udinValid
      ? `Valid 18-character ICAI UDIN (${udinDisplay}) recorded on the CA Turnover Certificate.`
      : `CA Turnover Certificate in your Vault is missing a valid 18-character ICAI UDIN.`,
    explanation_kn: udinValid
      ? `CA ವಹಿವಾಟು ಪ್ರಮಾಣಪತ್ರದಲ್ಲಿ ಮಾನ್ಯವಾದ 18-ಅಕ್ಷರಗಳ ICAI UDIN (${udinDisplay}) ದಾಖಲಾಗಿದೆ.`
      : `CA ವಹಿವಾಟು ಪ್ರಮಾಣಪತ್ರದಲ್ಲಿ ಮಾನ್ಯವಾದ 18-ಅಕ್ಷರಗಳ ICAI UDIN ಕಂಡುಬಂದಿಲ್ಲ.`,
    explanation_hi: udinValid
      ? `CA टर्नओवर प्रमाणपत्र पर मान्य 18-अक्षरों का ICAI UDIN (${udinDisplay}) दर्ज है।`
      : `CA टर्नओवर प्रमाणपत्र में मान्य 18-अक्षरों का ICAI UDIN उपलब्ध नहीं है।`,
    ...(udinNotAsked
      ? {
          explanation_en: "This bid does not ask for a CA certificate with a UDIN.",
          explanation_kn: "ಈ ಬಿಡ್ UDIN ಇರುವ CA ಪ್ರಮಾಣಪತ್ರವನ್ನು ಕೇಳುವುದಿಲ್ಲ.",
          explanation_hi: "यह बिड UDIN वाला CA प्रमाणपत्र नहीं माँगती।",
        }
      : udinValid
      ? {
          explanation_en: `The CA certificate carries an 18-character UDIN (${udinDisplay}). GeM-Ready checks its format only: confirm it on the ICAI UDIN portal (udin.icai.org) before you upload.`,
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
    is_atc_override: tender.clauses.past_experience.is_atc_override,
    quote: tender.clauses.past_experience.quote,
    takeaway: nothingAsked
      ? "Not asked in bid"
      : expUnknown || orderUnknown
      ? "Experience criteria unreadable in PDF"
      : mseExempt && !woAmountPass
      ? "Exempted via Udyam MSE"
      : woStatus === "PASS"
      ? `₹${woVal.toFixed(2)}L verified`
      : woStatus === "VERIFY"
      ? "CRAC verification pending in Vault"
      : !woDoc
      ? "No work order uploaded in Vault"
      : `₹${woVal.toFixed(2)}L below ₹${tender.min_single_work_order_lakhs.toFixed(2)}L`,
    requirement_summary: nothingAsked
      ? "No past experience or similar work order required."
      : `At least ${tender.min_experience_years} yrs experience and 1 verified work order ≥ ₹${tender.min_single_work_order_lakhs.toFixed(2)}L with CRAC.`,
    vault_summary: !woDoc
      ? `${company.years_in_operation} yrs experience · No work order uploaded`
      : `₹${woVal.toFixed(2)}L work order · CRAC ${woDoc.verified_by_user ? "confirmed" : "unconfirmed"} (${company.years_in_operation} yrs)`,
    deterministic_formula:
      "years >= min_exp AND wo_value >= min_wo AND wo_doc.verified_by_user",
    evaluated_values: `Experience: ${company.years_in_operation}y (min ${tender.min_experience_years}y) | Order: ₹${woVal.toFixed(2)}L (min ₹${tender.min_single_work_order_lakhs.toFixed(2)}L) | Verified: ${woDoc?.verified_by_user ? "Yes" : "No"}`,
    fix_action:
      woStatus === "VERIFY"
        ? "verify_work_order"
        : woStatus === "FAIL_FATAL"
        ? "upload_work_order"
        : undefined,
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
      : orderUnknown && tender.past_order_pct
      ? (() => {
          const po = tender.past_order_pct!;
          const rule = `one order of at least ${po.single}%${po.two ? `, or two of ${po.two}% each` : ""}${po.three ? `, or three of ${po.three}% each` : ""}`;
          const mse = mseExempt
            ? " The bid's MSE relaxation names years of experience and turnover; it does not say whether it also covers this ATC clause."
            : "";
          return {
            explanation_en: `The bid asks for past orders as a share of its estimated value (p.${po.page}): ${rule}. This PDF does not show the estimated value, so GeM-Ready cannot turn that into rupees. Ask the buyer through a GeM clarification, or type the value on the review screen.${mse}`,
            explanation_kn: `ಬಿಡ್ ಹಿಂದಿನ ಆದೇಶಗಳನ್ನು ಅಂದಾಜು ಮೌಲ್ಯದ ಶೇಕಡಾವಾರು ಆಗಿ ಕೇಳುತ್ತದೆ (ಪುಟ ${po.page}): ಒಂದು ಆದೇಶ ಕನಿಷ್ಠ ${po.single}%. ಈ PDF ಅಂದಾಜು ಮೌಲ್ಯವನ್ನು ತೋರಿಸುವುದಿಲ್ಲ; GeM ಸ್ಪಷ್ಟೀಕರಣದ ಮೂಲಕ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.`,
            explanation_hi: `बिड पिछले ऑर्डर अनुमानित मूल्य के प्रतिशत के रूप में माँगती है (पेज ${po.page}): एक ऑर्डर कम से कम ${po.single}%। यह PDF अनुमानित मूल्य नहीं दिखाती; GeM क्लैरिफिकेशन से खरीदार से पूछें।`,
          };
        })()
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
  // Only a bid that prints the window makes a lapse inside the offer validity fatal; an expiry before the bid end date always is.
  const isoWindowPrinted = tender.iso_window_printed !== false;
  const isoValidAtClose = Boolean(isoExpiry && !windowUnknown && diffDaysISO(tender.bid_end_date, isoExpiry) >= 0);
  const isoLapsesInWindow = !isoNotAsked && !windowUnknown && !isoPass && isoValidAtClose && !isoWindowPrinted;
  const isoStatus: AuditCheckResult["status"] = isoNotAsked ? "PASS" : windowUnknown ? "VERIFY" : isoPass ? "PASS" : isoLapsesInWindow ? "VERIFY" : "FAIL_FATAL";

  checks.push({
    rule_id: "RULE_ISO_EXPIRY_WINDOW",
    category: "Quality & Validity",
    title: "ISO 9001:2015 Offer-Window Validity",
    status: isoStatus,
    source_page: tender.clauses.iso_validity.source_page,
    clause_ref: tender.clauses.iso_validity.clause_ref,
    is_atc_override: tender.clauses.iso_validity.is_atc_override,
    quote: tender.clauses.iso_validity.quote,
    takeaway: isoNotAsked
      ? "Not asked in bid"
      : windowUnknown
      ? "Verify bid validity dates"
      : !isoDoc
      ? "Missing ISO 9001 certificate"
      : isoPass
      ? `Valid +${isoDaysMargin}d past cutoff`
      : isoLapsesInWindow
      ? "Lapses during the offer validity: check the bid"
      : `Expires ${Math.abs(isoDaysMargin)}d before ${formatDisplayDate(requiredCertValidUntil)}`,
    requirement_summary: isoNotAsked
      ? "No ISO 9001 certification required."
      : windowUnknown || isoWindowPrinted
      ? `Valid ISO 9001:2015 certificate through ${formatDisplayDate(requiredCertValidUntil)} (Bid End + ${tender.bid_validity_days}d).`
      : `Valid ISO 9001:2015 certificate on the bid end date (${formatDisplayDate(tender.bid_end_date)}). The bid does not say it must stay valid through the offer validity.`,
    vault_summary: !isoDoc
      ? "No ISO 9001 certificate in Vault"
      : isoExpiry
      ? `Expires ${formatDisplayDate(isoExpiry)}${isoDaysMargin < 0 ? ` (${Math.abs(isoDaysMargin)}d short)` : ""}`
      : "Expiry date not set on ISO certificate",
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
    ...(isoLapsesInWindow
      ? {
          explanation_en: `ISO 9001:2015 expires ${formatDisplayDate(isoExpiry!)}, after the bid end date (${formatDisplayDate(tender.bid_end_date)}) but ${Math.abs(isoDaysMargin)} days before ${formatDisplayDate(requiredCertValidUntil)} (Bid End + ${tender.bid_validity_days} days). The bid does not say the certificate must stay valid through the offer validity, so check with the buyer. Renewing before you bid is safest.`,
          // kn and hi: need a native speaker's check.
          explanation_kn: `ISO 9001:2015 ಪ್ರಮಾಣಪತ್ರವು ${formatDisplayDate(isoExpiry!)} ರಂದು ಮುಕ್ತಾಯಗೊಳ್ಳುತ್ತದೆ; ಇದು ಬಿಡ್ ಮುಕ್ತಾಯ ದಿನಾಂಕದ (${formatDisplayDate(tender.bid_end_date)}) ನಂತರ, ಆದರೆ ${formatDisplayDate(requiredCertValidUntil)} (ಬಿಡ್ ಮುಕ್ತಾಯ + ${tender.bid_validity_days} ದಿನ) ಕ್ಕಿಂತ ${Math.abs(isoDaysMargin)} ದಿನ ಮೊದಲು. ಆಫರ್ ಮಾನ್ಯತೆಯ ಅವಧಿಯವರೆಗೆ ಪ್ರಮಾಣಪತ್ರ ಮಾನ್ಯವಾಗಿರಬೇಕು ಎಂದು ಬಿಡ್ ಹೇಳುವುದಿಲ್ಲ; ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ. ಬಿಡ್ ಮಾಡುವ ಮೊದಲು ನವೀಕರಿಸುವುದು ಸುರಕ್ಷಿತ.`,
          explanation_hi: `ISO 9001:2015 प्रमाणपत्र ${formatDisplayDate(isoExpiry!)} को समाप्त होता है, जो बिड की अंतिम तिथि (${formatDisplayDate(tender.bid_end_date)}) के बाद है, पर ${formatDisplayDate(requiredCertValidUntil)} (अंतिम तिथि + ${tender.bid_validity_days} दिन) से ${Math.abs(isoDaysMargin)} दिन पहले। बिड यह नहीं कहती कि प्रमाणपत्र ऑफ़र की वैधता अवधि तक मान्य रहना चाहिए; खरीदार से पूछें। बिड लगाने से पहले नवीनीकरण कराना सबसे सुरक्षित है।`,
        }
      : {}),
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
  if (declCount === 0 && !declUnknown) {
    checks.push({
      rule_id: "RULE_MANDATORY_DECLARATIONS",
      category: "Annexures",
      title: "Mandatory Tender Declarations",
      status: "PASS",
      source_page: tender.clauses.declarations.source_page,
      clause_ref: "Buyer ATC",
      quote: "No declaration or undertaking form found in the buyer's ATC.",
      takeaway: "None requested",
      requirement_summary: "No separate buyer undertaking forms found in ATC.",
      vault_summary: "Nothing required to draft",
      deterministic_formula: "len(tender.mandatory_declarations) == 0",
      evaluated_values: "No declaration forms asked",
      explanation_en:
        "The buyer's ATC in this bid asks for no separate declaration forms, so there is nothing to draft. Skim the ATC yourself before bidding.",
      explanation_kn:
        "ಈ ಬಿಡ್‌ನ ಖರೀದಿದಾರರ ATC ಯಾವುದೇ ಪ್ರತ್ಯೇಕ ಘೋಷಣೆ ಪತ್ರ ಕೇಳುವುದಿಲ್ಲ. ಬಿಡ್ ಮಾಡುವ ಮೊದಲು ATC ಯನ್ನು ನೀವೇ ಒಮ್ಮೆ ಓದಿ.",
      explanation_hi:
        "इस बिड का खरीदार ATC कोई अलग घोषणा पत्र नहीं माँगता। बिड करने से पहले ATC स्वयं एक बार पढ़ें।",
    });
  } else
  checks.push({
    rule_id: "RULE_MANDATORY_DECLARATIONS",
    category: "Annexures",
    title: "Mandatory Tender Declarations",
    status: declarationsGenerated && !declUnknown ? "PASS" : "VERIFY",
    source_page: tender.clauses.declarations.source_page,
    clause_ref: tender.clauses.declarations.clause_ref,
    is_atc_override: tender.clauses.declarations.is_atc_override,
    quote: tender.clauses.declarations.quote,
    takeaway: declUnknown
      ? "Check ATC for annexure forms"
      : declarationsGenerated
      ? `${declCount}/${declCount} drafts prepared`
      : `${declCount} annexure draft${declCount === 1 ? "" : "s"} pending`,
    requirement_summary: declUnknown
      ? "Verify required declaration annexures inside the bid ATC."
      : `Signed copies of ${declCount} undertakings: ${declNames}.`,
    vault_summary: declarationsGenerated
      ? `All ${declCount} declaration drafts ready in Packet Builder`
      : `0 of ${declCount} declarations drafted yet`,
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
    is_atc_override: tender.clauses.packet_order.is_atc_override,
    quote: tender.clauses.packet_order.quote,
    takeaway: declarationsGenerated
      ? `${tender.packet_sequence.length} sections merged`
      : `${tender.packet_sequence.length}-part PDF merge pending`,
    requirement_summary: `Merge documents into one indexed PDF under ${tender.max_packet_mb ?? 10} MB in ${tender.packet_sequence.length}-part sequence.`,
    vault_summary: declarationsGenerated
      ? `${tender.packet_sequence.length} sections ordered and packet ready`
      : `${tender.packet_sequence.length} sections awaiting Packet Builder merge`,
    deterministic_formula:
      "packet.order == tender.packet_sequence (size: shown in Packet Builder)",
    evaluated_values: declarationsGenerated
      ? `${tender.packet_sequence.length} Sections Ordered`
      : `${tender.packet_sequence.length} Sections Pending Assembly`,
    fix_action: declarationsGenerated ? undefined : "open_packet_builder",
    explanation_en: declarationsGenerated
      ? `Merged PDF follows the ${tender.packet_sequence.length}-part sequence on Page ${tender.clauses.packet_order.source_page}. Packet Builder shows its size: GeM allows ${tender.max_packet_mb ?? 10} MB.`
      : `Documents must be merged in the ${tender.packet_sequence.length}-part sequence specified on Page ${tender.clauses.packet_order.source_page}. Assemble the packet in Packet Builder.`,
    explanation_kn: declarationsGenerated
      ? `ಪುಟ ${tender.clauses.packet_order.source_page} ರಲ್ಲಿರುವ ${tender.packet_sequence.length} ಹಂತಗಳ ಕ್ರಮದಂತೆ PDF ಪ್ಯಾಕೆಟ್ ಸಿದ್ಧವಾಗಿದೆ. ಅದರ ಗಾತ್ರವನ್ನು Packet Builder ನಲ್ಲಿ ನೋಡಿ.`
      : `ಪುಟ ${tender.clauses.packet_order.source_page} ರಲ್ಲಿರುವ ${tender.packet_sequence.length} ಹಂತಗಳ ಕ್ರಮದಲ್ಲಿ ದಾಖಲೆಗಳನ್ನು ಜೋಡಿಸಬೇಕಾಗಿದೆ. Packet Builder ನಲ್ಲಿ ಸಿದ್ಧಪಡಿಸಿ.`,
    explanation_hi: declarationsGenerated
      ? `मर्ज की गई PDF पेज ${tender.clauses.packet_order.source_page} पर दिए ${tender.packet_sequence.length}-भाग के क्रम में है। उसका आकार Packet Builder में देखें।`
      : `दस्तावेज़ों को पेज ${tender.clauses.packet_order.source_page} के ${tender.packet_sequence.length}-भाग के क्रम में मर्ज करना आवश्यक है। Packet Builder में पैकेट तैयार करें।`,
    ...(unknown.has("packet_sequence") || tender.packet_order_source === "standard"
      ? {
          explanation_en: `This bid does not list an order for the documents, so GeM-Ready uses a standard order (${tender.packet_sequence.length} parts)${
            declarationsGenerated ? " and the packet is built" : ". Assemble it in Packet Builder"
          }. Check the ATC in case the buyer wants something extra.`,
          explanation_kn: `ಈ ಬಿಡ್ ದಾಖಲೆಗಳ ಕ್ರಮವನ್ನು ನೀಡಿಲ್ಲ, ಆದ್ದರಿಂದ GeM-Ready ಸಾಮಾನ್ಯ ಕ್ರಮವನ್ನು (${tender.packet_sequence.length} ಭಾಗಗಳು) ಬಳಸುತ್ತದೆ. ಖರೀದಿದಾರರು ಹೆಚ್ಚಿನದನ್ನು ಕೇಳಿದ್ದಾರೆಯೇ ಎಂದು ATC ನೋಡಿ.`,
          explanation_hi: `यह बिड दस्तावेज़ों का क्रम नहीं देती, इसलिए GeM-Ready एक सामान्य क्रम (${tender.packet_sequence.length} भाग) लेता है। खरीदार ने कुछ अतिरिक्त माँगा हो तो ATC देखें।`,
        }
      : tender.packet_order_source === "gem_list"
      ? {
          explanation_en: `Sections follow GeM's "Document required from seller" list on page ${tender.clauses.packet_order.source_page} (${tender.packet_sequence.length} parts)${
            declarationsGenerated ? " and the packet is built" : ". Assemble it in Packet Builder"
          }.`,
          explanation_kn: `ವಿಭಾಗಗಳು ಪುಟ ${tender.clauses.packet_order.source_page} ರಲ್ಲಿರುವ GeM ನ "Document required from seller" ಪಟ್ಟಿಯಂತೆ ಇವೆ (${tender.packet_sequence.length} ಭಾಗಗಳು).`,
          explanation_hi: `खंड पेज ${tender.clauses.packet_order.source_page} पर GeM की "Document required from seller" सूची के अनुसार हैं (${tender.packet_sequence.length} भाग)।`,
        }
      : {}),
  });

  // RULE 10: Buyer's ATC against the banned-clause list in the bid's own Disclaimer (atcReview.ts).
  // Only for bids read from a PDF that carries GeM's list; a flag is VERIFY, never a fail.
  const atc = tender.atc_review;
  if (atc) {
    const flags = atc.flags;
    const first = flags[0];
    // The bid's printed days, or GeM's 1/2/4 days by the bid's length (GeM seller FAQ, read 15 Dec 2026).
    const days = atc.representation ? representationDays(tender.bid_date, atc.representation.days, tender.bid_end_date) : null;
    const deadline = atc.representation ? representationDeadline(tender.bid_date, days) : null;
    const when = {
      en: deadline
        ? ` within ${days} day${days === 1 ? "" : "s"} of the bid date (until ${formatDisplayDate(deadline)}${atc.representation?.days ? "" : `, GeM's limit for a bid of this length`}; you can raise it only once)`
        : atc.representation
        ? "; this bid gives no time limit, so raise it early"
        : "",
      kn: deadline ? ` ${formatDisplayDate(deadline)} ರೊಳಗೆ (ಬಿಡ್ ದಿನಾಂಕದಿಂದ ${days} ದಿನ)` : "",
      hi: deadline ? ` ${formatDisplayDate(deadline)} तक (बिड की तारीख से ${days} दिन)` : "",
    };
    const list = flags.map((f) => `${f.label.toLowerCase()} (p.${f.page}, item ${f.rule.n})`).join("; ");
    checks.push({
      rule_id: "RULE_ATC_BANNED_CLAUSES",
      category: "Buyer ATC",
      title: "Buyer Clauses vs GeM's Banned List",
      status: flags.length ? "VERIFY" : "PASS",
      source_page: first ? first.page : atc.disclaimerPage,
      clause_ref: first ? `Buyer ATC; Disclaimer item ${first.rule.n}` : "Disclaimer",
      is_atc_override: true,
      quote: first ? first.quote : atc.banned.map((b) => `${b.n}. ${b.text}`).join(" ").slice(0, 300),
      takeaway: flags.length
        ? `${flags.length} buyer clause${flags.length === 1 ? "" : "s"} flagged`
        : "No banned-clause wording found",
      requirement_summary: `Buyer ATC clauses must comply with GeM Disclaimer's ${atc.banned.length} banned terms.`,
      vault_summary: flags.length
        ? `${flags.length} possible ATC restriction${flags.length === 1 ? "" : "s"} spotted — representation draft ready`
        : "Checked against all GeM Disclaimer banned clauses",
      deterministic_formula: "any(buyer ATC clause matches a kind of clause banned in this bid's own Disclaimer list)",
      evaluated_values: `${flags.length} possible match${flags.length === 1 ? "" : "es"} against ${atc.banned.length} banned items (p.${atc.disclaimerPage})`,
      explanation_en: flags.length
        ? `${flags.length} buyer clause${flags.length === 1 ? "" : "s"} may fall under GeM's own banned list in this bid's Disclaimer (p.${atc.disclaimerPage}): ${list}. GeM says such clauses can make the bid null and void. You can ask the buyer to change them through the Representation window in your GeM seller dashboard${when.en}. The buyer must reply before opening bids. GeM-Ready drafts the text; you decide whether to send it.`
        : `None of the buyer's clauses matched the kinds of clause GeM bans in this bid's Disclaimer (${atc.banned.length} items, p.${atc.disclaimerPage}). GeM-Ready checks wording only, so read the ATC yourself.`,
      explanation_kn: flags.length
        ? `ಖರೀದಿದಾರರ ${flags.length} ಷರತ್ತು(ಗಳು) ಈ ಬಿಡ್‌ನ Disclaimer (ಪುಟ ${atc.disclaimerPage}) ನಲ್ಲಿ GeM ನಿಷೇಧಿಸಿರುವ ಪಟ್ಟಿಗೆ ಸೇರಬಹುದು. ನಿಮ್ಮ GeM ಸೆಲ್ಲರ್ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನ Representation window ಮೂಲಕ${when.kn} ಖರೀದಿದಾರರಿಗೆ ಬದಲಾವಣೆ ಕೇಳಬಹುದು. ಬಿಡ್ ತೆರೆಯುವ ಮೊದಲು ಅವರು ಉತ್ತರಿಸಬೇಕು. ಕಳುಹಿಸುವುದು ನಿಮ್ಮ ನಿರ್ಧಾರ.`
        : `ಖರೀದಿದಾರರ ಯಾವುದೇ ಷರತ್ತು ಈ ಬಿಡ್‌ನ Disclaimer (ಪುಟ ${atc.disclaimerPage}) ನಲ್ಲಿ GeM ನಿಷೇಧಿಸಿರುವ ಪಟ್ಟಿಗೆ ಹೊಂದಿಕೆಯಾಗಲಿಲ್ಲ. ATC ಯನ್ನು ನೀವೇ ಓದಿ.`,
      explanation_hi: flags.length
        ? `खरीदार की ${flags.length} शर्त(ें) इस बिड के Disclaimer (पेज ${atc.disclaimerPage}) में GeM की प्रतिबंधित सूची में आ सकती हैं। अपने GeM सेलर डैशबोर्ड की Representation window से${when.hi} खरीदार से बदलाव माँग सकते हैं। बिड खोलने से पहले खरीदार को जवाब देना होगा। भेजना आपका निर्णय है।`
        : `खरीदार की कोई भी शर्त इस बिड के Disclaimer (पेज ${atc.disclaimerPage}) में GeM की प्रतिबंधित सूची से मेल नहीं खाई। ATC स्वयं पढ़ें।`,
    });

    // RULE 11: the bid's own fields vs the buyer's ATC (turnover, OEM turnover, experience, MSE exemption).
    // A bid field said OEM turnover ₹100 lakh while the ATC said ₹100 crore, and the bidder who did not
    // object before bidding lost; so a mismatch is raised while the representation window is open.
    const conflicts = atc.conflicts ?? [];
    const c0 = conflicts[0];
    const cList = conflicts.map((c) => `${c.label}: ${c.bidField.value} in the bid details vs ${c.atc.value} in the ATC (p.${c.atc.page})`).join("; ");
    const item = atc.contravention ? ` GeM's Disclaimer bans ATC clauses that contradict the bid details (item ${atc.contravention.n}, p.${atc.contravention.page}).` : "";
    checks.push({
      rule_id: "RULE_ATC_FIELD_CONFLICTS",
      category: "Buyer ATC",
      title: "Bid Details vs Buyer's ATC",
      status: conflicts.length ? "VERIFY" : "PASS",
      source_page: c0 ? c0.atc.page : atc.disclaimerPage,
      clause_ref: c0 ? "Bid Details vs Buyer ATC" : "Bid Details; Buyer ATC",
      is_atc_override: true,
      quote: c0 ? c0.atc.quote : "No turnover, OEM turnover, experience or MSE exemption clause in the ATC differs from the bid details.",
      takeaway: conflicts.length
        ? `${conflicts.length} mismatch${conflicts.length === 1 ? "" : "es"} with Bid Details`
        : "Consistent with Bid Details",
      requirement_summary: "Buyer ATC eligibility values should match the bid's summary fields.",
      vault_summary: conflicts.length
        ? `${conflicts.length} ATC field mismatch${conflicts.length === 1 ? "" : "es"} detected`
        : "No contradicting eligibility figures found in ATC",
      deterministic_formula: "bid field value != value the buyer's ATC states (turnover, OEM turnover, experience years, MSE exemption)",
      evaluated_values: `${conflicts.length} mismatch${conflicts.length === 1 ? "" : "es"}`,
      explanation_en: conflicts.length
        ? `The buyer's ATC differs from the bid's own fields: ${cList}.${item} Ask the buyer which requirement applies through the Representation window${when.en}. Once you bid, you may be held to the ATC. GeM-Ready drafts the text; you decide whether to send it.`
        : "The buyer's ATC states no turnover, OEM turnover or experience figure that differs from the bid details, and does not take back an MSE exemption. GeM-Ready checks wording only, so read the ATC yourself.",
      explanation_kn: conflicts.length
        ? `ಖರೀದಿದಾರರ ATC ಬಿಡ್ ವಿವರಗಳಿಗಿಂತ ಭಿನ್ನವಾಗಿದೆ (${conflicts.length}). ಯಾವ ಷರತ್ತು ಅನ್ವಯಿಸುತ್ತದೆ ಎಂದು Representation window ಮೂಲಕ${when.kn} ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ. ಬಿಡ್ ಮಾಡಿದ ನಂತರ ATC ಗೆ ನೀವು ಬದ್ಧರಾಗಬಹುದು. ಕಳುಹಿಸುವುದು ನಿಮ್ಮ ನಿರ್ಧಾರ.`
        : "ಖರೀದಿದಾರರ ATC ಬಿಡ್ ವಿವರಗಳಿಗಿಂತ ಭಿನ್ನವಾದ ವಹಿವಾಟು ಅಥವಾ ಅನುಭವದ ಅಂಕಿಯನ್ನು ಹೇಳುವುದಿಲ್ಲ. ATC ಯನ್ನು ನೀವೇ ಓದಿ.",
      explanation_hi: conflicts.length
        ? `खरीदार का ATC बिड विवरण से अलग है (${conflicts.length})। Representation window से${when.hi} खरीदार से पूछें कि कौन सी शर्त लागू होगी। बिड करने के बाद आपको ATC मानना पड़ सकता है। भेजना आपका निर्णय है।`
        : "खरीदार का ATC बिड विवरण से अलग कोई टर्नओवर या अनुभव का आँकड़ा नहीं बताता। ATC स्वयं पढ़ें।",
    });
  }

  // "What to do" for every core row that is not a PASS: one fixed step chosen from the same facts the row used.
  const coreFix = (c: AuditCheckResult): FixKey => {
    switch (c.rule_id) {
      case "RULE_IDENTITY_PAN_GST":
        return hasPanGstinSegmentDiff
          ? "identity_segment"
          : !panDoc || !gstDoc
          ? "identity_missing"
          : panMatches && gstMatches && !gstChecksumOk
          ? "identity_checkdigit"
          : "identity_mismatch";
      case "RULE_UDYAM_NIC":
        return !udyamDoc ? "udyam_missing" : "udyam_nic";
      case "RULE_ATC_OEM_EMD":
        return emdUnknown ? "emd_unread" : resellerNoClause && oemEligible ? "emd_reseller_verify" : "emd_reseller_fail";
      case "RULE_TURNOVER_MATH":
        return oemFixKey ?? (mseExempt && mseConflict ? "turnover_conflict" : turnoverUnknown ? "turnover_unread" : "turnover_short");
      case "RULE_CA_UDIN":
        return "udin";
      case "RULE_PAST_WORK_ORDER":
        return woStatus === "FAIL_FATAL"
          ? "wo_fail"
          : mseExempt && !woAmountPass
          ? "wo_mse"
          : orderUnknown && tender.past_order_pct
          ? "wo_pct"
          : (expUnknown || orderUnknown) && woAmountPass
          ? "wo_unread"
          : "wo_unverified";
      case "RULE_ISO_EXPIRY_WINDOW":
        return windowUnknown ? "iso_window" : !isoDoc ? "iso_missing" : !isoExpiry ? "iso_no_expiry" : isoLapsesInWindow ? "iso_lapses_in_validity" : "iso_expired";
      case "RULE_MANDATORY_DECLARATIONS":
        return declUnknown ? "decl_unknown" : "decl_pending";
      case "RULE_PACKET_SEQUENCE":
        return "packet";
      case "RULE_ATC_BANNED_CLAUSES":
        return "banned";
      case "RULE_ATC_FIELD_CONFLICTS":
        return "field_conflicts";
      default:
        return "clause_generic";
    }
  };
  for (const c of checks) {
    if (c.status !== "PASS") Object.assign(c, fixFields(coreFix(c), { page: c.source_page, mb: tender.max_packet_mb ?? 10 }));
  }

  // Every other buyer clause, recognised by the rule engine's clause patterns and checked against the Vault.
  if (tender.atc_requirements) {
    checks.push(...evaluateAtcRequirements(tender.atc_requirements, { company, vault: vaultDocs, tender, checks, today: todayISO() }).checks);
  }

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

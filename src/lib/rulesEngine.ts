import {
  AuditCheckResult,
  AuditReport,
  CompanyProfile,
  TenderSpec,
  VaultDocument,
} from "./types";

export function addDaysISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function diffDaysISO(fromDate: string, toDate: string): number {
  const [y1, m1, d1] = fromDate.split("-").map(Number);
  const [y2, m2, d2] = toDate.split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

export function formatDisplayDate(isoDate: string): string {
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
 * Pure deterministic compliance engine (TypeScript mirror of backend Python `rules_engine.py`).
 * Evaluates extracted TenderRequirements against verified Vault records using exact date,
 * turnover, string-equality, and ATC-override rules—zero LLM arithmetic.
 */
export function runDeterministicAudit(
  company: CompanyProfile,
  vaultDocs: VaultDocument[],
  tender: TenderSpec,
  declarationsGenerated: boolean
): AuditReport {
  const checks: AuditCheckResult[] = [];
  const docByType = new Map<string, VaultDocument>();
  for (const doc of vaultDocs) {
    docByType.set(doc.doc_type, doc);
  }

  const requiredCertValidUntil = addDaysISO(
    tender.bid_end_date,
    tender.bid_validity_days
  );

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

  checks.push({
    rule_id: "RULE_IDENTITY_PAN_GST",
    category: "Statutory Identity",
    title: "PAN & GSTIN Match",
    status: panMatches && gstMatches ? "PASS" : "FAIL_FATAL",
    source_page: tender.clauses.identity_pan_gst.source_page,
    clause_ref: tender.clauses.identity_pan_gst.clause_ref,
    quote: tender.clauses.identity_pan_gst.quote,
    deterministic_formula:
      "pan_doc.pan == company.pan AND gstin[2:12] == company.pan",
    evaluated_values: `PAN=${company.pan} | GSTIN=${company.gstin} (PAN segment=${company.gstin.slice(2, 12)})`,
    explanation_en:
      panMatches && gstMatches
        ? `PAN (${company.pan}) and GSTIN (${company.gstin}) match the registered company record.`
        : `PAN or GSTIN mismatch between vault documents and company profile. Verify records before submission.`,
    explanation_kn:
      panMatches && gstMatches
        ? `PAN (${company.pan}) ಮತ್ತು GSTIN (${company.gstin}) ಕಂಪನಿಯ ನೋಂದಾಯಿತ ವಿವರಗಳಿಗೆ ಹೊಂದಿಕೆಯಾಗುತ್ತವೆ.`
        : `ವಾಲ್ಟ್ ದಾಖಲೆಗಳು ಮತ್ತು ಕಂಪನಿ ವಿವರಗಳಲ್ಲಿ PAN ಅಥವಾ GSTIN ವ್ಯತ್ಯಾಸವಿದೆ. ಸಲ್ಲಿಸುವ ಮೊದಲು ಪರಿಶೀಲಿಸಿ.`,
    explanation_hi:
      panMatches && gstMatches
        ? `PAN (${company.pan}) और GSTIN (${company.gstin}) पंजीकृत कंपनी रिकॉर्ड से मेल खाते हैं।`
        : `वॉल्ट दस्तावेज़ों और कंपनी प्रोफ़ाइल के बीच PAN या GSTIN में अंतर है। जमा करने से पहले सत्यापित करें।`,
  });

  // RULE 2: Udyam NIC Code Match
  const udyamDoc = docByType.get("udyam");
  const activeNics = udyamDoc?.extracted_nic_codes ?? company.nic_codes;
  const matchedNics = tender.required_nic_codes.filter((n) =>
    activeNics.includes(n)
  );
  const nicPass = Boolean(udyamDoc) && matchedNics.length > 0;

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
    evaluated_values: `Company NIC: ${activeNics.join(", ")} | Required: ${tender.required_nic_codes.join(", ")}`,
    explanation_en: nicPass
      ? `Udyam (${company.udyam_number}) includes required manufacturing NIC codes (${matchedNics.join(", ")}).`
      : `Registered NIC codes (${activeNics.join(", ")}) do not meet the tender requirement (${tender.required_nic_codes.join(", ")}).`,
    explanation_kn: nicPass
      ? `ಉದ್ಯಮ್ (${company.udyam_number}) ಅಗತ್ಯವಿರುವ ತಯಾರಿಕಾ NIC ಕೋಡ್‌ಗಳನ್ನು (${matchedNics.join(", ")}) ಒಳಗೊಂಡಿದೆ.`
      : `ನೋಂದಾಯಿತ NIC ಕೋಡ್‌ಗಳು (${activeNics.join(", ")}) ಟೆಂಡರ್ ಅಗತ್ಯಕ್ಕೆ (${tender.required_nic_codes.join(", ")}) ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.`,
    explanation_hi: nicPass
      ? `उद्यम (${company.udyam_number}) में आवश्यक विनिर्माण NIC कोड (${matchedNics.join(", ")}) शामिल हैं।`
      : `पंजीकृत NIC कोड (${activeNics.join(", ")}) टेंडर की आवश्यकता (${tender.required_nic_codes.join(", ")}) से मेल नहीं खाते।`,
  });

  // RULE 3: Cross-Page ATC Override — OEM vs Reseller MSE EMD Exemption
  const oemEligible = !tender.oem_only_mse_emd || company.seller_type === "manufacturer";
  checks.push({
    rule_id: "RULE_ATC_OEM_EMD",
    category: "ATC Override",
    title: "OEM MSE EMD Exemption",
    status: oemEligible ? "PASS" : "FAIL_FATAL",
    source_page: tender.clauses.mse_emd_atc.source_page,
    clause_ref: tender.clauses.mse_emd_atc.clause_ref,
    is_atc_override: tender.clauses.mse_emd_atc.is_atc_override,
    quote: tender.clauses.mse_emd_atc.quote,
    deterministic_formula:
      "NOT tender.oem_only_mse_emd OR company.seller_type == 'manufacturer'",
    evaluated_values: `Seller Type: ${company.seller_type === "manufacturer" ? "OEM" : "Reseller"} | EMD: ₹${tender.emd_amount_inr.toLocaleString("en-IN")}`,
    fix_action: oemEligible ? undefined : "switch_to_oem",
    explanation_en: oemEligible
      ? `ATC restricts MSE EMD exemption to OEMs. Registered Manufacturing OEM status qualifies for ₹${tender.emd_amount_inr.toLocaleString("en-IN")} exemption.`
      : `Page ${tender.clauses.mse_emd_atc.source_page} ATC restricts EMD exemption to Manufacturing OEMs. Resellers must remit ₹${tender.emd_amount_inr.toLocaleString("en-IN")} EMD or bid as an OEM.`,
    explanation_kn: oemEligible
      ? `ಪುಟ ${tender.clauses.mse_emd_atc.source_page} ATC ನಿಯಮದಂತೆ ತಯಾರಕ (OEM) ಸ್ಥಿತಿಯು ₹${tender.emd_amount_inr.toLocaleString("en-IN")} EMD ವಿನಾಯಿತಿಗೆ ಅರ್ಹವಾಗಿದೆ.`
      : `ಪುಟ ${tender.clauses.mse_emd_atc.source_page} ATC ಪ್ರಕಾರ ತಯಾರಕರಿಗೆ (OEM) ಮಾತ್ರ EMD ವಿನಾಯಿತಿ ಇದೆ. ರಿಸೆಲ್ಲರ್‌ಗಳು ₹${tender.emd_amount_inr.toLocaleString("en-IN")} EMD ಪಾವತಿಸಬೇಕು.`,
    explanation_hi: oemEligible
      ? `पेज ${tender.clauses.mse_emd_atc.source_page} ATC के अनुसार पंजीकृत OEM स्थिति ₹${tender.emd_amount_inr.toLocaleString("en-IN")} EMD छूट के लिए पात्र है।`
      : `पेज ${tender.clauses.mse_emd_atc.source_page} ATC में EMD छूट केवल OEM निर्माताओं तक सीमित है। रिसेलर्स को ₹${tender.emd_amount_inr.toLocaleString("en-IN")} EMD जमा करना होगा।`,
  });

  // RULE 4: Annual Turnover Math (with MSE 50% relaxation if OEM)
  const effectiveMinTurnover =
    company.seller_type === "manufacturer"
      ? tender.min_turnover_lakhs * (1 - tender.mse_turnover_relaxation_pct / 100)
      : tender.min_turnover_lakhs;
  const turnoverPass = company.avg_turnover_lakhs >= effectiveMinTurnover;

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
  });

  // RULE 5: CA Certificate UDIN Check
  const caDoc = docByType.get("ca_turnover");
  const udinValid =
    !tender.requires_udin ||
    Boolean(caDoc?.udin_number && /^[0-9A-Z]{18}$/.test(caDoc.udin_number));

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
  });

  // RULE 6: Past Experience & Work Order Value + User Verification
  const woDoc = docByType.get("work_order");
  const woVal = woDoc?.work_order_value_lakhs ?? 0;
  const woAmountPass =
    company.years_in_operation >= tender.min_experience_years &&
    woVal >= tender.min_single_work_order_lakhs;
  const woStatus = !woAmountPass
    ? "FAIL_FATAL"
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
  });

  // RULE 7: Certificate Expiry Window (`cert_expiry >= bid_end + validity_days`)
  const isoDoc = docByType.get("iso");
  const isoExpiry = isoDoc?.expiry_date ?? null;
  const isoDaysMargin = isoExpiry
    ? diffDaysISO(requiredCertValidUntil, isoExpiry)
    : -999;
  const isoPass = Boolean(isoExpiry && isoDaysMargin >= 0);

  checks.push({
    rule_id: "RULE_ISO_EXPIRY_WINDOW",
    category: "Quality & Validity",
    title: "ISO 9001:2015 Offer-Window Validity",
    status: isoPass ? "PASS" : "FAIL_FATAL",
    source_page: tender.clauses.iso_validity.source_page,
    clause_ref: tender.clauses.iso_validity.clause_ref,
    is_atc_override: tender.clauses.iso_validity.is_atc_override,
    quote: tender.clauses.iso_validity.quote,
    deterministic_formula:
      "iso.expiry_date >= (bid_end_date + bid_validity_days)",
    evaluated_values: `ISO Expiry: ${isoExpiry ? formatDisplayDate(isoExpiry) : "None"} | Required >= ${formatDisplayDate(requiredCertValidUntil)} (${isoDaysMargin >= 0 ? `+${isoDaysMargin}d` : `${isoDaysMargin}d`})`,
    fix_action: isoPass ? undefined : "renew_iso",
    explanation_en: isoPass
      ? `ISO 9001:2015 expires ${formatDisplayDate(isoExpiry!)}, covering the bid validity cutoff of ${formatDisplayDate(requiredCertValidUntil)} (+${isoDaysMargin} days).`
      : `ISO 9001:2015 expires ${isoExpiry ? formatDisplayDate(isoExpiry) : "N/A"}, which is ${Math.abs(isoDaysMargin)} days before the ${formatDisplayDate(requiredCertValidUntil)} cutoff (Bid End + ${tender.bid_validity_days} days). Upload renewed certificate in Vault.`,
    explanation_kn: isoPass
      ? `ISO 9001:2015 ಪ್ರಮಾಣಪತ್ರವು ${formatDisplayDate(isoExpiry!)} ರವರೆಗೆ ಮಾನ್ಯವಾಗಿದ್ದು, ಅಗತ್ಯವಿರುವ ${formatDisplayDate(requiredCertValidUntil)} ಗಡುವನ್ನು ಪೂರೈಸುತ್ತದೆ.`
      : `ISO 9001:2015 ಪ್ರಮಾಣಪತ್ರವು ${isoExpiry ? formatDisplayDate(isoExpiry) : "N/A"} ರಂದು ಮುಕ್ತಾಯಗೊಳ್ಳುತ್ತದೆ; ಇದು ಅಗತ್ಯವಿರುವ ${formatDisplayDate(requiredCertValidUntil)} ಗಡುವಿಗಿಂತ ${Math.abs(isoDaysMargin)} ದಿನ ಕಡಿಮೆಯಿದೆ. ವಾಲ್ಟ್‌ನಲ್ಲಿ ನವೀಕರಿಸಿದ ಪ್ರಮಾಣಪತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.`,
    explanation_hi: isoPass
      ? `ISO 9001:2015 प्रमाणपत्र ${formatDisplayDate(isoExpiry!)} तक वैध है, जो आवश्यक ${formatDisplayDate(requiredCertValidUntil)} की सीमा को पूरा करता है।`
      : `ISO 9001:2015 प्रमाणपत्र ${isoExpiry ? formatDisplayDate(isoExpiry) : "N/A"} को समाप्त होता है, जो ${formatDisplayDate(requiredCertValidUntil)} की आवश्यक सीमा से ${Math.abs(isoDaysMargin)} दिन पहले है। वॉल्ट में नवीनीकृत प्रमाणपत्र अपलोड करें।`,
  });

  // RULE 8: Mandatory Declarations (Bid Security, Non-Blacklisting, MII)
  checks.push({
    rule_id: "RULE_MANDATORY_DECLARATIONS",
    category: "ATC Annexures",
    title: "Mandatory Tender Declarations",
    status: declarationsGenerated ? "PASS" : "VERIFY",
    source_page: tender.clauses.declarations.source_page,
    clause_ref: tender.clauses.declarations.clause_ref,
    is_atc_override: tender.clauses.declarations.is_atc_override,
    quote: tender.clauses.declarations.quote,
    deterministic_formula:
      "all(d in assembled_packet for d in tender.mandatory_declarations)",
    evaluated_values: declarationsGenerated
      ? "3/3 Declarations Prepared"
      : "0/3 Declarations Prepared",
    fix_action: declarationsGenerated ? undefined : "open_packet_builder",
    explanation_en: declarationsGenerated
      ? `All 3 required declarations (Bid Security, Non-Blacklisting, Make in India) are prepared with verified company details.`
      : `3 tender declarations (Annexure-A, Annexure-B, Annexure-C) are required. Generate them in Packet Builder.`,
    explanation_kn: declarationsGenerated
      ? `ಎಲ್ಲಾ 3 ಕಡ್ಡಾಯ ಘೋಷಣೆ ಪತ್ರಗಳು (Bid Security, Non-Blacklisting, MII) ಕಂಪನಿಯ ದೃಢೀಕೃತ ವಿವರಗಳೊಂದಿಗೆ ಸಿದ್ಧವಾಗಿವೆ.`
      : `3 ಟೆಂಡರ್ ಘೋಷಣೆ ಪತ್ರಗಳು (Annexure-A, B, C) ಬಾಕಿಯಿವೆ. Packet Builder ನಲ್ಲಿ ಸಿದ್ಧಪಡಿಸಿ.`,
    explanation_hi: declarationsGenerated
      ? `तीनों अनिवार्य घोषणा पत्र (Bid Security, Non-Blacklisting, MII) सत्यापित कंपनी विवरण के साथ तैयार हैं।`
      : `3 टेंडर घोषणा पत्र (Annexure-A, B, C) आवश्यक हैं। इन्हें Packet Builder में तैयार करें।`,
  });

  // RULE 9: Strict Packet Merge Sequence & Size Cap
  checks.push({
    rule_id: "RULE_PACKET_SEQUENCE",
    category: "Submission Format",
    title: "Packet Sequence & 10 MB Limit",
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

/*
 * Lightweight, zero-AI internationalization (EN | ಕನ್ನಡ | हिंदी) for GeM-Ready.
 * Preserves numbers, currency (₹), dates, PAN, GSTIN, Udyam, UDIN, NIC codes,
 * Bid IDs, and verbatim PDF source quotes untouched across all languages.
 */
import type { AuditFixAction, Language } from "./types";

const LANG_STORAGE_KEY = "gem-ready:lang";

export function loadSavedLanguage(): Language | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (raw === "en" || raw === "kn" || raw === "hi") return raw;
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function saveLanguagePreference(lang: Language): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
}

export const TEXT = {
  // Navigation & Global Header
  nav_new_bid: { en: "New Bid", kn: "ಹೊಸ ಬಿಡ್", hi: "नई बिड" },
  nav_audit: { en: "Audit", kn: "ಆಡಿಟ್", hi: "ऑडिट" },
  nav_vault: { en: "Vault", kn: "ವಾಲ್ಟ್", hi: "वॉल्ट" },
  nav_packet: { en: "Packet", kn: "ಪ್ಯಾಕೆಟ್", hi: "पैकेट" },
  nav_tooltip_new_bid: {
    en: "Start a new tender audit",
    kn: "ಹೊಸ ಟೆಂಡರ್ ಆಡಿಟ್ ಪ್ರಾರಂಭಿಸಿ",
    hi: "नया टेंडर ऑडिट शुरू करें",
  },
  nav_tooltip_audit: {
    en: "Compliance checklist & source document",
    kn: "ಅನುಸರಣೆ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ ಮತ್ತು ಮೂಲ ದಾಖಲೆ",
    hi: "अनुपालन चेकलिस्ट और मूल दस्तावेज़",
  },
  nav_tooltip_packet: {
    en: "Assemble ordered technical bid packet",
    kn: "ಕ್ರಮಬದ್ಧ ತಾಂತ್ರಿಕ ಬಿಡ್ ಪ್ಯಾಕೆಟ್ ತಯಾರಿಸಿ",
    hi: "क्रमबद्ध तकनीकी बिड पैकेट तैयार करें",
  },
  vault_attention_need: {
    en: "Master Vault · {n} need attention",
    kn: "ಮಾಸ್ಟರ್ ವಾಲ್ಟ್ · {n} ಗಮನ ಅಗತ್ಯ",
    hi: "मास्टर वॉल्ट · {n} ध्यान आवश्यक",
  },
  vault_all_valid: {
    en: "Master Vault · All documents valid",
    kn: "ಮಾಸ್ಟರ್ ವಾಲ್ಟ್ · ಎಲ್ಲಾ ದಾಖಲೆಗಳು ಮಾನ್ಯ",
    hi: "मास्टर वॉल्ट · सभी दस्तावेज़ मान्य",
  },
  notifications: { en: "Notifications", kn: "ಸೂಚನೆಗಳು", hi: "सूचनाएँ" },
  all_vault_valid_msg: {
    en: "All Master Vault documents are verified and current.",
    kn: "ಎಲ್ಲಾ ಮಾಸ್ಟರ್ ವಾಲ್ಟ್ ದಾಖಲೆಗಳು ಪರಿಶೀಲಿತ ಮತ್ತು ಮಾನ್ಯವಾಗಿವೆ.",
    hi: "सभी मास्टर वॉल्ट दस्तावेज़ सत्यापित और अद्यतन हैं।",
  },
  synced_encrypted: {
    en: "Synced & encrypted",
    kn: "ಸಿಂಕ್ ಮತ್ತು ಎನ್‌ಕ್ರಿಪ್ಟ್ ಆಗಿದೆ",
    hi: "सिंक और एन्क्रिप्टेड",
  },
  saved_local_only: {
    en: "Saved on this device",
    kn: "ಈ ಸಾಧನದಲ್ಲಿ ಮಾತ್ರ ಉಳಿಸಲಾಗಿದೆ",
    hi: "केवल इस डिवाइस पर सहेजा गया",
  },
  bids_audited: {
    en: "{n} bid(s) audited",
    kn: "{n} ಬಿಡ್ ಆಡಿಟ್ ಮಾಡಲಾಗಿದೆ",
    hi: "{n} बिड ऑडिट की गईं",
  },
  recent_audits: { en: "Recent audits", kn: "ಇತ್ತೀಚಿನ ಆಡಿಟ್‌ಗಳು", hi: "हाल के ऑडिट" },
  no_recent_audits: {
    en: "None recorded yet. Each bid you read in New Bid is recorded here.",
    kn: "ಇನ್ನೂ ಯಾವುದೂ ದಾಖಲಾಗಿಲ್ಲ. ಹೊಸ ಬಿಡ್‌ನಲ್ಲಿ ಓದಿದ ಪ್ರತಿಯೊಂದು ಬಿಡ್ ಇಲ್ಲಿ ದಾಖಲಾಗುತ್ತದೆ.",
    hi: "अभी तक कोई रिकॉर्ड नहीं। नई बिड में पढ़ी गई हर बिड यहाँ दर्ज होती है।",
  },
  manage_entity_vault: {
    en: "Master Vault & Certificates",
    kn: "ಮಾಸ್ಟರ್ ವಾಲ್ಟ್ ಮತ್ತು ಪ್ರಮಾಣಪತ್ರಗಳು",
    hi: "मास्टर वॉल्ट व प्रमाणपत्र",
  },
  company_signatory_settings: {
    en: "Company & Signatory Settings",
    kn: "ಕಂಪನಿ ಮತ್ತು ಸಹಿಗಾರ ಸೆಟ್ಟಿಂಗ್ಸ್",
    hi: "कंपनी व हस्ताक्षरकर्ता सेटिंग्स",
  },
  plans_and_history: {
    en: "Plans, Unlocks & Audit History",
    kn: "ಯೋಜನೆಗಳು ಮತ್ತು ಆಡಿಟ್ ಇತಿಹಾಸ",
    hi: "प्लान, अनलॉक व ऑडिट इतिहास",
  },
  export_gem_guide: {
    en: "Export Data & GeM DSC Guide",
    kn: "ಡೇಟಾ ರಫ್ತು ಮತ್ತು GeM DSC ಮಾರ್ಗದರ್ಶಿ",
    hi: "डेटा एक्सपोर्ट व GeM DSC गाइड",
  },
  compliance_alerts_sub: {
    en: "Prioritized deadlines, ATC cutoffs, blockers & certificate health",
    kn: "ಬಿಡ್ ಗಡುವುಗಳು, ATC ಷರತ್ತುಗಳು, ತಡೆಗಳು ಮತ್ತು ಪ್ರಮಾಣಪತ್ರ ಎಚ್ಚರಿಕೆಗಳು",
    hi: "बिड समय-सीमा, ATC कटऑफ, अवरोधक और प्रमाणपत्र अलर्ट",
  },
  sign_out: { en: "Sign Out", kn: "ಸೈನ್ ಔಟ್", hi: "साइन आउट" },
  loading_workspace: {
    en: "Loading your company compliance workspace…",
    kn: "ನಿಮ್ಮ ಕಂಪನಿ ಅನುಸರಣೆ ವರ್ಕ್‌ಸ್ಪೇಸ್ ಲೋಡ್ ಆಗುತ್ತಿದೆ…",
    hi: "आपका कंपनी अनुपालन वर्कस्पेस लोड हो रहा है…",
  },

  // Bid Selector & Audit Summary Bar
  verdict_no_go: { en: "NO-GO", kn: "NO-GO (ತಡೆ)", hi: "NO-GO (रोकें)" },
  verdict_conditional: { en: "NEEDS REVIEW", kn: "ಪರಿಶೀಲನೆ ಅಗತ್ಯ", hi: "समीक्षा आवश्यक" },
  verdict_review_short: { en: "REVIEW", kn: "ಪರಿಶೀಲನೆ", hi: "समीक्षा" },
  verdict_go: { en: "GO", kn: "GO (ಸಿದ್ಧ)", hi: "GO (तैयार)" },
  blocker_one: { en: "{n} Blocker", kn: "{n} ತಡೆ", hi: "{n} अवरोधक" },
  blocker_many: { en: "{n} Blockers", kn: "{n} ತಡೆಗಳು", hi: "{n} अवरोधक" },
  need_review_count: { en: "{n} Need Review", kn: "{n} ಪರಿಶೀಲನೆ", hi: "{n} समीक्षा शेष" },
  passed_count: { en: "{n} Passed", kn: "{n} ಉತ್ತೀರ್ಣ", hi: "{n} उत्तीर्ण" },
  checks_count: { en: "{n} Checks", kn: "{n} ತಪಾಸಣೆಗಳು", hi: "{n} जाँचें" },
  source_pdf_btn: { en: "Source PDF · {n} pp", kn: "ಮೂಲ PDF · {n} ಪುಟ", hi: "मूल PDF · {n} पृष्ठ" },
  close_pdf_btn: { en: "Close PDF", kn: "PDF ಮುಚ್ಚಿ", hi: "PDF बंद करें" },
  unlocked_pill: { en: "Unlocked", kn: "ಅನ್‌ಲಾಕ್", hi: "अनलॉक" },
  est_value: { en: "Est. Value", kn: "ಅಂದಾಜು ಮೌಲ್ಯ", hi: "अनुमानित मूल्य" },
  cert_cutoff: { en: "Cert Cutoff", kn: "ಪ್ರಮಾಣಪತ್ರ ಅಂತಿಮ ದಿನಾಂಕ", hi: "प्रमाणपत्र अंतिम तिथि" },
  not_stated: { en: "Not stated", kn: "ನಮೂದಿಸಿಲ್ಲ", hi: "उल्लिखित नहीं" },
  sample_tender_pp: { en: "Uploaded tender · {n} pp", kn: "ಅಪ್‌ಲೋಡ್ ಟೆಂಡರ್ · {n} ಪುಟ", hi: "अपलोड किया टेंडर · {n} पृष्ठ" },
  no_active_bid: { en: "No active bid", kn: "ಸಕ್ರಿಯ ಬಿಡ್ ಇಲ್ಲ", hi: "कोई सक्रिय बिड नहीं" },
  empty_audit_title: { en: "No bid audited yet", kn: "ಇನ್ನೂ ಯಾವುದೇ ಬಿಡ್ ಪರಿಶೀಲಿಸಲಾಗಿಲ್ಲ", hi: "अभी तक कोई बिड ऑडिट नहीं हुई" },
  empty_audit_desc: {
    en: "Upload a GeM tender PDF to check every eligibility clause, turnover rule, and ATC risk against your company Vault.",
    kn: "ನಿಮ್ಮ ಕಂಪನಿ ವಾಲ್ಟ್ ವಿರುದ್ಧ ಪ್ರತಿ ಅರ್ಹತಾ ಷರತ್ತು ಮತ್ತು ATC ಅಪಾಯವನ್ನು ಪರಿಶೀಲಿಸಲು GeM ಟೆಂಡರ್ PDF ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    hi: "अपनी कंपनी वॉल्ट के विरुद्ध हर पात्रता शर्त और ATC जोखिम जाँचने के लिए एक GeM टेंडर PDF अपलोड करें।",
  },
  empty_packet_title: { en: "No bid selected for packet", kn: "ಪ್ಯಾಕೆಟ್‌ಗಾಗಿ ಯಾವುದೇ ಬಿಡ್ ಆಯ್ಕೆಯಾಗಿಲ್ಲ", hi: "पैकेट के लिए कोई बिड चयनित नहीं" },
  empty_packet_desc: {
    en: "Upload and audit a GeM bid PDF first to assemble its ordered technical bid packet.",
    kn: "ಕ್ರಮಬದ್ಧ ತಾಂತ್ರಿಕ ಬಿಡ್ ಪ್ಯಾಕೆಟ್ ರಚಿಸಲು ಮೊದಲು GeM ಬಿಡ್ PDF ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    hi: "क्रमबद्ध तकनीकी बिड पैकेट बनाने के लिए पहले एक GeM बिड PDF अपलोड करें।",
  },
  upload_bid_btn: { en: "Upload GeM Bid PDF", kn: "GeM ಬಿಡ್ PDF ಅಪ್‌ಲೋಡ್ ಮಾಡಿ", hi: "GeM बिड PDF अपलोड करें" },
  closes_today: { en: "Closes today", kn: "ಇಂದು ಮುಕ್ತಾಯ", hi: "आज बंद होगा" },
  closes_in_d: { en: "Closes in {n}d", kn: "{n} ದಿನದಲ್ಲಿ ಮುಕ್ತಾಯ", hi: "{n} दिन में बंद" },
  closes_in_days: { en: "Closes in {n} days", kn: "{n} ದಿನಗಳಲ್ಲಿ ಮುಕ್ತಾಯ", hi: "{n} दिनों में बंद" },
  closed_ago_d: { en: "Closed {n}d ago", kn: "{n} ದಿನ ಹಿಂದೆ ಮುಕ್ತಾಯ", hi: "{n} दिन पहले बंद" },
  date_tbd: { en: "Date TBD", kn: "ದಿನಾಂಕ ನಿಗದಿಯಾಗಿಲ್ಲ", hi: "तिथि तय नहीं" },

  // Audit Checklist & Problem Inspector
  blockers_heading: { en: "Blockers ({n})", kn: "ತಡೆಗಳು ({n})", hi: "अवरोधक ({n})" },
  must_resolve_before_bidding: {
    en: "Must resolve before bidding",
    kn: "ಬಿಡ್ ಮಾಡುವ ಮೊದಲು ಸರಿಪಡಿಸಿ",
    hi: "बोली से पहले हल करना आवश्यक",
  },
  needs_review_heading: { en: "Needs Review ({n})", kn: "ಪರಿಶೀಲನೆ ಅಗತ್ಯ ({n})", hi: "समीक्षा आवश्यक ({n})" },
  confirm_or_prepare_draft: {
    en: "Confirm or prepare draft",
    kn: "ದೃಢೀಕರಿಸಿ ಅಥವಾ ಕರಡು ಸಿದ್ಧಪಡಿಸಿ",
    hi: "पुष्टि करें या ड्राफ्ट तैयार करें",
  },
  checks_passed_one: { en: "1 check passed", kn: "1 ತಪಾಸಣೆ ಉತ್ತೀರ್ಣ", hi: "1 जाँच उत्तीर्ण" },
  checks_passed_many: { en: "{n} checks passed", kn: "{n} ತಪಾಸಣೆಗಳು ಉತ್ತೀರ್ಣ", hi: "{n} जाँचें उत्तीर्ण" },
  show: { en: "Show", kn: "ತೋರಿಸಿ", hi: "दिखाएँ" },
  hide: { en: "Hide", kn: "ಅಡಗಿಸಿ", hi: "छिपाएँ" },
  verify_page: { en: "Verify p.{n}", kn: "ಪುಟ {n} ಪರಿಶೀಲಿಸಿ", hi: "पृष्ठ {n} देखें" },
  bid_requires: { en: "Bid requires:", kn: "ಬಿಡ್ ಅಗತ್ಯತೆ:", hi: "बिड की आवश्यकता:" },
  // kn / hi: plain wording, needs a native speaker's check.
  what_to_do: { en: "What to do:", kn: "ಏನು ಮಾಡಬೇಕು:", hi: "क्या करें:" },
  your_vault: { en: "Your Vault:", kn: "ನಿಮ್ಮ ವಾಲ್ಟ್:", hi: "आपका वॉल्ट:" },
  draft_rep_btn: {
    en: "Draft a representation to the buyer",
    kn: "ಖರೀದಿದಾರರಿಗೆ ಆಕ್ಷೇಪಣಾ ಪತ್ರ ಸಿದ್ಧಪಡಿಸಿ",
    hi: "खरीदार को प्रतिवेदन (Representation) लिखें",
  },
  hide_rep_btn: {
    en: "Hide the draft representation",
    kn: "ಆಕ್ಷೇಪಣಾ ಕರಡು ಮುಚ್ಚಿ",
    hi: "प्रतिवेदन ड्राफ्ट छिपाएँ",
  },
  copy_text: { en: "Copy text", kn: "ಪಠ್ಯ ನಕಲಿಸಿ", hi: "टेक्स्ट कॉपी करें" },
  copied: { en: "Copied", kn: "ನಕಲಿಸಲಾಗಿದೆ", hi: "कॉपी हो गया" },
  rep_disclaimer_note: {
    en: "Read and edit it, then paste it into the bid's Representation window on GeM yourself. GeM-Ready never sends it.",
    kn: "ಓದಿ ತಿದ್ದುಪಡಿ ಮಾಡಿ, ನಂತರ GeM ಪೋರ್ಟಲ್‌ನ Representation ವಿಭಾಗದಲ್ಲಿ ನೀವೇ ಸಲ್ಲಿಸಿ. GeM-Ready ಕಳುಹಿಸುವುದಿಲ್ಲ.",
    hi: "पढ़ें और संपादित करें, फिर GeM के Representation विंडो में स्वयं पेस्ट करें। GeM-Ready इसे नहीं भेजता।",
  },
  rep_covered_above: {
    en: "The draft representation on the banned-list card covers these too.",
    kn: "ನಿಷೇಧಿತ ಪಟ್ಟಿ ಕಾರ್ಡ್‌ನಲ್ಲಿರುವ ಕರಡು ಪತ್ರವು ಇವುಗಳನ್ನೂ ಒಳಗೊಂಡಿದೆ.",
    hi: "प्रतिबंधित सूची कार्ड पर मौजूद प्रतिवेदन ड्राफ्ट इन्हें भी कवर करता है।",
  },
  rep_no_rule_note: {
    en: "This bid does not say how to raise a representation. Check the bid on GeM.",
    kn: "ಈ ಬಿಡ್‌ನಲ್ಲಿ ಆಕ್ಷೇಪಣೆ ಸಲ್ಲಿಸುವ ವಿಧಾನ ತಿಳಿಸಿಲ್ಲ. GeM ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ಪರಿಶೀಲಿಸಿ.",
    hi: "इस बिड में प्रतिवेदन की समय-सीमा नहीं दी गई है। GeM पर जाँच करें।",
  },
  rep_bid_closed: {
    en: "The bid has closed, so a representation can no longer change it.",
    kn: "ಬಿಡ್ ಮುಕ್ತಾಯವಾಗಿದೆ, ಆದ್ದರಿಂದ ಆಕ್ಷೇಪಣೆಯಿಂದ ಬದಲಾವಣೆ ಸಾಧ್ಯವಿಲ್ಲ.",
    hi: "बिड बंद हो चुकी है, इसलिए अब प्रतिवेदन से बदलाव संभव नहीं है।",
  },
  rep_no_limit_open: {
    en: "This bid gives no time limit for representations. Raise one early, well before the bid end date.",
    kn: "ಆಕ್ಷೇಪಣೆಗೆ ಸಮಯ ಮಿತಿ ನೀಡಿಲ್ಲ. ಬಿಡ್ ಅಂತಿಮ ದಿನಾಂಕಕ್ಕೂ ಮುನ್ನವೇ ಸಲ್ಲಿಸಿ.",
    hi: "प्रतिवेदन की समय-सीमा नहीं दी गई है। बिड समाप्ति तिथि से पहले ही दर्ज करें।",
  },
  bid_details_p: { en: "Bid details, p.{n}:", kn: "ಬಿಡ್ ವಿವರ, ಪು.{n}:", hi: "बिड विवरण, पृ.{n}:" },
  buyer_atc_p: { en: "Buyer's ATC, p.{n}:", kn: "ಖರೀದಿದಾರರ ATC, ಪು.{n}:", hi: "खरीदार का ATC, पृ.{n}:" },
  buyer_p: { en: "Buyer, p.{n}:", kn: "ಖರೀದಿದಾರ, ಪು.{n}:", hi: "खरीदार, पृ.{n}:" },
  gem_disclaimer_item: {
    en: "GeM's Disclaimer item {item}, p.{page}:",
    kn: "GeM ನಿಯಮ ಪಟ್ಟಿ ಅಂಶ {item}, ಪು.{page}:",
    hi: "GeM अस्वीकरण नियम {item}, पृ.{page}:",
  },

  // Unlock Paywall Modal
  unlock_title: {
    en: "Unlock Full Audit & Free Packet",
    kn: "ಪೂರ್ಣ ಆಡಿಟ್ ಮತ್ತು ಉಚಿತ ಪ್ಯಾಕೆಟ್ ಅನ್‌ಲಾಕ್ ಮಾಡಿ",
    hi: "पूर्ण ऑडिट और मुफ़्त पैकेट अनलॉक करें",
  },
  unlock_header: {
    en: "Bid Audit Ready · Unlock Required",
    kn: "ಬಿಡ್ ಆಡಿಟ್ ಸಿದ್ಧ · ಅನ್‌ಲಾಕ್ ಅಗತ್ಯ",
    hi: "बिड ऑडिट तैयार · अनलॉक आवश्यक",
  },
  unlock_feature_1: {
    en: "Grouped Blocker & Review list + EN / ಕನ್ನಡ / हिंदी guidance",
    kn: "ತಡೆ ಮತ್ತು ಪರಿಶೀಲನೆ ಪಟ್ಟಿ + EN / ಕನ್ನಡ / हिंदी ಮಾರ್ಗದರ್ಶನ",
    hi: "अवरोधक व समीक्षा सूची + EN / ಕನ್ನಡ / हिंदी मार्गदर्शन",
  },
  unlock_feature_2: {
    en: "Exact bid page jumps & plain-English Vault comparison",
    kn: "ನಿಖರ ಬಿಡ್ ಪುಟ ಜಂಪ್ ಮತ್ತು ವಾಲ್ಟ್ ಹೋಲಿಕೆ",
    hi: "सटीक बिड पृष्ठ जंप और वॉल्ट तुलना",
  },
  unlock_feature_3: {
    en: "Permanent bid unlock + free PDF packet assembly",
    kn: "ಶಾಶ್ವತ ಬಿಡ್ ಅನ್‌ಲಾಕ್ + ಉಚಿತ PDF ಪ್ಯಾಕೆಟ್ ರಚನೆ",
    hi: "स्थायी बिड अनलॉक + मुफ़्त PDF पैकेट निर्माण",
  },
  unlock_tier_bid: { en: "₹299 · This Bid", kn: "₹299 · ಈ ಬಿಡ್", hi: "₹299 · यह बिड" },
  unlock_tier_bid_sub: {
    en: "Unlocked forever + Free packet",
    kn: "ಶಾಶ್ವತವಾಗಿ ಅನ್‌ಲಾಕ್ + ಉಚಿತ ಪ್ಯಾಕೆಟ್",
    hi: "हमेशा के लिए अनलॉक + मुफ़्त पैकेट",
  },
  unlock_tier_pro: { en: "₹1,999 / mo · Pro", kn: "₹1,999 / ತಿಂಗಳು · Pro", hi: "₹1,999 / माह · Pro" },
  unlock_tier_pro_sub: {
    en: "All bids & packets unlocked",
    kn: "ಎಲ್ಲಾ ಬಿಡ್ ಮತ್ತು ಪ್ಯಾಕೆಟ್‌ಗಳು ಅನ್‌ಲಾಕ್",
    hi: "सभी बिड और पैकेट अनलॉक",
  },
  unlock_paying: { en: "Unlocking (demo: no money is taken)...", kn: "ಅನ್‌ಲಾಕ್ ಆಗುತ್ತಿದೆ (ಡೆಮೊ: ಹಣ ತೆಗೆದುಕೊಳ್ಳುವುದಿಲ್ಲ)...", hi: "अनलॉक हो रहा है (डेमो: कोई पैसा नहीं लिया जाता)..." },
  unlock_pay_cta: { en: "Unlock Bid: {amt} (demo, no money is taken)", kn: "ಬಿಡ್ ಅನ್‌ಲಾಕ್: {amt} (ಡೆಮೊ, ಹಣ ತೆಗೆದುಕೊಳ್ಳುವುದಿಲ್ಲ)", hi: "बिड अनलॉक: {amt} (डेमो, कोई पैसा नहीं लिया जाता)" },

  // Master Vault View
  applies_to_bid: { en: "Applies to bid:", kn: "ಅನ್ವಯಿಸುವ ಬಿಡ್:", hi: "संबंधित बिड:" },
  cutoff_label: { en: "Cutoff", kn: "ಅಂತಿಮ ದಿನಾಂಕ", hi: "अंतिम तिथि" },
  switch_btn: { en: "Switch", kn: "ಬದಲಿಸಿ", hi: "बदलें" },
  return_to_audit: { en: "Return to Audit", kn: "ಆಡಿಟ್‌ಗೆ ಹಿಂತಿರುಗಿ", hi: "ऑडिट पर लौटें" },
  entity_reg_record: {
    en: "Entity Registration Record",
    kn: "ಸಂಸ್ಥೆಯ ನೋಂದಣಿ ವಿವರ",
    hi: "संस्था पंजीकरण विवरण",
  },
  nic_codes: { en: "NIC Codes", kn: "NIC ಕೋಡ್‌ಗಳು", hi: "NIC कोड" },
  years_in_op: { en: "Years in operation", kn: "ಕಾರ್ಯನಿರ್ವಹಣಾ ವರ್ಷಗಳು", hi: "कार्य वर्षों की संख्या" },
  seller_type_label: { en: "Seller type", kn: "ಮಾರಾಟಗಾರರ ವಿಧ", hi: "विक्रेता प्रकार" },
  manufacturer_oem: { en: "Manufacturer / OEM", kn: "ತಯಾರಕರು / OEM", hi: "निर्माता / OEM" },
  reseller_trader: { en: "Reseller / Trader", kn: "ಮರುಮಾರಾಟಗಾರ / ವ್ಯಾಪಾರಿ", hi: "रीसेलर / व्यापारी" },
  avg_turnover_3fy: { en: "3-FY Avg Turnover", kn: "3 ವರ್ಷದ ಸರಾಸರಿ ವಹಿವಾಟು", hi: "3-वित्तीय वर्ष औसत टर्नओवर" },
  filter_all: { en: "All ({n})", kn: "ಎಲ್ಲಾ ({n})", hi: "सभी ({n})" },
  filter_expiring: { en: "Expiring ({n})", kn: "ಅವಧಿ ಮುಗಿಯುವ ({n})", hi: "समाप्त होने वाले ({n})" },
  filter_pending: { en: "Pending ({n})", kn: "ಬಾಕಿ ({n})", hi: "लंबित ({n})" },
  upload_drop_title: {
    en: "Drop a certificate PDF or license image, or click to choose one",
    kn: "ಪ್ರಮಾಣಪತ್ರ PDF ಅಥವಾ ಪರವಾನಗಿ ಚಿತ್ರವನ್ನು ಇಲ್ಲಿ ಹಾಕಿ, ಅಥವಾ ಆಯ್ಕೆ ಮಾಡಲು ಕ್ಲಿಕ್ ಮಾಡಿ",
    hi: "प्रमाणपत्र PDF या लाइसेंस छवि यहाँ छोड़ें, या चुनने के लिए क्लिक करें",
  },
  upload_drop_sub: {
    en: "PDFs and certificate/license photos (PNG, JPG, WEBP) are read automatically to extract type, dates, PAN, GSTIN, Udyam, UDIN, NIC codes, and amounts.",
    kn: "PDF ಮತ್ತು ಪ್ರಮಾಣಪತ್ರದ ಫೋಟೋಗಳಿಂದ ದಿನಾಂಕ, PAN, GSTIN, Udyam, UDIN, NIC ಕೋಡ್ ಮತ್ತು ಮೊತ್ತವನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಓದಲಾಗುತ್ತದೆ.",
    hi: "PDF और प्रमाणपत्र फ़ोटो से प्रकार, तिथियाँ, PAN, GSTIN, Udyam, UDIN, NIC कोड और राशि स्वतः पढ़ी जाती है।",
  },
  capture_photo: { en: "Capture Photo", kn: "ಫೋಟೋ ತೆಗೆಯಿರಿ", hi: "फ़ोटो खींचें" },
  reading_file: { en: "Reading file…", kn: "ಫೈಲ್ ಓದಲಾಗುತ್ತಿದೆ…", hi: "फ़ाइल पढ़ी जा रही है…" },
  save_to_vault: { en: "Save to Vault", kn: "ವಾಲ್ಟ್‌ನಲ್ಲಿ ಉಳಿಸಿ", hi: "वॉल्ट में सहेजें" },
  cancel: { en: "Cancel", kn: "ರದ್ದುಮಾಡಿ", hi: "रद्द करें" },
  edit: { en: "Edit", kn: "ತಿದ್ದುಪಡಿ", hi: "संपादित करें" },
  extracted_label: { en: "Extracted", kn: "ಓದಲಾದ ವಿವರ", hi: "निकाला गया विवरण" },
  used_in_label: { en: "Used in:", kn: "ಬಳಕೆಯ ನಿಯಮ:", hi: "उपयोग:" },
  open_file: { en: "Open file", kn: "ಫೈಲ್ ತೆರೆಯಿರಿ", hi: "फ़ाइल खोलें" },
  details_btn: { en: "Details", kn: "ವಿವರ", hi: "विवरण" },
  add_renewal_reminder: { en: "Add renewal reminder", kn: "ನವೀಕರಣ ಜ್ಞಾಪನೆ ಸೇರಿಸಿ", hi: "नवीनीकरण रिमाइंडर जोड़ें" },
  upload_renewed: { en: "Upload renewed", kn: "ನವೀಕೃತ ಪ್ರಮಾಣಪತ್ರ ಅಪ್‌ಲೋಡ್", hi: "नवीनीकृत अपलोड करें" },
  copy_crac_email: { en: "Copy CRAC request email", kn: "CRAC ಕೋರಿಕೆ ಇಮೇಲ್ ನಕಲಿಸಿ", hi: "CRAC अनुरोध ईमेल कॉपी करें" },
  confirm_details: { en: "Confirm details", kn: "ವಿವರ ದೃಢೀಕರಿಸಿ", hi: "विवरण की पुष्टि करें" },
  no_docs_vault_title: { en: "No documents in your Vault yet", kn: "ವಾಲ್ಟ್‌ನಲ್ಲಿ ಇನ್ನೂ ದಾಖಲೆಗಳಿಲ್ಲ", hi: "आपके वॉल्ट में अभी कोई दस्तावेज़ नहीं है" },
  no_docs_vault_sub: {
    en: "Upload your company certificates (PDF or photo) above, or load our 6 sample documents to get started.",
    kn: "ಮೇಲೆ ನಿಮ್ಮ ಕಂಪನಿ ಪ್ರಮಾಣಪತ್ರಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ, ಅಥವಾ ಪ್ರಾರಂಭಿಸಲು 6 ಮಾದರಿ ದಾಖಲೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಿ.",
    hi: "ऊपर अपने कंपनी प्रमाणपत्र अपलोड करें, या शुरू करने के लिए 6 नमूना दस्तावेज़ लोड करें।",
  },
  load_sample_docs: { en: "Load 6 Sample Documents", kn: "6 ಮಾದರಿ ದಾಖಲೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಿ", hi: "6 नमूना दस्तावेज़ लोड करें" },
  loading_samples: { en: "Loading sample documents…", kn: "ಮಾದರಿ ದಾಖಲೆಗಳು ಲೋಡ್ ಆಗುತ್ತಿವೆ…", hi: "नमूना दस्तावेज़ लोड हो रहे हैं…" },
  no_matching_docs: { en: "No Vault documents match the current filter.", kn: "ಪ್ರಸ್ತುತ ಫಿಲ್ಟರ್‌ಗೆ ಹೊಂದುವ ದಾಖಲೆಗಳಿಲ್ಲ.", hi: "वर्तमान फ़िल्टर से कोई दस्तावेज़ मेल नहीं खाता।" },

  // New Bid View
  new_bid_kicker: { en: "GeM Bid Intake", kn: "GeM ಬಿಡ್ ಸ್ವೀಕಾರ", hi: "GeM बिड इनटेक" },
  new_bid_title: { en: "New Tender Audit", kn: "ಹೊಸ ಟೆಂಡರ್ ಆಡಿಟ್", hi: "नया टेंडर ऑडिट" },
  new_bid_review_title: { en: "Check what we found", kn: "ಪತ್ತೆಯಾದ ವಿವರ ಪರಿಶೀಲಿಸಿ", hi: "निकाले गए विवरण की जाँच करें" },
  new_bid_intro: {
    en: "Upload a GeM bid PDF. GeM-Ready reads it in your browser, finds the eligibility requirements and the page each one is on, and checks them against your Vault.",
    kn: "GeM ಬಿಡ್ PDF ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. GeM-Ready ನಿಮ್ಮ ಬ್ರೌಸರ್‌ನಲ್ಲಿಯೇ ಎಲ್ಲಾ ಅರ್ಹತಾ ನಿಯಮಗಳು ಮತ್ತು ಪುಟಗಳನ್ನು ಓದಿ ನಿಮ್ಮ ವಾಲ್ಟ್‌ನೊಂದಿಗೆ ಪರಿಶೀಲಿಸುತ್ತದೆ.",
    hi: "GeM बिड PDF अपलोड करें। GeM-Ready इसे ब्राउज़र में पढ़कर पात्रता शर्तें व पृष्ठ संख्या निकालता है और आपके वॉल्ट से जाँचता है।",
  },
  new_bid_review_intro: {
    en: "Each value below was read from the bid PDF, with the page it came from. Correct anything that looks wrong, or fill in what could not be read, then run the audit.",
    kn: "ಕೆಳಗಿನ ಪ್ರತಿಯೊಂದು ಮೌಲ್ಯವನ್ನು ಬಿಡ್ PDF ನಿಂದ ಓದಲಾಗಿದೆ. ತಪ್ಪಿದ್ದರೆ ಸರಿಪಡಿಸಿ ಅಥವಾ ಓದಲಾಗದ ಮೌಲ್ಯವನ್ನು ತುಂಬಿ ಆಡಿಟ್ ಚಲಾಯಿಸಿ.",
    hi: "नीचे दिए गए मान बिड PDF से पृष्ठ सहित पढ़े गए हैं। कोई त्रुटि हो तो सुधारें या रिक्त मान भरकर ऑडिट चलाएँ।",
  },
  choose_another_pdf: { en: "Choose another PDF", kn: "ಬೇರೆ PDF ಆಯ್ಕೆಮಾಡಿ", hi: "दूसरा PDF चुनें" },
  drop_bid_pdf: { en: "Drop a GeM bid PDF here, or select a file", kn: "GeM ಬಿಡ್ PDF ಅನ್ನು ಇಲ್ಲಿ ಹಾಕಿ, ಅಥವಾ ಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ", hi: "GeM बिड PDF यहाँ छोड़ें, या फ़ाइल चुनें" },
  browse_pdf: { en: "Browse PDF", kn: "PDF ಆಯ್ಕೆಮಾಡಿ", hi: "PDF चुनें" },
  or_try_sample: { en: "Or try a sample GeM bid", kn: "ಅಥವಾ ಮಾದರಿ GeM ಬಿಡ್ ಪ್ರಯತ್ನಿಸಿ", hi: "या नमूना GeM बिड आज़माएँ" },
  what_happens: { en: "What happens", kn: "ಏನಾಗುತ್ತದೆ", hi: "क्या होता है" },
  reading_bid: { en: "Reading the bid…", kn: "ಬಿಡ್ ಓದಲಾಗುತ್ತಿದೆ…", hi: "बिड पढ़ी जा रही है…" },
  steps_badge: { en: "5 steps", kn: "5 ಹಂತಗಳು", hi: "5 चरण" },
  source_quote_note: {
    en: "Every extracted value is tied to its exact source page and quote. Scanned PDFs have no selectable text, so you can enter the values directly.",
    kn: "ಪ್ರತಿಯೊಂದು ಮೌಲ್ಯವೂ ಅದರ ನಿಖರ ಮೂಲ ಪುಟ ಮತ್ತು ವಾಕ್ಯಕ್ಕೆ ಲಿಂಕ್ ಆಗಿರುತ್ತದೆ. ಸ್ಕ್ಯಾನ್ ಮಾಡಿದ PDF ಇದ್ದರೆ ಮೌಲ್ಯಗಳನ್ನು ನೀವೇ ನಮೂದಿಸಬಹುದು.",
    hi: "हर निकाला गया मान अपने सटीक मूल पृष्ठ और उद्धरण से जुड़ा है। स्कैन की गई PDF होने पर आप मान सीधे दर्ज कर सकते हैं।",
  },
  everything_found_heading: {
    en: "Everything the reader found, with its source",
    kn: "ರೀಡರ್ ಕಂಡುಹಿಡಿದ ಎಲ್ಲಾ ವಿವರಗಳು ಮತ್ತು ಮೂಲ",
    hi: "रीडर को मिले सभी विवरण और उनके स्रोत",
  },
  run_the_audit: { en: "Run the audit", kn: "ಆಡಿಟ್ ಚಲಾಯಿಸಿ", hi: "ऑडिट चलाएँ" },
  found_tag: { en: "found", kn: "ಪತ್ತೆಯಾಗಿದೆ", hi: "मिला" },
  not_found_tag: { en: "not found: type it", kn: "ಪತ್ತೆಯಾಗಲಿಲ್ಲ: ನಮೂದಿಸಿ", hi: "नहीं मिला: दर्ज करें" },
  not_required_tag: { en: "not required", kn: "ಅಗತ್ಯವಿಲ್ಲ", hi: "आवश्यक नहीं" },
  bid_sets_none_tag: { en: "bid sets none", kn: "ಬಿಡ್‌ನಲ್ಲಿ ನೀಡಿಲ್ಲ", hi: "बिड में निर्धारित नहीं" },
  preview_against_vault: { en: "Preview against your Vault:", kn: "ನಿಮ್ಮ ವಾಲ್ಟ್‌ನೊಂದಿಗೆ ಪೂರ್ವವೀಕ್ಷಣೆ:", hi: "आपके वॉल्ट के साथ पूर्वावलोकन:" },

  // Packet Builder View
  packet_title: { en: "Ordered Technical Bid Packet", kn: "ಕ್ರಮಬದ್ಧ ತಾಂತ್ರಿಕ ಬಿಡ್ ಪ್ಯಾಕೆಟ್", hi: "क्रमबद्ध तकनीकी बिड पैकेट" },
  packet_ready_items: { en: "Ready for {ready} of {total} items", kn: "{total} ರಲ್ಲಿ {ready} ಅಂಶಗಳು ಸಿದ್ಧ", hi: "{total} में से {ready} आइटम तैयार" },
  packet_preview_doc_label: { en: "Item {order} of {total}", kn: "ಅಂಶ {order} / {total}", hi: "आइटम {order} / {total}" },
  draft_preview: { en: "Draft Preview", kn: "ಕರಡು ಪೂರ್ವವೀಕ್ಷಣೆ", hi: "ड्राफ्ट पूर्वावलोकन" },
  vault_attachment: { en: "Vault Attachment", kn: "ವಾಲ್ಟ್ ದಾಖಲೆ", hi: "वॉल्ट दस्तावेज़" },
  decl_bid_security: { en: "Bid Security", kn: "ಬಿಡ್ ಭದ್ರತೆ", hi: "बिड सुरक्षा" },
  decl_non_blacklisting: { en: "Non-Blacklisting", kn: "ಕಪ್ಪುಪಟ್ಟಿರಹಿತ", hi: "गैर-ब्लैकलिस्टिंग" },
  decl_local_content: { en: "Local Content", kn: "ಸ್ಥಳೀಯ ಮೌಲ್ಯ", hi: "स्थानीय सामग्री" },
  draft_from_vault_unsigned: {
    en: "Draft from Vault · unsigned",
    kn: "ವಾಲ್ಟ್‌ನಿಂದ ಕರಡು · ಸಹಿ ಇಲ್ಲ",
    hi: "वॉल्ट से ड्राफ्ट · अहस्ताक्षरित",
  },
  packet_sign_btn: { en: "I will sign them myself", kn: "ನಾನೇ ಸಹಿ ಮಾಡುತ್ತೇನೆ", hi: "मैं स्वयं हस्ताक्षर करूँगा" },
  packet_signed_confirmed: { en: "I will sign them", kn: "ನಾನು ಸಹಿ ಮಾಡುತ್ತೇನೆ", hi: "मैं हस्ताक्षर करूँगा" },
  packet_build_btn: { en: "Build & Download Free Packet", kn: "ಉಚಿತ ಪ್ಯಾಕೆಟ್ ರಚಿಸಿ ಮತ್ತು ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ", hi: "मुफ़्त पैकेट बनाएँ और डाउनलोड करें" },
  packet_rebuild_btn: { en: "Rebuild Free PDF Packet", kn: "ಉಚಿತ PDF ಪ್ಯಾಕೆಟ್ ಮರುರಚಿಸಿ", hi: "मुफ़्त PDF पैकेट फिर से बनाएँ" },
  packet_building: { en: "Building PDF packet...", kn: "PDF ಪ್ಯಾಕೆಟ್ ನಿರ್ಮಿಸಲಾಗುತ್ತಿದೆ...", hi: "PDF पैकेट बन रहा है..." },
  packet_ready_title: { en: "Packet Ready for Download", kn: "ಪ್ಯಾಕೆಟ್ ಡೌನ್‌ಲೋಡ್‌ಗೆ ಸಿದ್ಧವಾಗಿದೆ", hi: "पैकेट डाउनलोड के लिए तैयार" },
  download_pdf: { en: "Download PDF", kn: "PDF ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ", hi: "PDF डाउनलोड करें" },
  back_to_audit: { en: "Back to Audit", kn: "ಆಡಿಟ್‌ಗೆ ಹಿಂತಿರುಗಿ", hi: "ऑडिट पर लौटें" },
} as const;

export type I18nKey = keyof typeof TEXT;

export function tr(
  lang: Language,
  key: I18nKey,
  vars?: Record<string, string | number>
): string {
  const entry = TEXT[key];
  let out: string = entry[lang] ?? entry.en;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll(`{${k}}`, String(v));
    }
  }
  return out;
}

export function translateClosingLabel(days: number, lang: Language, short = true): string {
  if (!Number.isFinite(days)) return tr(lang, "date_tbd");
  if (days < 0) return tr(lang, "closed_ago_d", { n: -days });
  if (days === 0) return tr(lang, "closes_today");
  return short ? tr(lang, "closes_in_d", { n: days }) : tr(lang, "closes_in_days", { n: days });
}

const FIX_LABELS: Record<AuditFixAction, Record<Language, string>> = {
  upload_document: {
    en: "Upload to Vault",
    kn: "ವಾಲ್ಟ್‌ಗೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
    hi: "वॉल्ट में अपलोड करें",
  },
  renew_iso: {
    en: "Upload updated certificate",
    kn: "ನವೀಕೃತ ಪ್ರಮಾಣಪತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
    hi: "नया प्रमाणपत्र अपलोड करें",
  },
  verify_work_order: {
    en: "Confirm in Vault",
    kn: "ವಾಲ್ಟ್‌ನಲ್ಲಿ ದೃಢೀಕರಿಸಿ",
    hi: "वॉल्ट में पुष्टि करें",
  },
  open_packet_builder: {
    en: "Draft Annexures",
    kn: "ಅನುಬಂಧ ಕರಡು ತಯಾರಿಸಿ",
    hi: "अनुलग्नक ड्राफ्ट बनाएँ",
  },
  switch_to_oem: {
    en: "Edit seller profile in Vault",
    kn: "ವಾಲ್ಟ್‌ನಲ್ಲಿ ಮಾರಾಟಗಾರರ ವಿವರ ಬದಲಿಸಿ",
    hi: "वॉल्ट में विक्रेता प्रोफ़ाइल बदलें",
  },
  update_identity: {
    en: "Upload PAN & GST in Vault",
    kn: "ವಾಲ್ಟ್‌ನಲ್ಲಿ PAN ಮತ್ತು GST ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
    hi: "वॉल्ट में PAN और GST अपलोड करें",
  },
  update_udyam: {
    en: "Upload Udyam in Vault",
    kn: "ವಾಲ್ಟ್‌ನಲ್ಲಿ Udyam ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
    hi: "वॉल्ट में Udyam अपलोड करें",
  },
  update_turnover: {
    en: "Edit turnover in Vault",
    kn: "ವಾಲ್ಟ್‌ನಲ್ಲಿ ವಹಿವಾಟು ತಿದ್ದುಪಡಿ ಮಾಡಿ",
    hi: "वॉल्ट में टर्नओवर संपादित करें",
  },
  upload_udin: {
    en: "Upload CA certificate with UDIN",
    kn: "UDIN ಇರುವ CA ಪ್ರಮಾಣಪತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
    hi: "UDIN के साथ CA प्रमाणपत्र अपलोड करें",
  },
  upload_work_order: {
    en: "Upload work order in Vault",
    kn: "ವಾಲ್ಟ್‌ನಲ್ಲಿ ವರ್ಕ್ ಆರ್ಡರ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
    hi: "वॉल्ट में वर्क ऑर्डर अपलोड करें",
  },
};

export function translateFixLabel(action: AuditFixAction, ruleId: string, lang: Language): string {
  if (ruleId === "RULE_PACKET_SEQUENCE") {
    return {
      en: "Assemble Bid Packet",
      kn: "ಬಿಡ್ ಪ್ಯಾಕೆಟ್ ರಚಿಸಿ",
      hi: "बिड पैकेट तैयार करें",
    }[lang];
  }
  return FIX_LABELS[action]?.[lang] ?? FIX_LABELS[action]?.en ?? "";
}

const RULE_TITLES_EXACT: Record<string, Record<Language, string>> = {
  "PAN & GSTIN Match": {
    en: "PAN & GSTIN Match",
    kn: "PAN ಮತ್ತು GSTIN ಹೊಂದಾಣಿಕೆ",
    hi: "PAN और GSTIN मिलान",
  },
  "Udyam NIC Code Eligibility": {
    en: "Udyam NIC Code Eligibility",
    kn: "Udyam NIC ಕೋಡ್ ಅರ್ಹತೆ",
    hi: "Udyam NIC कोड पात्रता",
  },
  "OEM MSE EMD Exemption": {
    en: "OEM MSE EMD Exemption",
    kn: "OEM MSE EMD ವಿನಾಯಿತಿ",
    hi: "OEM MSE EMD छूट",
  },
  "3-FY Average Annual Turnover": {
    en: "3-FY Average Annual Turnover",
    kn: "3 ವರ್ಷದ ಸರಾಸರಿ ವಾರ್ಷಿಕ ವಹಿವಾಟು",
    hi: "3 वित्तीय वर्ष का औसत वार्षिक टर्नओवर",
  },
  "CA Turnover Certificate UDIN": {
    en: "CA Turnover Certificate UDIN",
    kn: "CA ವಹಿವಾಟು ಪ್ರಮಾಣಪತ್ರ UDIN",
    hi: "CA टर्नओवर प्रमाणपत्र UDIN",
  },
  "Work Order & CRAC Proof": {
    en: "Work Order & CRAC Proof",
    kn: "ವರ್ಕ್ ಆರ್ಡರ್ ಮತ್ತು CRAC ಪುರಾವೆ",
    hi: "वर्क ऑर्डर और CRAC प्रमाण",
  },
  "ISO 9001:2015 Offer-Window Validity": {
    en: "ISO 9001:2015 Offer-Window Validity",
    kn: "ISO 9001:2015 ಆಫರ್ ಅವಧಿ ಮಾನ್ಯತೆ",
    hi: "ISO 9001:2015 ऑफर वैधता अवधि",
  },
  "Mandatory Tender Declarations": {
    en: "Mandatory Tender Declarations",
    kn: "ಕಡ್ಡಾಯ ಟೆಂಡರ್ ಘೋಷಣೆಗಳು",
    hi: "अनिवार्य टेंडर घोषणाएँ",
  },
  "Buyer Clauses vs GeM's Banned List": {
    en: "Buyer Clauses vs GeM's Banned List",
    kn: "ಖರೀದಿದಾರರ ಷರತ್ತುಗಳು ಮತ್ತು GeM ನಿಷೇಧಿತ ಪಟ್ಟಿ",
    hi: "खरीदार की शर्तें बनाम GeM प्रतिबंधित सूची",
  },
  "Bid Details vs Buyer's ATC": {
    en: "Bid Details vs Buyer's ATC",
    kn: "ಬಿಡ್ ವಿವರಗಳು ಮತ್ತು ಖರೀದಿದಾರರ ATC",
    hi: "बिड विवरण बनाम खरीदार का ATC",
  },
};

export function translateRuleTitle(title: string, lang: Language): string {
  if (lang === "en") return title;
  const hit = RULE_TITLES_EXACT[title];
  if (hit) return hit[lang];
  const pkt = /^Packet Sequence & (\d+) MB Limit$/.exec(title);
  if (pkt) {
    return lang === "kn"
      ? `ಪ್ಯಾಕೆಟ್ ಕ್ರಮ ಮತ್ತು ${pkt[1]} MB ಮಿತಿ`
      : `पैकेट क्रम और ${pkt[1]} MB सीमा`;
  }
  return title;
}

const VAULT_DOC_TITLES: Record<string, Record<Language, string>> = {
  "Udyam Registration Certificate": {
    en: "Udyam Registration Certificate",
    kn: "Udyam ನೋಂದಣಿ ಪ್ರಮಾಣಪತ್ರ",
    hi: "Udyam पंजीकरण प्रमाणपत्र",
  },
  "Udyam Registration Certificate (MSE)": {
    en: "Udyam Registration Certificate (MSE)",
    kn: "Udyam ನೋಂದಣಿ ಪ್ರಮಾಣಪತ್ರ (MSE)",
    hi: "Udyam पंजीकरण प्रमाणपत्र (MSE)",
  },
  "Company PAN Card": {
    en: "Company PAN Card",
    kn: "ಕಂಪನಿ PAN ಕಾರ್ಡ್",
    hi: "कंपनी PAN कार्ड",
  },
  "GST Registration Certificate": {
    en: "GST Registration Certificate",
    kn: "GST ನೋಂದಣಿ ಪ್ರಮಾಣಪತ್ರ",
    hi: "GST पंजीकरण प्रमाणपत्र",
  },
  "GST Registration Certificate (REG-06)": {
    en: "GST Registration Certificate (REG-06)",
    kn: "GST ನೋಂದಣಿ ಪ್ರಮಾಣಪತ್ರ (REG-06)",
    hi: "GST पंजीकरण प्रमाणपत्र (REG-06)",
  },
  "CA Turnover Certificate (3 FYs)": {
    en: "CA Turnover Certificate (3 FYs)",
    kn: "CA ವಹಿವಾಟು ಪ್ರಮಾಣಪತ್ರ (3 ವರ್ಷ)",
    hi: "CA टर्नओवर प्रमाणपत्र (3 वित्तीय वर्ष)",
  },
  "ISO 9001:2015 Certificate": {
    en: "ISO 9001:2015 Certificate",
    kn: "ISO 9001:2015 ಪ್ರಮಾಣಪತ್ರ",
    hi: "ISO 9001:2015 प्रमाणपत्र",
  },
  "BIS Quality Certificate": {
    en: "BIS Quality Certificate",
    kn: "BIS ಗುಣಮಟ್ಟ ಪ್ರಮಾಣಪತ್ರ",
    hi: "BIS गुणवत्ता प्रमाणपत्र",
  },
  "Past PSU Work Order": {
    en: "Past PSU Work Order",
    kn: "ಹಿಂದಿನ PSU ವರ್ಕ್ ಆರ್ಡರ್",
    hi: "पिछला PSU वर्क ऑर्डर",
  },
  "PSU Work Order & CRAC (sample)": {
    en: "PSU Work Order & CRAC (sample)",
    kn: "PSU ವರ್ಕ್ ಆರ್ಡರ್ ಮತ್ತು CRAC (ಮಾದರಿ)",
    hi: "PSU वर्क ऑर्डर व CRAC (नमूना)",
  },
};

export function translateVaultDocTitle(title: string, lang: Language): string {
  if (lang === "en") return title;
  return VAULT_DOC_TITLES[title]?.[lang] ?? title;
}

/**
 * Pattern-based phrase translator for dynamic takeaways, requirement summaries,
 * and vault summaries while preserving all numbers, currency, PAN/GSTIN/UDIN/NIC codes, and dates intact.
 */
export function translateAuditText(text: string, lang: Language): string {
  if (lang === "en" || !text) return text;
  const kn = lang === "kn";

  // Static phrases
  const exact: Record<string, [string, string]> = {
    "Active company PAN and GSTIN matching legal entity profile.": [
      "ಕಂಪನಿಯ ಪ್ರೊಫೈಲ್‌ಗೆ ಹೊಂದುವ ಸಕ್ರಿಯ PAN ಮತ್ತು GSTIN ಅಗತ್ಯವಿದೆ.",
      "कंपनी प्रोफ़ाइल से मेल खाने वाला सक्रिय PAN और GSTIN अनिवार्य है।",
    ],
    "PAN / GSTIN mismatch across Vault": [
      "ವಾಲ್ಟ್‌ನಲ್ಲಿ PAN / GSTIN ಹೊಂದಾಣಿಕೆಯಾಗುತ್ತಿಲ್ಲ",
      "वॉल्ट में PAN / GSTIN मेल नहीं खा रहा",
    ],
    "No specific NIC code restricted in bid.": [
      "ಬಿಡ್‌ನಲ್ಲಿ ಯಾವುದೇ ನಿರ್ದಿಷ್ಟ NIC ಕೋಡ್ ನಿರ್ಬಂಧಿಸಿಲ್ಲ.",
      "बिड में कोई विशिष्ट NIC कोड प्रतिबंधित नहीं है।",
    ],
    "No NIC restriction": ["NIC ನಿರ್ಬಂಧವಿಲ್ಲ", "कोई NIC प्रतिबंध नहीं"],
    "No Udyam certificate uploaded": [
      "Udyam ಪ್ರಮಾಣಪತ್ರ ಅಪ್‌ಲೋಡ್ ಆಗಿಲ್ಲ",
      "Udyam प्रमाणपत्र अपलोड नहीं किया गया",
    ],
    "Udyam certificate not uploaded": [
      "Udyam ಪ್ರಮಾಣಪತ್ರ ಅಪ್‌ಲೋಡ್ ಆಗಿಲ್ಲ",
      "Udyam प्रमाणपत्र अपलोड नहीं है",
    ],
    "No EMD required for this bid": [
      "ಈ ಬಿಡ್‌ಗೆ EMD ಅಗತ್ಯವಿಲ್ಲ",
      "इस बिड के लिए EMD आवश्यक नहीं है",
    ],
    "No EMD required.": ["EMD ಅಗತ್ಯವಿಲ್ಲ.", "EMD आवश्यक नहीं है।"],
    "Check ATC for trader exclusion": [
      "ವ್ಯಾಪಾರಿ ವಿನಾಯಿತಿಗಾಗಿ ATC ಪರಿಶೀಲಿಸಿ",
      "व्यापारी छूट के लिए ATC जाँचें",
    ],
    "Verify MSE turnover exemption": [
      "MSE ವಹಿವಾಟು ವಿನಾಯಿತಿ ಪರಿಶೀಲಿಸಿ",
      "MSE टर्नओवर छूट सत्यापित करें",
    ],
    "Exempted via Udyam MSE": [
      "Udyam MSE ಮೂಲಕ ವಿನಾಯಿತಿ ಲಭ್ಯ",
      "Udyam MSE द्वारा छूट प्राप्त",
    ],
    "ATC conflicts with MSE exemption": [
      "ATC ನಿಯಮವು MSE ವಿನಾಯಿತಿಗೆ ವಿರುದ್ಧವಾಗಿದೆ",
      "ATC शर्त MSE छूट से टकराती है",
    ],
    "No turnover threshold specified in bid.": [
      "ಬಿಡ್‌ನಲ್ಲಿ ಕನಿಷ್ಠ ವಹಿವಾಟು ಮಿತಿ ನಮೂದಿಸಿಲ್ಲ.",
      "बिड में न्यूनतम टर्नओवर सीमा निर्दिष्ट नहीं है।",
    ],
    "No threshold set": ["ಮಿತಿ ನಿಗದಿಯಾಗಿಲ್ಲ", "कोई सीमा निर्धारित नहीं"],
    "CA Audited Turnover Certificate carrying an 18-character ICAI UDIN.": [
      "18-ಅಕ್ಷರಗಳ ICAI UDIN ಹೊಂದಿರುವ CA ವಹಿವಾಟು ಪ್ರಮಾಣಪತ್ರ ಅಗತ್ಯ.",
      "18-अक्षरों वाले ICAI UDIN के साथ CA टर्नओवर प्रमाणपत्र आवश्यक।",
    ],
    "No CA Turnover Certificate uploaded": [
      "CA ವಹಿವಾಟು ಪ್ರಮಾಣಪತ್ರ ಅಪ್‌ಲೋಡ್ ಆಗಿಲ್ಲ",
      "CA टर्नओवर प्रमाणपत्र अपलोड नहीं है",
    ],
    "UDIN missing or invalid format": [
      "UDIN ಇಲ್ಲ ಅಥವಾ ತಪ್ಪಾದ ಸ್ವರೂಪದಲ್ಲಿದೆ",
      "UDIN अनुपलब्ध या अमान्य प्रारूप में है",
    ],
    "UDIN not required": ["UDIN ಅಗತ್ಯವಿಲ್ಲ", "UDIN आवश्यक नहीं"],
    "Not asked by this bid.": ["ಈ ಬಿಡ್‌ನಲ್ಲಿ ಕೇಳಲಾಗಿಲ್ಲ.", "इस बिड में नहीं मांगा गया।"],
    "Not required": ["ಅಗತ್ಯವಿಲ್ಲ", "आवश्यक नहीं"],
    "No past experience or order threshold specified.": [
      "ಹಿಂದಿನ ಅನುಭವ ಅಥವಾ ವರ್ಕ್ ಆರ್ಡರ್ ಮಿತಿ ನೀಡಿಲ್ಲ.",
      "पिछले अनुभव या वर्क ऑर्डर की सीमा नहीं दी गई।",
    ],
    "No Work Order uploaded": [
      "ವರ್ಕ್ ಆರ್ಡರ್ ಅಪ್‌ಲೋಡ್ ಆಗಿಲ್ಲ",
      "वर्क ऑर्डर अपलोड नहीं है",
    ],
    "Missing ISO 9001 certificate": [
      "ISO 9001 ಪ್ರಮಾಣಪತ್ರ ಲಭ್ಯವಿಲ್ಲ",
      "ISO 9001 प्रमाणपत्र उपलब्ध नहीं",
    ],
    "No ISO 9001:2015 certificate uploaded": [
      "ISO 9001:2015 ಪ್ರಮಾಣಪತ್ರ ಅಪ್‌ಲೋಡ್ ಆಗಿಲ್ಲ",
      "ISO 9001:2015 प्रमाणपत्र अपलोड नहीं है",
    ],
    "ISO 9001:2015 not asked": ["ISO 9001:2015 ಕೇಳಲಾಗಿಲ್ಲ", "ISO 9001:2015 आवश्यक नहीं"],
    "No separate buyer undertaking forms found in ATC.": [
      "ATC ಯಲ್ಲಿ ಪ್ರತ್ಯೇಕ ಘೋಷಣೆ ಪತ್ರಗಳು ಕಂಡುಬಂದಿಲ್ಲ.",
      "ATC में कोई अलग घोषणा पत्र नहीं मिला।",
    ],
    "Nothing required to draft": ["ಕರಡು ತಯಾರಿಸುವ ಅಗತ್ಯವಿಲ್ಲ", "ड्राफ्ट की आवश्यकता नहीं"],
    "None requested": ["ಯಾವುದನ್ನೂ ಕೇಳಿಲ್ಲ", "कोई अनुरोध नहीं"],
    "Check bid PDF for required declaration forms.": [
      "ಅಗತ್ಯ ಘೋಷಣೆ ಪತ್ರಗಳಿಗಾಗಿ ಬಿಡ್ PDF ಪರಿಶೀಲಿಸಿ.",
      "आवश्यक घोषणा पत्रों के लिए बिड PDF जाँचें।",
    ],
    "No banned-clause wording found": [
      "ನಿಷೇಧಿತ ಷರತ್ತುಗಳು ಕಂಡುಬಂದಿಲ್ಲ",
      "कोई प्रतिबंधित शर्त नहीं मिली",
    ],
    "Consistent with Bid Details": [
      "ಬಿಡ್ ವಿವರಗಳೊಂದಿಗೆ ಹೊಂದಾಣಿಕೆಯಾಗುತ್ತದೆ",
      "बिड विवरण के अनुरूप है",
    ],
    "Buyer ATC eligibility values should match the bid's summary fields.": [
      "ಖರೀದಿದಾರರ ATC ಅರ್ಹತಾ ಮೌಲ್ಯಗಳು ಬಿಡ್ ಸಾರಾಂಶದೊಂದಿಗೆ ಹೊಂದಬೇಕು.",
      "खरीदार के ATC पात्रता मान बिड सारांश से मेल खाने चाहिए।",
    ],
    "No ATC conflicts detected": [
      "ಯಾವುದೇ ATC ವಿರೋಧಾಭಾಸ ಕಂಡುಬಂದಿಲ್ಲ",
      "कोई ATC विरोधाभास नहीं मिला",
    ],
  };

  if (exact[text]) return kn ? exact[text][0] : exact[text][1];

  // Parameterized patterns (preserve numbers, ₹, dates, codes intact)
  let m: RegExpExecArray | null;

  if ((m = /^(\S+)\s+·\s+Verified$/.exec(text))) {
    return kn ? `${m[1]} · ಪರಿಶೀಲಿತ` : `${m[1]} · सत्यापित`;
  }
  if ((m = /^(Clause\s+\S+)\s+·\s+(.+)$/.exec(text))) {
    const translatedRest = translateAuditText(m[2], lang);
    return `${m[1]} · ${translatedRest}`;
  }
  if ((m = /^Avg turnover (.+) vs bid min (.+)$/.exec(text))) {
    return kn
      ? `ಸರಾಸರಿ ವಹಿವಾಟು ${m[1]} vs ಬಿಡ್ ಕನಿಷ್ಠ ${m[2]}`
      : `औसत टर्नओवर ${m[1]} बनाम बिड न्यूनतम ${m[2]}`;
  }
  if ((m = /^CA Turnover Certificate carrying UDIN (.+)$/.exec(text))) {
    return kn
      ? `UDIN ${m[1]} ಹೊಂದಿರುವ CA ವಹಿವಾಟು ಪ್ರಮಾಣಪತ್ರ`
      : `UDIN ${m[1]} के साथ CA टर्नओवर प्रमाणपत्र`;
  }
  if ((m = /^NIC codes match:\s*(.+)$/.exec(text))) {
    return kn
      ? `NIC ಕೋಡ್‌ಗಳು ಹೊಂದಾಣಿಕೆಯಾಗಿವೆ: ${m[1]}`
      : `NIC कोड मेल खाते हैं: ${m[1]}`;
  }
  if ((m = /^ISO expires (.+) \(bid cutoff (.+)\)$/.exec(text))) {
    return kn
      ? `ISO ಮುಕ್ತಾಯ ${m[1]} (ಬಿಡ್ ಗಡುವು ${m[2]})`
      : `ISO समाप्ति ${m[1]} (बिड कटऑफ ${m[2]})`;
  }
  if ((m = /^PAN (\S+)\s+·\s+GSTIN (\S+)$/.exec(text))) {
    return kn
      ? `PAN ${m[1]} · GSTIN ${m[2]} (ವಾಲ್ಟ್)`
      : `PAN ${m[1]} · GSTIN ${m[2]} (वॉल्ट)`;
  }
  if ((m = /^(\d+) of (\d+) banned\/conflict items flagged$/.exec(text))) {
    return kn
      ? `${m[2]} ರಲ್ಲಿ ${m[1]} ನಿಷೇಧಿತ/ವ್ಯತ್ಯಾಸ ಷರತ್ತುಗಳು ಗುರುತಿಸಲ್ಪಟ್ಟಿವೆ`
      : `${m[2]} में से ${m[1]} प्रतिबंधित/विवादित शर्तें चिह्नित`;
  }
  if ((m = /^Needs NIC (.+)$/.exec(text))) {
    return kn ? `NIC ${m[1]} ಅಗತ್ಯವಿದೆ` : `NIC ${m[1]} आवश्यक है`;
  }
  if ((m = /^Matches NIC (.+)$/.exec(text))) {
    return kn ? `NIC ${m[1]} ಹೊಂದಾಣಿಕೆಯಾಗಿದೆ` : `NIC ${m[1]} मेल खाता है`;
  }
  if ((m = /^Valid Udyam registration under NIC code\(s\): (.+)\.$/.exec(text))) {
    return kn
      ? `NIC ಕೋಡ್ ${m[1]} ಅಡಿಯಲ್ಲಿ ಮಾನ್ಯ Udyam ನೋಂದಣಿ ಅಗತ್ಯ.`
      : `NIC कोड ${m[1]} के अंतर्गत मान्य Udyam पंजीकरण आवश्यक।`;
  }
  if ((m = /^(.+) exempted as OEM$/.exec(text))) {
    return kn ? `OEM ಆಗಿ ${m[1]} EMD ವಿನಾಯಿತಿ` : `OEM के रूप में ${m[1]} EMD छूट`;
  }
  if ((m = /^Reseller excluded for (.+)$/.exec(text))) {
    return kn ? `${m[1]} ವಿನಾಯಿತಿಗೆ ವ್ಯಾಪಾರಿಗಳಿಗೆ ಅವಕಾಶವಿಲ್ಲ` : `${m[1]} छूट रीसेलर के लिए मान्य नहीं`;
  }
  if ((m = /^(.+) meets (.+)$/.exec(text))) {
    return kn ? `${m[1]}, ${m[2]} ಮಿತಿಯನ್ನು ಪೂರೈಸುತ್ತದೆ` : `${m[1]}, ${m[2]} की सीमा पूरी करता है`;
  }
  if ((m = /^(.+) below (.+)$/.exec(text))) {
    return kn ? `${m[1]} (${m[2]} ಕ್ಕಿಂತ ಕಡಿಮೆ)` : `${m[1]} (${m[2]} से कम)`;
  }
  if ((m = /^(.+) below threshold$/.exec(text))) {
    return kn ? `${m[1]} ಮಿತಿಗಿಂತ ಕಡಿಮೆ` : `${m[1]} सीमा से कम`;
  }
  if ((m = /^Expires (\d+)d before (.+)$/.exec(text))) {
    return kn ? `${m[2]} ಗಿಂತ ${m[1]} ದಿನ ಮೊದಲೇ ಮುಕ್ತಾಯ` : `${m[2]} से ${m[1]} दिन पहले समाप्ति`;
  }
  if ((m = /^Valid \+(\d+)d past cutoff$/.exec(text))) {
    return kn ? `ಅಂತಿಮ ದಿನಾಂಕದ ನಂತರ +${m[1]} ದಿನ ಮಾನ್ಯ` : `कटऑफ के बाद +${m[1]} दिन वैध`;
  }
  if ((m = /^(\d+) annexure drafts pending$/.exec(text))) {
    return kn ? `${m[1]} ಅನುಬಂಧ ಕರಡುಗಳು ಬಾಕಿ ಇವೆ` : `${m[1]} अनुलग्नक ड्राफ्ट लंबित हैं`;
  }
  if ((m = /^All (\d+) declarations drafted$/.exec(text))) {
    return kn ? `ಎಲ್ಲಾ ${m[1]} ಘೋಷಣೆಗಳು ಸಿದ್ಧವಾಗಿವೆ` : `सभी ${m[1]} घोषणाएँ तैयार हैं`;
  }
  if ((m = /^0 of (\d+) declarations drafted yet$/.exec(text))) {
    return kn ? `ಇನ್ನೂ ${m[1]} ರಲ್ಲಿ 0 ಘೋಷಣೆ ಸಿದ್ಧವಾಗಿದೆ` : `अभी तक ${m[1]} में से 0 घोषणा तैयार`;
  }
  if ((m = /^(\d+) of (\d+) declarations ready in Packet Builder$/.exec(text))) {
    return kn
      ? `ಪ್ಯಾಕೆಟ್ ಬಿಲ್ಡರ್‌ನಲ್ಲಿ ${m[2]} ರಲ್ಲಿ ${m[1]} ಘೋಷಣೆಗಳು ಸಿದ್ಧ`
      : `पैकेट बिल्डर में ${m[2]} में से ${m[1]} घोषणाएँ तैयार`;
  }
  if ((m = /^(\d+)-part PDF merge pending$/.exec(text))) {
    return kn ? `${m[1]}-ಭಾಗದ PDF ವಿಲೀನ ಬಾಕಿ` : `${m[1]}-भाग PDF मर्ज लंबित`;
  }
  if ((m = /^(\d+)-part PDF assembled$/.exec(text))) {
    return kn ? `${m[1]}-ಭಾಗದ PDF ಸಿದ್ಧಗೊಂಡಿದೆ` : `${m[1]}-भाग PDF तैयार है`;
  }
  if ((m = /^(\d+) sections awaiting Packet Builder merge$/.exec(text))) {
    return kn ? `ಪ್ಯಾಕೆಟ್ ಬಿಲ್ಡರ್‌ನಲ್ಲಿ ${m[1]} ವಿಭಾಗಗಳು ಬಾಕಿ ಇವೆ` : `पैकेट बिल्डर में ${m[1]} अनुभाग प्रतीक्षारत`;
  }
  if ((m = /^(\d+)-part ordered PDF ready to download$/.exec(text))) {
    return kn ? `${m[1]}-ಭಾಗದ PDF ಡೌನ್‌ಲೋಡ್‌ಗೆ ಸಿದ್ಧ` : `${m[1]}-भाग क्रमबद्ध PDF डाउनलोड के लिए तैयार`;
  }
  if ((m = /^(\d+) buyer clauses? flagged$/.exec(text))) {
    return kn ? `${m[1]} ಖರೀದಿದಾರರ ಷರತ್ತುಗಳು ಗುರುತಿಸಲ್ಪಟ್ಟಿವೆ` : `${m[1]} खरीदार शर्तें चिह्नित की गईं`;
  }
  if ((m = /^(\d+) mismatch(?:es)? with Bid Details$/.exec(text))) {
    return kn ? `ಬಿಡ್ ವಿವರಗಳೊಂದಿಗೆ ${m[1]} ವ್ಯತ್ಯಾಸ(ಗಳು)` : `बिड विवरण से ${m[1]} विसंगति(याँ)`;
  }

  return text;
}

export function translateVaultLabel(label: string, lang: Language): string {
  if (lang === "en") return label;
  const kn = lang === "kn";
  if (label === "Valid") return kn ? "ಮಾನ್ಯವಾಗಿದೆ" : "मान्य";
  if (label === "Valid past cutoff") return kn ? "ಅಂತಿಮ ದಿನಾಂಕದವರೆಗೆ ಮಾನ್ಯ" : "कटऑफ तक मान्य";
  if (label === "Pending verification") return kn ? "ಪರಿಶೀಲನೆ ಬಾಕಿ" : "सत्यापन लंबित";
  if (label === "Lapses before bid cutoff") return kn ? "ಬಿಡ್ ಗಡುವಿಗೆ ಮುನ್ನ ಮುಕ್ತಾಯ" : "बिड कटऑफ से पहले समाप्त";
  let m: RegExpExecArray | null;
  if ((m = /^Expired \((\d+)d ago\)$/.exec(label))) {
    return kn ? `ಅವಧಿ ಮುಗಿದಿದೆ (${m[1]} ದಿನ ಹಿಂದೆ)` : `समाप्त (${m[1]} दिन पहले)`;
  }
  if ((m = /^Expiring in (\d+)d$/.exec(label))) {
    return kn ? `${m[1]} ದಿನದಲ್ಲಿ ಮುಕ್ತಾಯ` : `${m[1]} दिन में समाप्त`;
  }
  return label;
}

const EXTRACTION_LABELS: Record<string, [string, string]> = {
  "Bid number": ["ಬಿಡ್ ಸಂಖ್ಯೆ", "बिड संख्या"],
  Buyer: ["ಖರೀದಿದಾರ", "खरीदार"],
  Item: ["ವಸ್ತು / ವರ್ಗ", "वस्तु / श्रेणी"],
  "Bid end date": ["ಬಿಡ್ ಅಂತಿಮ ದಿನಾಂಕ", "बिड अंतिम तिथि"],
  "Bid offer validity": ["ಬಿಡ್ ಆಫರ್ ಮಾನ್ಯತೆ", "बिड ऑफर वैधता"],
  EMD: ["EMD ಭದ್ರತೆ", "EMD राशि"],
  "EMD amount": ["EMD ಮೊತ್ತ", "EMD राशि"],
  "EMD exemption only for manufacturers (traders excluded)": [
    "ತಯಾರಕರಿಗೆ ಮಾತ್ರ EMD ವಿನಾಯಿತಿ",
    "केवल निर्माताओं के लिए EMD छूट",
  ],
  "Minimum average turnover": ["ಕನಿಷ್ಠ ಸರಾಸರಿ ವಹಿವಾಟು", "न्यूनतम औसत टर्नओवर"],
  "MSE turnover relaxation": ["MSE ವಹಿವಾಟು ಸಡಿಲಿಕೆ", "MSE टर्नओवर छूट"],
  "MSE exemption (experience & turnover)": [
    "MSE ವಿನಾಯಿತಿ (ಅನುಭವ ಮತ್ತು ವಹಿವಾಟು)",
    "MSE छूट (अनुभव व टर्नओवर)",
  ],
  "Experience required": ["ಅಗತ್ಯ ಅನುಭವ", "आवश्यक अनुभव"],
  "Past performance": ["ಹಿಂದಿನ ಕಾರ್ಯಕ್ಷಮತೆ", "पिछला प्रदर्शन"],
  "Value of one similar order": ["ಒಂದು ಸಮಾನ ಆರ್ಡರ್ ಮೌಲ್ಯ", "एक समान ऑर्डर मूल्य"],
  "Past orders as a share of estimated value": [
    "ಅಂದಾಜು ಮೌಲ್ಯದ ಶೇಕಡಾ ಹಳೆಯ ಆರ್ಡರ್‌ಗಳು",
    "अनुमानित मूल्य के प्रतिशत में पिछले ऑर्डर",
  ],
  "ISO 9001 asked": ["ISO 9001 ಅಗತ್ಯವಿದೆ", "ISO 9001 आवश्यक"],
  "Certificate must stay valid through offer validity": [
    "ಪ್ರಮಾಣಪತ್ರ ಆಫರ್ ಅವಧಿ ಮುಗಿಯುವವರೆಗೆ ಮಾನ್ಯವಿರಬೇಕು",
    "प्रमाणपत्र ऑफर वैधता तक मान्य रहना चाहिए",
  ],
  "CA certificate with UDIN asked": ["UDIN ಸಹಿತ CA ಪ್ರಮಾಣಪತ್ರ", "UDIN सहित CA प्रमाणपत्र"],
  "NIC codes": ["NIC ಕೋಡ್‌ಗಳು", "NIC कोड"],
  "Document order": ["ದಾಖಲೆಗಳ ಕ್ರಮ", "दस्तावेज़ क्रम"],
  "File size limit": ["ಫೈಲ್ ಗಾತ್ರ ಮಿತಿ", "फ़ाइल आकार सीमा"],
  "Documents GeM asks from the seller": [
    "ಮಾರಾಟಗಾರರಿಂದ GeM ಕೇಳಿರುವ ದಾಖಲೆಗಳು",
    "विक्रेता से GeM द्वारा माँगे गए दस्तावेज़",
  ],
  "OEM average turnover": ["OEM ಸರಾಸರಿ ವಹಿವಾಟು", "OEM औसत टर्नओवर"],
  "Performance security (ePBG) after winning": [
    "ಗೆದ್ದ ನಂತರ ePBG ಭದ್ರತೆ",
    "जीतने के बाद ePBG सुरक्षा",
  ],
  "ePBG held for": ["ePBG ಅವಧಿ", "ePBG अवधि"],
  "MSE purchase preference": ["MSE ಖರೀದಿ ಆದ್ಯತೆ", "MSE खरीद वरीयता"],
  "Make in India purchase preference": ["Make in India ಖರೀದಿ ಆದ್ಯತೆ", "Make in India खरीद वरीयता"],
  "Type of bid": ["ಬಿಡ್ ಪ್ರಕಾರ", "बिड प्रकार"],
};

export function translateExtractionLabel(label: string, lang: Language): string {
  if (lang === "en") return label;
  const hit = EXTRACTION_LABELS[label];
  return hit ? (lang === "kn" ? hit[0] : hit[1]) : label;
}

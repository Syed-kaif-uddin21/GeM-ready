"use client";

/*
 * After the bid: the seller reports the result GeM showed them. GeM-Ready places the reason against the check
 * that ran before the bid (warned / missed / you confirmed it / new), says whether the one-time 48-hour
 * representation is worth raising before drafting it, and gives back the buyer's record once enough results
 * exist. A miss on a clause we marked met from the seller's documents means the check's fee back (demo: no money
 * moves) and a rule queued for a fix with a test. Results are kept in this browser in this prototype.
 */
import React, { useEffect, useMemo, useState } from "react";
import { ClipboardCheck, Copy, Check, Scale } from "lucide-react";
import type { AuditReport, CompanyProfile, Language, TenderSpec } from "@/lib/types";
import {
  BUYER_RECORD_MIN_REPORTS,
  buyerRecord,
  COURT_CASES,
  disqualificationDraft,
  hoursLeft,
  ledgerTotals,
  raiseAdvice,
  recordResult,
  type LedgerEntry,
} from "@/lib/rejectionLedger";
import { formatDisplayDate } from "@/lib/rulesEngine";

const KEY = "gem-ready:ledger:v1";

type L = Record<Language, string>;
const T: Record<string, L> = {
  head: { en: "After the bid: tell us the result", kn: "ಬಿಡ್ ನಂತರ: ಫಲಿತಾಂಶ ತಿಳಿಸಿ", hi: "बिड के बाद: नतीजा बताएँ" },
  sub: {
    en: "Paste the reason GeM showed you. You get a straight answer on whether to raise a representation, a draft if it is worth it, and this buyer's record once enough sellers have reported.",
    kn: "GeM ತೋರಿಸಿದ ಕಾರಣವನ್ನು ಅಂಟಿಸಿ. ಪ್ರಾತಿನಿಧ್ಯ ಸಲ್ಲಿಸಬೇಕೇ ಎಂಬ ನೇರ ಉತ್ತರ, ಅಗತ್ಯವಿದ್ದರೆ ಕರಡು, ಮತ್ತು ಸಾಕಷ್ಟು ವರದಿಗಳ ನಂತರ ಈ ಖರೀದಿದಾರರ ದಾಖಲೆ ಸಿಗುತ್ತದೆ.",
    hi: "GeM ने जो कारण दिखाया, वह चिपकाएँ। प्रतिवेदन देना चाहिए या नहीं, इसका सीधा जवाब, ज़रूरत हो तो मसौदा, और पर्याप्त रिपोर्ट के बाद इस खरीदार का रिकॉर्ड मिलेगा।",
  },
  qualified: { en: "Qualified", kn: "ಅರ್ಹ", hi: "योग्य" },
  disqualified: { en: "Disqualified", kn: "ಅನರ್ಹ", hi: "अयोग्य" },
  reason: { en: "Reason GeM showed you", kn: "GeM ತೋರಿಸಿದ ಕಾರಣ", hi: "GeM ने जो कारण दिखाया" },
  reasonPh: { en: "e.g. fails to qualify in Financial Turnover criterion", kn: "ಉದಾ: fails to qualify in Financial Turnover criterion", hi: "जैसे: fails to qualify in Financial Turnover criterion" },
  when: { en: "When the technical result was published", kn: "ತಾಂತ್ರಿಕ ಫಲಿತಾಂಶ ಪ್ರಕಟವಾದ ಸಮಯ", hi: "तकनीकी नतीजा कब प्रकाशित हुआ" },
  shot: { en: "I have a screenshot of the reason on GeM", kn: "GeM ನಲ್ಲಿನ ಕಾರಣದ ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ನನ್ನ ಬಳಿ ಇದೆ", hi: "मेरे पास GeM पर कारण का स्क्रीनशॉट है" },
  save: { en: "Save the result", kn: "ಫಲಿತಾಂಶ ಉಳಿಸಿ", hi: "नतीजा सहेजें" },
  good: { en: "Qualified. Good luck in the price round.", kn: "ಅರ್ಹರಾಗಿದ್ದೀರಿ. ಬೆಲೆ ಸುತ್ತಿಗೆ ಶುಭವಾಗಲಿ.", hi: "आप योग्य हैं। मूल्य दौर के लिए शुभकामनाएँ।" },
  warned: { en: "We flagged this before you bid", kn: "ಬಿಡ್‌ಗೂ ಮುನ್ನ ಇದನ್ನು ನಾವು ಗುರುತಿಸಿದ್ದೆವು", hi: "बिड से पहले हमने यह बताया था" },
  missed: { en: "We marked this as met from your documents. That is on us.", kn: "ನಿಮ್ಮ ದಾಖಲೆಗಳಿಂದ ಇದನ್ನು ಪೂರೈಸಲಾಗಿದೆ ಎಂದು ತೋರಿಸಿದ್ದೆವು. ಇದು ನಮ್ಮ ತಪ್ಪು.", hi: "आपके दस्तावेज़ों से हमने इसे पूरा बताया था। यह हमारी चूक है।" },
  refundDue: {
    en: "This check's ₹299 comes back to you (demo: no money moves). The rule that said “met” is queued for a fix, and your reason becomes its test.",
    kn: "ಈ ಪರಿಶೀಲನೆಯ ₹299 ನಿಮಗೆ ಹಿಂದಿರುಗುತ್ತದೆ (ಡೆಮೊ: ಹಣ ಚಲಿಸುವುದಿಲ್ಲ). “ಪೂರೈಸಲಾಗಿದೆ” ಎಂದ ನಿಯಮವನ್ನು ಸರಿಪಡಿಸಲಾಗುವುದು; ನಿಮ್ಮ ಕಾರಣವೇ ಅದರ ಪರೀಕ್ಷೆ.",
    hi: "इस जाँच के ₹299 आपको वापस (डेमो: कोई पैसा नहीं लगता)। जिस नियम ने “पूरा” कहा, उसे ठीक किया जाएगा, और आपका कारण उसका टेस्ट बनेगा।",
  },
  refundShot: {
    en: "Keep a screenshot of the reason as GeM shows it: the ₹299 comes back once we have it (demo). The rule that said “met” is queued for a fix either way.",
    kn: "GeM ತೋರಿಸುವ ಕಾರಣದ ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಇಟ್ಟುಕೊಳ್ಳಿ: ಅದು ಸಿಕ್ಕಾಗ ₹299 ಹಿಂದಿರುಗುತ್ತದೆ (ಡೆಮೊ).",
    hi: "GeM पर दिखे कारण का स्क्रीनशॉट रखें: मिलने पर ₹299 वापस (डेमो)। नियम हर हाल में ठीक होगा।",
  },
  youConfirmed: { en: "You ticked this yourself", kn: "ಇದನ್ನು ನೀವೇ ಟಿಕ್ ಮಾಡಿದ್ದೀರಿ", hi: "यह आपने स्वयं टिक किया था" },
  youConfirmedNote: {
    en: "Our check could not read it from your documents and asked you to confirm it. No refund for this one, but we look at the rule.",
    kn: "ನಿಮ್ಮ ದಾಖಲೆಗಳಿಂದ ಇದನ್ನು ಓದಲಾಗಲಿಲ್ಲ, ಆದ್ದರಿಂದ ಖಚಿತಪಡಿಸಲು ಕೇಳಲಾಗಿತ್ತು. ಇದಕ್ಕೆ ಮರುಪಾವತಿ ಇಲ್ಲ.",
    hi: "हम इसे आपके दस्तावेज़ों से नहीं पढ़ पाए थे, इसलिए पुष्टि माँगी थी। इसके लिए रिफ़ंड नहीं।",
  },
  new: { en: "No rule covers this reason yet", kn: "ಈ ಕಾರಣಕ್ಕೆ ಇನ್ನೂ ನಿಯಮವಿಲ್ಲ", hi: "इस कारण के लिए अभी कोई नियम नहीं है" },
  newNote: {
    en: "It goes to the team to become a rule with a test, so the next seller's check asks about it.",
    kn: "ಇದನ್ನು ನಿಯಮ ಮತ್ತು ಪರೀಕ್ಷೆಯಾಗಿ ಮಾಡಲು ತಂಡಕ್ಕೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.",
    hi: "इसे टेस्ट के साथ नियम बनाने के लिए टीम को भेजा जाता है।",
  },
  outside: { en: "No document check can see this", kn: "ಯಾವುದೇ ದಾಖಲೆ ಪರಿಶೀಲನೆ ಇದನ್ನು ನೋಡಲಾರದು", hi: "कोई दस्तावेज़ जाँच इसे नहीं देख सकती" },
  outsideNote: {
    en: "Bid from your own device and account; never let one consultant upload rival bids on the same bid.",
    kn: "ನಿಮ್ಮದೇ ಸಾಧನ ಮತ್ತು ಖಾತೆಯಿಂದ ಬಿಡ್ ಮಾಡಿ; ಒಂದೇ ಬಿಡ್‌ಗೆ ಪ್ರತಿಸ್ಪರ್ಧಿಗಳ ಬಿಡ್‌ಗಳನ್ನು ಒಬ್ಬನೇ ಸಲಹೆಗಾರ ಅಪ್‌ಲೋಡ್ ಮಾಡಬಾರದು.",
    hi: "अपने ही डिवाइस और खाते से बिड करें; एक ही बिड पर एक सलाहकार से प्रतिद्वंद्वियों की बिड अपलोड न कराएँ।",
  },
  worth_raising: { en: "Worth raising", kn: "ಸಲ್ಲಿಸುವುದು ಸೂಕ್ತ", hi: "उठाना ठीक है" },
  your_call: { en: "Your call", kn: "ನಿಮ್ಮ ನಿರ್ಧಾರ", hi: "आपका फ़ैसला" },
  unlikely: { en: "Unlikely to help", kn: "ಸಹಾಯವಾಗುವ ಸಾಧ್ಯತೆ ಕಡಿಮೆ", hi: "मदद की संभावना कम" },
  window: { en: "One representation, 48 hours after technical evaluation", kn: "ತಾಂತ್ರಿಕ ಮೌಲ್ಯಮಾಪನದ ನಂತರ 48 ಗಂಟೆಗಳಲ್ಲಿ ಒಂದೇ ಪ್ರಾತಿನಿಧ್ಯ", hi: "तकनीकी मूल्यांकन के बाद 48 घंटे में एक ही प्रतिवेदन" },
  hoursLeft: { en: "{h} hours left, until {t}", kn: "{t} ವರೆಗೆ, ಇನ್ನೂ {h} ಗಂಟೆ", hi: "{t} तक, {h} घंटे बाकी" },
  closed: { en: "The 48 hours have passed.", kn: "48 ಗಂಟೆಗಳು ಮುಗಿದಿವೆ.", hi: "48 घंटे बीत चुके हैं।" },
  noTime: { en: "Enter when the result was published to see the hours left.", kn: "ಉಳಿದ ಸಮಯ ನೋಡಲು ಪ್ರಕಟವಾದ ಸಮಯ ನಮೂದಿಸಿ.", hi: "बचा समय देखने के लिए प्रकाशन का समय डालें।" },
  draft: { en: "Draft for you to paste on GeM (we never send it)", kn: "GeM ನಲ್ಲಿ ನೀವೇ ಅಂಟಿಸಲು ಕರಡು (ನಾವು ಕಳುಹಿಸುವುದಿಲ್ಲ)", hi: "GeM पर आप स्वयं चिपकाएँ, यह मसौदा (हम कभी नहीं भेजते)" },
  showDraft: { en: "Show the draft anyway", kn: "ಆದರೂ ಕರಡು ತೋರಿಸಿ", hi: "फिर भी मसौदा दिखाएँ" },
  draftTip: {
    en: "It points only to documents already in your bid: buyers have refused new ones sent with a representation, and the Delhi High Court upheld it (Attal Plastics, 6 May 2025). The buyer decides.",
    kn: "ಇದು ನಿಮ್ಮ ಬಿಡ್‌ನಲ್ಲಿದ್ದ ದಾಖಲೆಗಳನ್ನೇ ಉಲ್ಲೇಖಿಸುತ್ತದೆ: ಪ್ರಾತಿನಿಧ್ಯದೊಂದಿಗೆ ಕಳುಹಿಸಿದ ಹೊಸ ದಾಖಲೆಗಳನ್ನು ಖರೀದಿದಾರರು ತಿರಸ್ಕರಿಸಿದ್ದಾರೆ, ದೆಹಲಿ ಹೈಕೋರ್ಟ್ ಅದನ್ನು ಎತ್ತಿಹಿಡಿದಿದೆ (ಅಟಾಲ್ ಪ್ಲಾಸ್ಟಿಕ್ಸ್, 6 ಮೇ 2025). ಖರೀದಿದಾರರೇ ನಿರ್ಧರಿಸುತ್ತಾರೆ.",
    hi: "यह केवल बिड में पहले से मौजूद दस्तावेज़ों का ज़िक्र करता है: प्रतिवेदन के साथ भेजे गए नए दस्तावेज़ खरीदार ने ठुकराए हैं, और दिल्ली हाईकोर्ट ने इसे सही ठहराया (अटल प्लास्टिक्स, 6 मई 2025)। फ़ैसला खरीदार का है।",
  },
  shown: {
    en: "This bid shows bidders' documents to all bidders: anything you attach to a representation can be seen by your rivals.",
    kn: "ಈ ಬಿಡ್ ಬಿಡ್‌ದಾರರ ದಾಖಲೆಗಳನ್ನು ಎಲ್ಲರಿಗೂ ತೋರಿಸುತ್ತದೆ: ಪ್ರಾತಿನಿಧ್ಯದೊಂದಿಗೆ ಲಗತ್ತಿಸುವುದನ್ನು ಪ್ರತಿಸ್ಪರ್ಧಿಗಳು ನೋಡಬಹುದು.",
    hi: "यह बिड सभी बोलीदाताओं को दस्तावेज़ दिखाती है: प्रतिवेदन के साथ लगाया गया हर दस्तावेज़ प्रतिद्वंद्वी देख सकते हैं।",
  },
  copy: { en: "Copy", kn: "ನಕಲಿಸಿ", hi: "कॉपी करें" },
  copied: { en: "Copied", kn: "ನಕಲಿಸಲಾಗಿದೆ", hi: "कॉपी हो गया" },
  record: { en: "This buyer's record", kn: "ಈ ಖರೀದಿದಾರರ ದಾಖಲೆ", hi: "इस खरीदार का रिकॉर्ड" },
  recordShown: {
    en: "Of {n} results sellers reported for this buyer, {d} were disqualified:",
    kn: "ಈ ಖರೀದಿದಾರರಿಗೆ ವರದಿಯಾದ {n} ಫಲಿತಾಂಶಗಳಲ್ಲಿ {d} ಅನರ್ಹ:",
    hi: "इस खरीदार के {n} रिपोर्ट किए नतीजों में से {d} अयोग्य:",
  },
  recordWait: {
    en: "Shown once {min} results are reported for this buyer ({n} so far). Counts only: no seller's name or bid is ever shown.",
    kn: "ಈ ಖರೀದಿದಾರರಿಗೆ {min} ಫಲಿತಾಂಶಗಳು ವರದಿಯಾದ ನಂತರ ತೋರಿಸಲಾಗುತ್ತದೆ (ಇದುವರೆಗೆ {n}). ಸಂಖ್ಯೆಗಳು ಮಾತ್ರ.",
    hi: "इस खरीदार के {min} नतीजे रिपोर्ट होने पर दिखेगा (अब तक {n})। केवल संख्याएँ।",
  },
  court: { en: "Lost in court on the same kind of reason", kn: "ಇದೇ ರೀತಿಯ ಕಾರಣಕ್ಕೆ ನ್ಯಾಯಾಲಯದಲ್ಲಿ ಸೋತ ಪ್ರಕರಣ", hi: "इसी तरह के कारण पर अदालत में हारा मामला" },
  totals: {
    en: "Results reported: {n}. We warned: {w}. We missed: {m}. New reasons: {x}. Refunds due: {r} (demo).",
    kn: "ವರದಿ: {n}. ಮುನ್ನೆಚ್ಚರಿಕೆ: {w}. ತಪ್ಪಿದ್ದು: {m}. ಹೊಸ ಕಾರಣ: {x}. ಮರುಪಾವತಿ: {r} (ಡೆಮೊ).",
    hi: "नतीजे: {n}. पहले बताया: {w}. चूके: {m}. नए कारण: {x}. रिफ़ंड: {r} (डेमो)।",
  },
  local: {
    en: "Kept on this device in this prototype. Your firm's name never goes to a buyer or another seller.",
    kn: "ಈ ಮಾದರಿಯಲ್ಲಿ ಈ ಸಾಧನದಲ್ಲೇ ಉಳಿಯುತ್ತದೆ. ನಿಮ್ಮ ಸಂಸ್ಥೆಯ ಹೆಸರು ಯಾವುದೇ ಖರೀದಿದಾರ ಅಥವಾ ಮಾರಾಟಗಾರರಿಗೆ ಹೋಗುವುದಿಲ್ಲ.",
    hi: "इस प्रोटोटाइप में यह इसी डिवाइस पर रहता है। आपकी फ़र्म का नाम किसी खरीदार या विक्रेता तक नहीं जाता।",
  },
};

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

function load(): LedgerEntry[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const v = raw ? JSON.parse(raw) : [];
    // Entries saved before the refund rules have no `refund`; drop them rather than show stale credits.
    return Array.isArray(v) ? v.filter((e) => e && "refund" in e) : [];
  } catch {
    return [];
  }
}

const ADVICE_STYLE = {
  worth_raising: "border-[#1B4332] bg-[#1B4332] text-[#FAF7F0]",
  your_call: "border-[#B45309] bg-[#FEF3C7] text-[#7C2D12]",
  unlikely: "border-[#D7CEBC] bg-[#EFE8DC] text-[#2C2E2B]",
} as const;

export default function BidResultCard({
  tender,
  report,
  company,
  lang,
}: {
  tender: TenderSpec;
  report: AuditReport;
  company?: CompanyProfile;
  lang: Language;
}) {
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [result, setResult] = useState<"qualified" | "disqualified">("disqualified");
  const [reason, setReason] = useState("");
  const [when, setWhen] = useState("");
  const [screenshot, setScreenshot] = useState(false);
  const [copied, setCopied] = useState(false);
  const [draftAnyway, setDraftAnyway] = useState(false);
  const [now, setNow] = useState(() => new Date().toISOString());

  useEffect(() => setEntries(load()), []);
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date().toISOString()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const mine = useMemo(() => entries.filter((e) => e.bidNumber === tender.gem_bid_number), [entries, tender.gem_bid_number]);
  const latest = mine[mine.length - 1];
  const record = useMemo(() => buyerRecord(entries, tender.buyer_name), [entries, tender.buyer_name]);
  const totals = ledgerTotals(entries);

  const save = () => {
    if (result === "disqualified" && !reason.trim()) return;
    const entry = recordResult(
      {
        bidNumber: tender.gem_bid_number,
        buyer: tender.buyer_name,
        result,
        reason: result === "disqualified" ? reason.trim() : undefined,
        resultAt: when ? new Date(when).toISOString() : undefined,
        reportedAt: new Date().toISOString(),
        screenshot: result === "disqualified" ? screenshot : undefined,
      },
      report.checks
    );
    const next = [...entries, entry];
    setEntries(next);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* storage full or blocked: the result still shows for this session */
    }
    setCopied(false);
    setDraftAnyway(false);
  };

  const advice = latest ? raiseAdvice(latest) : null;
  const draft =
    latest && latest.result === "disqualified" && latest.reason
      ? disqualificationDraft({
          bidNumber: tender.gem_bid_number,
          reason: latest.reason,
          sellerName: company?.legal_name,
          signatory: company?.signatory_name,
          designation: company?.signatory_designation,
          // When our check found it met from the seller's documents, name what it read.
          evidence:
            latest.verdict === "missed"
              ? latest.matched
                  .filter((m) => m.status === "PASS" && !m.seller_confirmed)
                  .map((m) => ({ title: m.title, page: null }))
              : undefined,
        })
      : "";
  const showDraft = advice ? advice.advice !== "unlikely" || draftAnyway : false;
  const left = latest ? hoursLeft(latest.representationDue, now) : null;
  const lostCases = latest ? COURT_CASES.filter((c) => latest.cases.includes(c.id) && c.lostInCourt).slice(0, 1) : [];

  return (
    <section aria-labelledby="bid-result-head" className="editorial-card mt-5 rounded-3xl p-5 sm:p-6 space-y-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 flex-none items-center justify-center rounded-2xl bg-[#EFE8DC] text-[#1B4332]">
          <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h2 id="bid-result-head" className="font-display text-xl font-semibold text-[#111312]">{T.head[lang]}</h2>
          <p className="text-xs leading-relaxed text-[#5A574F]">{T.sub[lang]}</p>
        </div>
      </div>

      <div className="rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] px-4 py-3 text-xs leading-relaxed">
        <div className="font-semibold text-[#111312]">
          {T.record[lang]}: {tender.buyer_name}
        </div>
        {record.shown ? (
          <>
            <p className="mt-1 text-[#2C2E2B]">{fill(T.recordShown[lang], { n: record.reports, d: record.disqualified ?? 0 })}</p>
            <ul className="mt-0.5 text-[#2C2E2B]">
              {record.kinds.slice(0, 4).map((k) => (
                <li key={k.kind}>
                  {k.label}: {k.count}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="mt-1 text-[#5A574F]">{fill(T.recordWait[lang], { min: BUYER_RECORD_MIN_REPORTS, n: record.reports })}</p>
        )}
      </div>

      <div className="space-y-3">
        <div role="radiogroup" aria-label={T.head[lang]} className="flex flex-wrap gap-2">
          {(["qualified", "disqualified"] as const).map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={result === r}
              onClick={() => setResult(r)}
              className={`min-h-[40px] rounded-full border px-4 text-xs font-semibold transition ${
                result === r
                  ? r === "qualified"
                    ? "border-[#1B4332] bg-[#1B4332] text-[#FAF7F0]"
                    : "border-[#B93829] bg-[#B93829] text-white"
                  : "border-[#D7CEBC] bg-white text-[#2C2E2B] hover:bg-[#FAF7F0]"
              }`}
            >
              {r === "qualified" ? T.qualified[lang] : T.disqualified[lang]}
            </button>
          ))}
        </div>
        {result === "disqualified" && (
          <>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-[#5A574F]">{T.reason[lang]}</span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
                placeholder={T.reasonPh[lang]}
                className="w-full rounded-xl border border-[#D7CEBC] bg-white px-3 py-2 text-sm text-[#111312] focus:border-[#1B4332] focus:outline-none focus:ring-2 focus:ring-[#1B4332]/20"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-[#2C2E2B]">
              <input type="checkbox" checked={screenshot} onChange={(e) => setScreenshot(e.target.checked)} className="h-4 w-4 accent-[#1B4332]" />
              {T.shot[lang]}
            </label>
          </>
        )}
        <label className="block space-y-1">
          <span className="text-[11px] font-semibold text-[#5A574F]">{T.when[lang]}</span>
          <input
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            className="rounded-xl border border-[#D7CEBC] bg-white px-3 py-2 text-sm text-[#111312] focus:border-[#1B4332] focus:outline-none focus:ring-2 focus:ring-[#1B4332]/20"
          />
        </label>
        <button
          type="button"
          onClick={save}
          disabled={result === "disqualified" && !reason.trim()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#1B4332] px-6 py-2.5 text-xs font-semibold text-[#FAF7F0] transition hover:bg-[#2D6A4F] disabled:opacity-40"
        >
          {T.save[lang]}
        </button>
      </div>

      {latest && (
        <div className="space-y-3" aria-live="polite">
          {latest.verdict === "qualified" && <p className="text-sm font-semibold text-[#1B4332]">{T.good[lang]}</p>}
          {latest.verdict === "warned" && (
            <div className="rounded-2xl border border-[#E8D5B0] bg-[#FEF9EF] px-4 py-3 text-xs">
              <div className="font-semibold text-[#111312]">{T.warned[lang]}</div>
              <ul className="mt-1 text-[#2C2E2B]">
                {latest.matched.filter((m) => m.status !== "PASS").map((m) => (
                  <li key={m.rule_id}>{m.title}</li>
                ))}
              </ul>
            </div>
          )}
          {latest.verdict === "missed" && (
            <div className="rounded-2xl border border-[#F2CACA] bg-[#FDF2F2] px-4 py-3 text-xs">
              <div className="font-semibold text-[#9B2C2C]">{T.missed[lang]}</div>
              <ul className="mt-1 text-[#2C2E2B]">
                {latest.matched.filter((m) => !m.seller_confirmed).map((m) => (
                  <li key={m.rule_id}>{m.title}</li>
                ))}
              </ul>
              <p className="mt-1 text-[#5A574F]">{latest.refund === "due" ? T.refundDue[lang] : T.refundShot[lang]}</p>
            </div>
          )}
          {latest.verdict === "you_confirmed" && (
            <div className="rounded-2xl border border-[#D7CEBC] bg-[#FAF7F0] px-4 py-3 text-xs">
              <div className="font-semibold text-[#111312]">{T.youConfirmed[lang]}</div>
              <p className="mt-1 text-[#5A574F]">{T.youConfirmedNote[lang]}</p>
            </div>
          )}
          {latest.verdict === "new" && (
            <div className="rounded-2xl border border-[#D7CEBC] bg-[#FAF7F0] px-4 py-3 text-xs">
              <div className="font-semibold text-[#111312]">{T.new[lang]}</div>
              <p className="mt-1 text-[#5A574F]">{T.newNote[lang]}</p>
            </div>
          )}
          {latest.verdict === "outside" && (
            <div className="rounded-2xl border border-[#D7CEBC] bg-[#FAF7F0] px-4 py-3 text-xs">
              <div className="font-semibold text-[#111312]">{T.outside[lang]}</div>
              <p className="mt-1 text-[#5A574F]">{T.outsideNote[lang]}</p>
            </div>
          )}

          {latest.result === "disqualified" && advice && (
            <div className="space-y-2 rounded-2xl border border-[#E2DACB] bg-white px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[#111312]">{T.window[lang]}</span>
                <span className={`text-xs font-semibold tabular-nums-ui ${left !== null && left < 12 ? "text-[#B93829]" : "text-[#1B4332]"}`}>
                  {latest.representationDue
                    ? left === 0
                      ? T.closed[lang]
                      : fill(T.hoursLeft[lang], {
                          h: left ?? "",
                          t: `${formatDisplayDate(latest.representationDue.slice(0, 10))} ${new Date(latest.representationDue).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`,
                        })
                    : ""}
                </span>
              </div>
              {!latest.representationDue && <p className="text-[11px] text-[#5A574F]">{T.noTime[lang]}</p>}
              <div className="flex items-start gap-2">
                <span className={`flex-none rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${ADVICE_STYLE[advice.advice]}`}>
                  {T[advice.advice][lang]}
                </span>
                <p className="text-xs leading-relaxed text-[#2C2E2B]">{advice.why}</p>
              </div>
              {tender.docs_shown_to_bidders && <p className="text-[11px] leading-relaxed text-[#9B2C2C]">{T.shown[lang]}</p>}
              {showDraft ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#5A574F]">{T.draft[lang]}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(draft).then(() => setCopied(true), () => setCopied(false));
                      }}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-[#D7CEBC] px-3 text-[11px] font-semibold text-[#1B4332] hover:bg-[#FAF7F0]"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                      {copied ? T.copied[lang] : T.copy[lang]}
                    </button>
                  </div>
                  <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-xl bg-[#F7F3EA] px-3 py-2 text-[11px] leading-relaxed text-[#1F2421]">{draft}</pre>
                  <p className="text-[11px] leading-relaxed text-[#5A574F]">{T.draftTip[lang]}</p>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setDraftAnyway(true)}
                  className="text-[11px] font-semibold text-[#1B4332] underline underline-offset-2"
                >
                  {T.showDraft[lang]}
                </button>
              )}
            </div>
          )}

          {lostCases.map((c) => (
            <p key={c.id} className="flex gap-2 text-[11px] leading-relaxed text-[#5A574F]">
              <Scale className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" />
              <span>
                {T.court[lang]}:{" "}
                <a href={c.url} target="_blank" rel="noreferrer" className="font-semibold text-[#1B4332] underline">
                  {c.name}
                </a>
                , {c.court}, {formatDisplayDate(c.date)}. {c.lost}
              </span>
            </p>
          ))}
        </div>
      )}

      {totals.reported > 0 && (
        <p className="border-t border-[#EFE8DC] pt-3 text-[11px] text-[#5A574F] tabular-nums-ui">
          {fill(T.totals[lang], { n: totals.reported, w: totals.warned, m: totals.missed, x: totals.new, r: totals.refunds })}
          <br />
          {T.local[lang]}
        </p>
      )}
    </section>
  );
}

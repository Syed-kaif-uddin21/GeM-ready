/*
 * Contextual compliance notifications tailored to Indian MSME GeM bidders:
 * - Bid submission deadlines & final packet prompts
 * - Buyer ATC representation deadlines (time-critical GeM portal window)
 * - Active bid blockers with one-click rule navigation
 * - Master Vault certificate expiry, cutoff risks, and CRAC confirmations
 * - Signatory / KYC profile completeness for Annexure auto-drafts
 */
import type {
  AuditReport,
  CompanyProfile,
  DocType,
  Language,
  TenderSpec,
  VaultDocument,
} from "./types";
import { REFERENCE_TODAY } from "./mockData.ts";
import { diffDaysISO, formatDisplayDate } from "./rulesEngine.ts";
import { evaluateVaultDoc } from "./vaultStatus.ts";
import { representationDeadline } from "./atcReview.ts";
import {
  translateAuditText,
  translateRuleTitle,
  translateVaultDocTitle,
  translateVaultLabel,
} from "./i18n.ts";

export type NotificationSeverity = "critical" | "warning" | "info";

export type NotificationAction =
  | { type: "audit_rule"; ruleId: string; page?: number }
  | { type: "vault_doc"; docType: DocType }
  | { type: "tab"; tab: "intake" | "audit" | "vault" | "packet" }
  | { type: "settings"; section: "company" | "billing" | "data" };

export interface ComplianceNotification {
  id: string;
  severity: NotificationSeverity;
  category: "deadline" | "atc" | "blocker" | "vault" | "profile" | "packet";
  title: string;
  detail: string;
  tag: string;
  action: NotificationAction;
}

export function buildComplianceNotifications(params: {
  company: CompanyProfile;
  vaultDocs: VaultDocument[];
  activeTender: TenderSpec | null;
  auditReport: AuditReport | null;
  packetGenerated?: boolean;
  lang: Language;
}): ComplianceNotification[] {
  const {
    company,
    vaultDocs,
    activeTender,
    auditReport,
    packetGenerated = false,
    lang,
  } = params;

  const kn = lang === "kn";
  const hi = lang === "hi";
  const items: ComplianceNotification[] = [];

  // 1. Bid submission deadline urgency
  if (activeTender && auditReport) {
    const daysLeft = diffDaysISO(REFERENCE_TODAY, activeTender.bid_end_date);
    const dateLabel = formatDisplayDate(activeTender.bid_end_date);

    if (Number.isFinite(daysLeft) && daysLeft >= 0 && daysLeft <= 14) {
      const hasBlockers = auditReport.fail_count > 0;
      const urgent = daysLeft <= 5;
      const dayTxt =
        daysLeft === 0
          ? kn
            ? "ಇಂದೇ ಕೊನೆಯ ದಿನ"
            : hi
            ? "आज अंतिम दिन"
            : "closes today"
          : kn
          ? `${daysLeft} ದಿನದಲ್ಲಿ ಮುಕ್ತಾಯ`
          : hi
          ? `${daysLeft} दिन में बंद`
          : `closes in ${daysLeft}d`;

      items.push({
        id: `bid-deadline-${activeTender.id}`,
        severity: urgent && hasBlockers ? "critical" : "warning",
        category: "deadline",
        tag: kn ? "ಗಡುವು" : hi ? "समय-सीमा" : "Deadline",
        title: `${activeTender.gem_bid_number} · ${dayTxt} (${dateLabel})`,
        detail: hasBlockers
          ? kn
            ? `${auditReport.fail_count} ತಡೆ(ಗಳು) ಬಾಕಿ ಇವೆ — ಸಲ್ಲಿಕೆಗೆ ಮುನ್ನ ಸರಿಪಡಿಸಿ.`
            : hi
            ? `${auditReport.fail_count} अवरोधक शेष हैं — जमा करने से पहले हल करें।`
            : `${auditReport.fail_count} blocker${
                auditReport.fail_count === 1 ? "" : "s"
              } unresolved before bid submission deadline.`
          : kn
          ? "ಪರಿಶೀಲನೆಗಳು ಸಿದ್ಧವಾಗಿವೆ — ಪ್ಯಾಕೆಟ್ ರಚಿಸಿ DSC ಸಹಿ ಹಾಕಿ."
          : hi
          ? "जाँच तैयार है — पैकेट बनाएँ और DSC से हस्ताक्षर करें।"
          : "Compliance audit clear — generate your packet and complete DSC signing before cutoff.",
        action: hasBlockers
          ? { type: "tab", tab: "audit" }
          : { type: "tab", tab: "packet" },
      });
    }

    // 2. GeM Buyer Representation window for flagged ATC / banned clauses
    const atc = activeTender.atc_review;
    const atcIssueCount =
      (atc?.flags.length ?? 0) + (atc?.conflicts?.length ?? 0);
    if (atc && atcIssueCount > 0 && atc.representation) {
      // The bid's printed days, or GeM's 1/2/4 days by the bid's length.
      const deadline = representationDeadline(
        activeTender.bid_date,
        atc.representation.days,
        activeTender.bid_end_date
      );
      if (deadline) {
        const repDays = diffDaysISO(REFERENCE_TODAY, deadline);
        if (Number.isFinite(repDays) && repDays >= 0 && repDays <= 7) {
          const repRuleId =
            atc.flags.length > 0
              ? "RULE_ATC_BANNED_CLAUSES"
              : "RULE_ATC_FIELD_CONFLICTS";
          items.push({
            id: `atc-rep-${activeTender.id}`,
            severity: repDays <= 2 ? "critical" : "warning",
            category: "atc",
            tag: "ATC",
            title: kn
              ? `ಪ್ರಾತಿನಿಧ್ಯ ಅವಧಿ ${repDays === 0 ? "ಇಂದೇ ಮುಕ್ತಾಯ" : `${repDays} ದಿನದಲ್ಲಿ ಮುಕ್ತಾಯ`}`
              : hi
              ? `प्रतिवेदन विंडो ${repDays === 0 ? "आज समाप्त" : `${repDays} दिन में बंद`}`
              : `Representation window ${
                  repDays === 0 ? "ends today" : `closes in ${repDays}d`
                } (${formatDisplayDate(deadline)})`,
            detail: kn
              ? `GeM ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ${atcIssueCount} ಖರೀದಿದಾರರ ATC ಷರತ್ತುಗಳಿಗೆ ಆಕ್ಷೇಪಣೆ ಸಲ್ಲಿಸಿ.`
              : hi
              ? `GeM पोर्टल पर ${atcIssueCount} खरीदार ATC शर्तों के विरुद्ध आपत्ति (Representation) दर्ज करें।`
              : `${atcIssueCount} flagged ATC clause${
                  atcIssueCount === 1 ? "" : "s"
                } — copy draft and raise representation on GeM before cutoff.`,
            action: { type: "audit_rule", ruleId: repRuleId },
          });
        }
      }
    }

    // 3. Active Bid Blockers (top 3 most urgent blockers)
    const blockers = auditReport.checks.filter((c) => c.status === "FAIL_FATAL");
    for (const chk of blockers.slice(0, 3)) {
      const titleTr = translateRuleTitle(chk.title, lang);
      const takeawayTr = chk.takeaway
        ? translateAuditText(chk.takeaway, lang)
        : chk.clause_ref;
      items.push({
        id: `blocker-${activeTender.id}-${chk.rule_id}`,
        severity: "critical",
        category: "blocker",
        tag: kn ? "ತಡೆ" : hi ? "अवरोधक" : "Blocker",
        title: `${titleTr} · p.${chk.source_page}`,
        detail: `${takeawayTr} (${activeTender.gem_bid_number})`,
        action: {
          type: "audit_rule",
          ruleId: chk.rule_id,
          page: chk.source_page,
        },
      });
    }

    // 4. GO verdict ready for Packet assembly
    if (auditReport.overall_verdict === "GO" && !packetGenerated) {
      items.push({
        id: `packet-ready-${activeTender.id}`,
        severity: "info",
        category: "packet",
        tag: kn ? "ಪ್ಯಾಕೆಟ್" : hi ? "पैकेट" : "Packet",
        title: kn
          ? `${activeTender.gem_bid_number} GO — ಬಿಡ್ ಪ್ಯಾಕೆಟ್ ರಚಿಸಿ`
          : hi
          ? `${activeTender.gem_bid_number} GO — बिड पैकेट तैयार करें`
          : `${activeTender.gem_bid_number} is GO — assemble Bid Packet`,
        detail: kn
          ? "ಎಲ್ಲಾ ಷರತ್ತುಗಳು ಪೂರ್ಣಗೊಂಡಿವೆ. ಕ್ರಮಬದ್ಧ PDF ಪ್ಯಾಕೆಟ್ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ."
          : hi
          ? "सभी जाँचें पूर्ण। क्रमबद्ध PDF पैकेट डाउनलोड कर हस्ताक्षर करें।"
          : "All mandatory checks cleared. Generate the ordered PDF packet for signing.",
        action: { type: "tab", tab: "packet" },
      });
    }
  } else {
    // No bid uploaded yet
    items.push({
      id: "no-active-bid",
      severity: "info",
      category: "deadline",
      tag: kn ? "ಹೊಸ ಬಿಡ್" : hi ? "नई बिड" : "New Bid",
      title: kn
        ? "ಮೊದಲ GeM ಬಿಡ್ PDF ಅಪ್‌ಲೋಡ್ ಮಾಡಿ"
        : hi
        ? "अपना पहला GeM बिड PDF अपलोड करें"
        : "Upload a GeM Tender PDF to start auditing",
      detail: kn
        ? "ನಿಮ್ಮ ವಾಲ್ಟ್ ಪ್ರಮಾಣಪತ್ರಗಳ ವಿರುದ್ಧ ಅರ್ಹತೆ ಮತ್ತು ATC ಅಪಾಯಗಳನ್ನು ತಕ್ಷಣ ಪರಿಶೀಲಿಸಿ."
        : hi
        ? "अपने वॉल्ट दस्तावेज़ों के साथ पात्रता और ATC जोखिम की तुरंत जाँच करें।"
        : "Check turnover, Udyam NIC codes, ISO validity, and banned buyer ATC clauses in seconds.",
      action: { type: "tab", tab: "intake" },
    });
  }

  // 5. Vault Document Expiry, Cutoff Risk & CRAC / Verification Alerts
  if (vaultDocs.length === 0) {
    items.push({
      id: "vault-empty",
      severity: "warning",
      category: "vault",
      tag: kn ? "ವಾಲ್ಟ್" : hi ? "वॉल्ट" : "Vault",
      title: kn
        ? "ಮಾಸ್ಟರ್ ವಾಲ್ಟ್ ಖಾಲಿ ಇದೆ"
        : hi
        ? "मास्टर वॉल्ट खाली है"
        : "Master Vault has no certificates yet",
      detail: kn
        ? "Udyam, PAN, GST ಮತ್ತು CA ವಹಿವಾಟು ಪ್ರಮಾಣಪತ್ರಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ."
        : hi
        ? "त्वरित बिड ऑडिट के लिए Udyam, PAN, GST और CA टर्नओवर प्रमाणपत्र अपलोड करें।"
        : "Upload Udyam, PAN, GST, ISO, and CA turnover certificates for automated checks.",
      action: { type: "tab", tab: "vault" },
    });
  } else {
    for (const doc of vaultDocs) {
      const ev = evaluateVaultDoc(
        doc,
        auditReport?.required_cert_valid_until,
        activeTender?.gem_bid_number
      );
      if (ev.needsAttention) {
        items.push({
          id: `vault-${doc.id}`,
          severity: ev.status === "blocker" ? "critical" : "warning",
          category: "vault",
          tag: kn ? "ವಾಲ್ಟ್" : hi ? "वॉल्ट" : "Vault",
          title: `${translateVaultDocTitle(doc.title, lang)} · ${translateVaultLabel(
            ev.label,
            lang
          )}`,
          detail: ev.riskMessage ?? "Action required in Master Vault.",
          action: { type: "vault_doc", docType: doc.doc_type },
        });
      }
    }

    // Check missing core MSME certificates
    const present = new Set(vaultDocs.map((d) => d.doc_type));
    const missingCore = (["udyam", "pan", "gst"] as DocType[]).filter(
      (t) => !present.has(t)
    );
    if (missingCore.length > 0) {
      items.push({
        id: "vault-missing-core",
        severity: "warning",
        category: "vault",
        tag: kn ? "ಕೆವೈಸಿ" : hi ? "KYC" : "KYC",
        title: kn
          ? `ವಾಲ್ಟ್‌ನಲ್ಲಿ ಪ್ರಮುಖ ದಾಖಲೆ ಬಾಕಿ (${missingCore.map((m) => m.toUpperCase()).join(", ")})`
          : hi
          ? `वॉल्ट में मुख्य दस्तावेज़ शेष (${missingCore.map((m) => m.toUpperCase()).join(", ")})`
          : `Missing core KYC files (${missingCore.map((m) => m.toUpperCase()).join(", ")})`,
        detail: kn
          ? "ಹೆಚ್ಚಿನ GeM ಬಿಡ್‌ಗಳಿಗೆ Udyam, PAN ಮತ್ತು GST ಪ್ರಮಾಣಪತ್ರ ಕಡ್ಡಾಯವಾಗಿದೆ."
          : hi
          ? "अधिकांश GeM बिड के लिए Udyam, PAN और GST प्रमाणपत्र अनिवार्य हैं।"
          : "GeM bids require verified Udyam, PAN, and GST documents in your Vault.",
        action: { type: "vault_doc", docType: missingCore[0] },
      });
    }
  }

  // 6. Authorised Signatory / Company Details Completeness (for Declarations & Covering Index)
  const missingFields: string[] = [];
  if (!company.signatory_name?.trim()) missingFields.push("Signatory Name");
  if (!company.registered_address?.trim()) missingFields.push("Address");
  if (!company.phone?.trim()) missingFields.push("Phone");
  if (company.seller_type === "manufacturer" && !company.udyam_number?.trim()) {
    missingFields.push("Udyam No.");
  }
  if (missingFields.length > 0) {
    items.push({
      id: "profile-incomplete",
      severity: "warning",
      category: "profile",
      tag: kn ? "ಪ್ರೊಫೈಲ್" : hi ? "प्रोफ़ाइल" : "Profile",
      title: kn
        ? "ಅಧಿಕೃತ ಸಹಿಗಾರ / ಕಂಪನಿ ವಿವರ ಪೂರ್ಣಗೊಳಿಸಿ"
        : hi
        ? "अधिकृत हस्ताक्षरकर्ता और कंपनी विवरण पूरा करें"
        : "Complete Authorised Signatory & Office details",
      detail: kn
        ? `ಬಾಕಿ: ${missingFields.join(", ")} (ಘೋಷಣೆ ಪತ್ರಗಳಿಗೆ ಅಗತ್ಯ).`
        : hi
        ? `शेष: ${missingFields.join(", ")} (घोषणा ड्राफ्ट के लिए आवश्यक)।`
        : `Missing ${missingFields.join(", ")} — needed for Bid Security & MII declarations.`,
      action: { type: "settings", section: "company" },
    });
  }

  // Sort: critical -> warning -> info
  const rank: Record<NotificationSeverity, number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };
  return items.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

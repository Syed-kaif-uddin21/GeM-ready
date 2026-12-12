"use client";

import React, { useEffect, useState } from "react";
import {
  Building2,
  Check,
  CreditCard,
  Download,
  FileCheck2,
  History,
  Lock,
  ShieldCheck,
  Unlock,
  X,
} from "lucide-react";
import type {
  CompanyProfile,
  Language,
  TenderSpec,
  VaultDocument,
} from "@/lib/types";
import type { AuditRun } from "@/lib/server/repo";
import { gstinCheckDigitOk } from "@/lib/docExtractor";
import { downloadBlob } from "@/lib/storage";

export type SettingsSection = "company" | "billing" | "data";

interface WorkspaceSettingsModalProps {
  open: boolean;
  initialSection: SettingsSection;
  onClose: () => void;
  company: CompanyProfile;
  onSaveCompany: (updated: CompanyProfile) => void;
  userEmail?: string | null;
  vaultDocs: VaultDocument[];
  uploadedTenders: TenderSpec[];
  unlockedTenderIds: Record<string, boolean>;
  proUnlocked: boolean;
  auditRuns: AuditRun[];
  lang: Language;
}

export default function WorkspaceSettingsModal({
  open,
  initialSection,
  onClose,
  company,
  onSaveCompany,
  userEmail,
  vaultDocs,
  uploadedTenders,
  unlockedTenderIds,
  proUnlocked,
  auditRuns,
  lang,
}: WorkspaceSettingsModalProps) {
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [draft, setDraft] = useState<CompanyProfile>(company);
  const [nicInput, setNicInput] = useState<string>(company.nic_codes.join(", "));
  const [savedNotice, setSavedNotice] = useState(false);

  const kn = lang === "kn";
  const hi = lang === "hi";

  useEffect(() => {
    if (open) {
      setSection(initialSection);
      setDraft(company);
      setNicInput(company.nic_codes.join(", "));
      setSavedNotice(false);
    }
  }, [open, initialSection, company]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [open, onClose]);

  if (!open) return null;

  const gstValid = !draft.gstin || gstinCheckDigitOk(draft.gstin.trim().toUpperCase());
  const panValid =
    !draft.pan || /^[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]$/.test(draft.pan.trim().toUpperCase());

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedNics = nicInput
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter((s) => /^\d{4,5}$/.test(s));

    onSaveCompany({
      ...draft,
      legal_name: draft.legal_name.trim() || company.legal_name,
      pan: draft.pan.trim().toUpperCase(),
      gstin: draft.gstin.trim().toUpperCase(),
      udyam_number: draft.udyam_number.trim().toUpperCase(),
      nic_codes: parsedNics.length > 0 ? parsedNics : company.nic_codes,
      signatory_name: draft.signatory_name.trim(),
      signatory_designation: draft.signatory_designation.trim() || "Authorised Signatory",
      registered_address: draft.registered_address.trim(),
      phone: draft.phone.trim(),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleExportSnapshot = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      accountEmail: userEmail ?? null,
      company,
      vaultDocuments: vaultDocs.map((d) => ({
        title: d.title,
        docType: d.doc_type,
        issueDate: d.issue_date,
        expiryDate: d.expiry_date,
        udin: d.udin_number,
        verified: d.verified_by_user,
        summary: d.extracted_summary,
      })),
      auditedBids: uploadedTenders.map((t) => ({
        bidNumber: t.gem_bid_number,
        buyer: t.buyer_name,
        bidEndDate: t.bid_end_date,
        unlocked: proUnlocked || Boolean(unlockedTenderIds[t.id]),
      })),
      auditHistory: auditRuns,
    };
    const safeName = (company.pan || "company").toLowerCase();
    downloadBlob(
      JSON.stringify(payload, null, 2),
      `gem-ready-compliance-snapshot-${safeName}.json`,
      "application/json"
    );
  };

  const unlockedBids = uploadedTenders.filter(
    (t) => proUnlocked || unlockedTenderIds[t.id]
  );

  const navTabs: { id: SettingsSection; label: string; icon: typeof Building2 }[] = [
    {
      id: "company",
      label: kn ? "ಕಂಪನಿ ಮತ್ತು ಸಹಿ" : hi ? "कंपनी व हस्ताक्षर" : "Company & Signatory",
      icon: Building2,
    },
    {
      id: "billing",
      label: kn ? "ಯೋಜನೆ ಮತ್ತು ಇತಿಹಾಸ" : hi ? "प्लान व इतिहास" : "Plans & History",
      icon: CreditCard,
    },
    {
      id: "data",
      label: kn ? "ಡೇಟಾ ಮತ್ತು GeM ಮಾರ್ಗದರ್ಶಿ" : hi ? "डेटा व GeM गाइड" : "Export & GeM Guide",
      icon: FileCheck2,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111312]/45 backdrop-blur-[2px] p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={kn ? "ವರ್ಕ್‌ಸ್ಪೇಸ್ ಸೆಟ್ಟಿಂಗ್ಸ್" : hi ? "वर्कस्पेस सेटिंग्स" : "Workspace Settings"}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#D7CEBC] bg-[#FAF7F0] shadow-2xl"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[#E2DACB] bg-[#FDFBF7] px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold text-[#111312] truncate">
              {kn
                ? "ವರ್ಕ್‌ಸ್ಪೇಸ್ ಸೆಟ್ಟಿಂಗ್ಸ್"
                : hi
                ? "वर्कस्पेस और कंपनी सेटिंग्स"
                : "Company & Workspace Settings"}
            </h2>
            <p className="text-xs text-[#5A574F] truncate">
              {company.legal_name} {userEmail ? `· ${userEmail}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#D7CEBC] bg-[#FAF7F0] text-[#5A574F] hover:text-[#111312] transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-[#E2DACB] bg-[#F5F0E6] px-5 py-2.5">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-[#1B4332] text-[#FAF7F0] shadow-2xs"
                    : "text-[#5A574F] hover:bg-[#EAE2D3] hover:text-[#111312]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 custom-scrollbar">
          {section === "company" && (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
                    {kn
                      ? "ಕಾನೂನುಬದ್ಧ ಸಂಸ್ಥೆ ಮತ್ತು KYC"
                      : hi
                      ? "पंजीकृत कंपनी और KYC"
                      : "Registered Entity & Tax KYC"}
                  </span>
                  <span className="text-[11px] text-[#5A574F]">
                    {kn
                      ? "ಘೋಷಣೆ ಪತ್ರಗಳಲ್ಲಿ ಸ್ವಯಂ ಬಳಸಲಾಗುತ್ತದೆ"
                      : hi
                      ? "घोषणा पत्रों में स्वतः उपयोग किया जाता है"
                      : "Used across audits & Covering Index"}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="sm:col-span-2 block space-y-1">
                    <span className="font-semibold text-[#111312]">
                      {kn ? "ಕಂಪನಿಯ ಹೆಸರು" : hi ? "पंजीकृत कंपनी का नाम" : "Registered Legal Name"}
                    </span>
                    <input
                      type="text"
                      value={draft.legal_name}
                      onChange={(e) => setDraft({ ...draft, legal_name: e.target.value })}
                      className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 font-medium text-[#111312]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="flex items-center justify-between font-semibold text-[#111312]">
                      <span>PAN</span>
                      {!panValid && (
                        <span className="text-[10px] font-medium text-[#B93829]">Check format</span>
                      )}
                    </span>
                    <input
                      type="text"
                      maxLength={10}
                      value={draft.pan}
                      onChange={(e) =>
                        setDraft({ ...draft, pan: e.target.value.toUpperCase() })
                      }
                      className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 font-mono-code font-semibold text-[#111312]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="flex items-center justify-between font-semibold text-[#111312]">
                      <span>GSTIN</span>
                      {draft.gstin && (
                        <span
                          className={`text-[10px] font-semibold ${
                            gstValid ? "text-[#1B4332]" : "text-[#B93829]"
                          }`}
                        >
                          {gstValid ? "Check digit OK" : "Invalid check digit"}
                        </span>
                      )}
                    </span>
                    <input
                      type="text"
                      maxLength={15}
                      value={draft.gstin}
                      onChange={(e) =>
                        setDraft({ ...draft, gstin: e.target.value.toUpperCase() })
                      }
                      className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 font-mono-code font-semibold text-[#111312]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-semibold text-[#111312]">Udyam Registration No.</span>
                    <input
                      type="text"
                      value={draft.udyam_number}
                      onChange={(e) =>
                        setDraft({ ...draft, udyam_number: e.target.value.toUpperCase() })
                      }
                      placeholder="UDYAM-KR-03-0048192"
                      className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 font-mono-code font-semibold text-[#111312]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-semibold text-[#111312]">
                      {kn ? "NIC ಕೋಡ್‌ಗಳು" : hi ? "NIC कोड" : "NIC Codes (comma-separated)"}
                    </span>
                    <input
                      type="text"
                      value={nicInput}
                      onChange={(e) => setNicInput(e.target.value)}
                      placeholder="2812, 2591"
                      className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 font-mono-code text-[#111312]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-semibold text-[#111312]">
                      {kn ? "ಮಾರಾಟಗಾರರ ಪ್ರಕಾರ" : hi ? "विक्रेता श्रेणी" : "Seller Type"}
                    </span>
                    <select
                      value={draft.seller_type}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          seller_type: e.target.value === "reseller" ? "reseller" : "manufacturer",
                        })
                      }
                      className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 font-medium text-[#111312]"
                    >
                      <option value="manufacturer">OEM Manufacturer</option>
                      <option value="reseller">Trader / Reseller</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="font-semibold text-[#111312]">
                      {kn ? "ಕಾರ್ಯಾಚರಣೆ ವರ್ಷಗಳು" : hi ? "व्यवसाय के वर्ष" : "Years in Operation"}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={150}
                      value={draft.years_in_operation}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          years_in_operation: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 tabular-nums-ui text-[#111312]"
                    />
                  </label>
                </div>
              </div>

              <div className="rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] p-4 space-y-3.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
                  {kn
                    ? "ಅಧಿಕೃತ ಸಹಿಗಾರ ಮತ್ತು ವಿಳಾಸ (ಘೋಷಣೆಗಳಿಗಾಗಿ)"
                    : hi
                    ? "अधिकृत हस्ताक्षरकर्ता व पता (घोषणाओं के लिए)"
                    : "Authorised Signatory & Registered Office"}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="block space-y-1">
                    <span className="font-semibold text-[#111312]">
                      {kn ? "ಸಹಿಗಾರರ ಹೆಸರು" : hi ? "हस्ताक्षरकर्ता का नाम" : "Authorised Signatory Name"}
                    </span>
                    <input
                      type="text"
                      value={draft.signatory_name}
                      onChange={(e) => setDraft({ ...draft, signatory_name: e.target.value })}
                      placeholder="e.g. Raghavendra Rao K."
                      className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 text-[#111312]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-semibold text-[#111312]">
                      {kn ? "ಹುದ್ದೆ" : hi ? "पदनाम" : "Designation"}
                    </span>
                    <input
                      type="text"
                      value={draft.signatory_designation}
                      onChange={(e) =>
                        setDraft({ ...draft, signatory_designation: e.target.value })
                      }
                      placeholder="Managing Director / Proprietor"
                      className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 text-[#111312]"
                    />
                  </label>

                  <label className="sm:col-span-2 block space-y-1">
                    <span className="font-semibold text-[#111312]">
                      {kn ? "ನೋಂದಾಯಿತ ಕಚೇರಿ ವಿಳಾಸ" : hi ? "पंजीकृत कार्यालय का पता" : "Registered Office Address"}
                    </span>
                    <input
                      type="text"
                      value={draft.registered_address}
                      onChange={(e) =>
                        setDraft({ ...draft, registered_address: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 text-[#111312]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-semibold text-[#111312]">
                      {kn ? "ಸಂಪರ್ಕ ದೂರವಾಣಿ" : hi ? "संपर्क फ़ोन" : "Contact Phone"}
                    </span>
                    <input
                      type="text"
                      value={draft.phone}
                      onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                      placeholder="+91 98450 XXXXX"
                      className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 tabular-nums-ui text-[#111312]"
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {savedNotice ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332]">
                    <Check className="h-4 w-4" />
                    {kn
                      ? "ಕಂಪನಿ ಪ್ರೊಫೈಲ್ ಉಳಿಸಲಾಗಿದೆ"
                      : hi
                      ? "कंपनी प्रोफ़ाइल सहेजी गई"
                      : "Company profile saved & audits updated"}
                  </span>
                ) : (
                  <span className="text-[11px] text-[#5A574F]">
                    {kn
                      ? "ಬದಲಾವಣೆಗಳು ತಕ್ಷಣ ವಾಲ್ಟ್ ಮತ್ತು ಪ್ಯಾಕೆಟ್‌ಗೆ ಅನ್ವಯವಾಗುತ್ತವೆ."
                      : hi
                      ? "परिवर्तन तुरंत ऑडिट और पैकेट ड्राफ्ट पर लागू होते हैं।"
                      : "Changes immediately update eligibility checks & declaration drafts."}
                  </span>
                )}
                <button
                  type="submit"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#1B4332] px-5 py-2 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition"
                >
                  <Check className="h-3.5 w-3.5" />
                  {kn ? "ಬದಲಾವಣೆಗಳನ್ನು ಉಳಿಸಿ" : hi ? "परिवर्तन सहेजें" : "Save Profile"}
                </button>
              </div>
            </form>
          )}

          {section === "billing" && (
            <div className="space-y-4">
              {/* Plan Status Card */}
              <div className="rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        proUnlocked
                          ? "bg-[#EBF5EF] text-[#1B4332]"
                          : "bg-[#EFE8DC] text-[#2C2E2B]"
                      }`}
                    >
                      {proUnlocked ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                      {proUnlocked ? "GeM-Ready Pro" : "Pay-Per-Bid (₹299 / bid)"}
                    </span>
                  </div>
                  <p className="text-xs text-[#5A574F]">
                    {proUnlocked
                      ? kn
                        ? "ಎಲ್ಲಾ ಬಿಡ್‌ಗಳು ಮತ್ತು ಪ್ಯಾಕೆಟ್ ರಚನೆಗಳು ಅನಿಯಮಿತವಾಗಿ ಅನ್‌ಲಾಕ್ ಆಗಿವೆ."
                        : hi
                        ? "सभी बिड और पैकेट बिल्डर अनलिमिटेड अनलॉक हैं।"
                        : "Unlimited bid audits, source PDF jumps, and ordered packet assembly active."
                      : kn
                      ? "ಪ್ರತಿ ಬಿಡ್‌ಗೆ ₹299 ಪಾವತಿಸಿ ಶಾಶ್ವತವಾಗಿ ಅನ್‌ಲಾಕ್ ಮಾಡಿ + ಉಚಿತ ಪ್ಯಾಕೆಟ್ ಪಡೆಯಿರಿ."
                      : hi
                      ? "हर बिड को ₹299 में स्थायी रूप से अनलॉक करें और मुफ्त पैकेट बनाएँ।"
                      : "Each unlocked bid includes permanent clause inspection and free PDF packet rebuilds."}
                  </p>
                </div>
                <div className="text-right tabular-nums-ui">
                  <div className="text-lg font-bold text-[#111312]">
                    {unlockedBids.length}
                  </div>
                  <div className="text-[11px] text-[#5A574F]">
                    {kn ? "ಅನ್‌ಲಾಕ್ ಆದ ಬಿಡ್‌ಗಳು" : hi ? "अनलॉक की गई बिड" : "Unlocked Bid(s)"}
                  </div>
                </div>
              </div>

              {/* Audit History Table */}
              <div className="rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
                  <History className="h-3.5 w-3.5 text-[#1B4332]" />
                  <span>
                    {kn ? "ಇತ್ತೀಚಿನ ಆಡಿಟ್ ಇತಿಹಾಸ" : hi ? "हालिया ऑडिट इतिहास" : "Audit History"}
                  </span>
                </div>

                {auditRuns.length === 0 ? (
                  <p className="text-xs text-[#5A574F] py-2">
                    {kn
                      ? "ಇನ್ನೂ ಯಾವುದೇ ಬಿಡ್ ಆಡಿಟ್ ದಾಖಲಾಗಿಲ್ಲ. ಹೊಸ ಬಿಡ್‌ನಲ್ಲಿ PDF ಅಪ್‌ಲೋಡ್ ಮಾಡಿ."
                      : hi
                      ? "अभी तक कोई ऑडिट दर्ज नहीं है। नई बिड में PDF अपलोड करें।"
                      : "No bid audits recorded yet. Upload a tender PDF in New Bid to track history."}
                  </p>
                ) : (
                  <div className="divide-y divide-[#EFE8DC] text-xs tabular-nums-ui">
                    {auditRuns.slice(0, 8).map((r) => (
                      <div
                        key={r.runAt + r.tenderId}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                      >
                        <div>
                          <div className="font-semibold text-[#111312]">{r.gemBidNumber}</div>
                          <div className="text-[11px] text-[#5A574F]">
                            {new Date(r.runAt).toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-[#5A574F]">
                            {r.passCount} pass · {r.failCount} block · {r.verifyCount} check
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                              r.verdict === "NO_GO"
                                ? "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]"
                                : r.verdict === "CONDITIONAL"
                                ? "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]"
                                : "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]"
                            }`}
                          >
                            {r.verdict === "NO_GO" ? "NO-GO" : r.verdict === "CONDITIONAL" ? "REVIEW" : "GO"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {section === "data" && (
            <div className="space-y-4">
              {/* Compliance Data Export */}
              <div className="rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 max-w-md">
                  <div className="text-sm font-semibold text-[#111312]">
                    {kn
                      ? "ಕಂಪನಿ ಅನುಸರಣೆ ವರದಿ ರಫ್ತು (JSON)"
                      : hi
                      ? "कंपनी अनुपालन डेटा एक्सपोर्ट (JSON)"
                      : "Export Company Compliance Snapshot"}
                  </div>
                  <p className="text-xs text-[#5A574F]">
                    {kn
                      ? "ನಿಮ್ಮ KYC ವಿವರಗಳು, ವಾಲ್ಟ್ ಪ್ರಮಾಣಪತ್ರ ಸಾರಾಂಶ ಮತ್ತು ಆಡಿಟ್ ಇತಿಹಾಸವನ್ನು ಬ್ಯಾಕಪ್ ಆಗಿ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ."
                      : hi
                      ? "अपने KYC विवरण, वॉल्ट प्रमाणपत्र सारांश और ऑडिट इतिहास का बैकअप डाउनलोड करें।"
                      : "Download a clean JSON backup of your company KYC record, Vault document metadata, and bid audit logs."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportSnapshot}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-4 py-2 text-xs font-semibold text-[#111312] hover:border-[#1B4332] hover:text-[#1B4332] transition"
                >
                  <Download className="h-3.5 w-3.5" />
                  {kn ? "ಬ್ಯಾಕಪ್ ಡೌನ್‌ಲೋಡ್" : hi ? "बैकअप डाउनलोड करें" : "Download JSON"}
                </button>
              </div>

              {/* Practical GeM Seller Submission Checklist */}
              <div className="rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#1B4332]" />
                  <span>
                    {kn
                      ? "GeM ಪೋರ್ಟಲ್ ಸಲ್ಲಿಕೆ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ"
                      : hi
                      ? "GeM पोर्टल अंतिम सबमिशन गाइड"
                      : "GeM Portal Submission Checklist"}
                  </span>
                </div>
                <ul className="space-y-2 text-xs text-[#2C2E2B] leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#1B4332] shrink-0" />
                    <span>
                      <strong>Class 3 DSC &amp; emBridge:</strong> Keep your authorised signatory&apos;s Class 3 USB token plugged in and the GeM signing utility running before the final bid OTP/DSC step.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#1B4332] shrink-0" />
                    <span>
                      <strong>Signed Declarations:</strong> Print or digitally sign Annexure declarations on company letterhead with stamp &amp; signatory details before uploading your merged PDF on GeM.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#1B4332] shrink-0" />
                    <span>
                      <strong>File Size Limit:</strong> GeM typically rejects technical PDFs larger than 10 MB—keep scanned certificates crisp at 150 DPI.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#1B4332] shrink-0" />
                    <span>
                      <strong>Representation Window:</strong> Challenge restrictive buyer ATC clauses on GeM well before the representation cutoff shown in Audit.
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

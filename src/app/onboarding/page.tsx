"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Loader2,
  LogOut,
  AlertCircle,
  ArrowRight,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { gstinCheckDigitOk, gstState } from "@/lib/docExtractor";

export default function OnboardingPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [userEmail, setUserEmail] = useState("");

  const [legalName, setLegalName] = useState("");
  const [pan, setPan] = useState("");
  const [gstin, setGstin] = useState("");
  const [sellerType, setSellerType] = useState<"manufacturer" | "reseller">("manufacturer");
  const [udyamNumber, setUdyamNumber] = useState("");
  const [nicCodes, setNicCodes] = useState("");
  const [signatoryName, setSignatoryName] = useState("");
  const [signatoryDesignation, setSignatoryDesignation] = useState("Managing Director");
  const [registeredAddress, setRegisteredAddress] = useState("");
  const [phone, setPhone] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        const data = await res.json();
        if (data.memberships?.length > 0) {
          router.replace("/");
          return;
        }
        setUserEmail(data.user?.email ?? "");
        if (data.user?.fullName) setSignatoryName(data.user.fullName);
        setChecking(false);
      })
      .catch(() => setChecking(false));
  }, [router]);

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/company", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          legalName,
          pan,
          gstin,
          sellerType,
          udyamNumber,
          nicCodes,
          signatoryName,
          signatoryDesignation,
          registeredAddress,
          phone,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.detail ?? "Please check your company details.");
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setErrorMsg("Failed to create company workspace.");
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-[#FAF7F0] flex items-center justify-center text-xs text-[#5A574F] gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-[#1B4332]" />
        Checking your company workspace…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF7F0] text-[#111312]">
      <header className="border-b border-[#E2DACB] bg-[#FDFBF7]">
        <div className="mx-auto max-w-4xl px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1B4332] text-[#FAF7F0] font-display text-xs font-bold">
              GR
            </div>
            <div>
              <div className="font-display text-lg font-bold leading-tight">GeM-Ready</div>
              <div className="text-[11px] text-[#5A574F]">Signed in as {userEmail}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-1.5 text-xs font-semibold text-[#5A574F] hover:text-[#111312] transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <section className="editorial-card rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EFE8DC] text-[#1B4332] shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1B4332]">
                Step 2 · Company Workspace Setup
              </span>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#111312]">
                Register Your Legal Entity
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[#5A574F]">
                Set up your company details once to store Vault certificates, run bid audits, and
                build GeM tender packets.
              </p>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-2xl border border-[#F2CACA] bg-[#FDF2F2] px-3.5 py-2.5 text-xs text-[#B93829]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleCreateCompany} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  Company Legal Name *
                </label>
                <input
                  required
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="Sri Lakshmi Precision Engineering Pvt. Ltd."
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  Company PAN *
                </label>
                <input
                  required
                  value={pan}
                  onChange={(e) => setPan(e.target.value.toUpperCase())}
                  placeholder="AABCS4821K"
                  maxLength={10}
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-2.5 text-sm uppercase tabular-nums-ui"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  GSTIN *
                </label>
                <input
                  required
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="29AABCS4821K1Z5"
                  maxLength={15}
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-2.5 text-sm uppercase tabular-nums-ui"
                />
                {gstin.length === 15 && (
                  <p className="text-[11px] text-[#5A574F]">
                    {gstState(gstin) ?? "State unknown"} · check digit{" "}
                    {gstinCheckDigitOk(gstin) ? "valid" : "invalid"}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  Seller Classification *
                </label>
                <select
                  value={sellerType}
                  onChange={(e) => setSellerType(e.target.value as "manufacturer" | "reseller")}
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-2.5 text-sm"
                >
                  <option value="manufacturer">MSE OEM Manufacturer</option>
                  <option value="reseller">Trader / Reseller</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  Udyam Registration Number {sellerType === "manufacturer" ? "(Recommended)" : "(Optional)"}
                </label>
                <input
                  value={udyamNumber}
                  onChange={(e) => setUdyamNumber(e.target.value.toUpperCase())}
                  placeholder="UDYAM-KR-03-0048192"
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-2.5 text-sm uppercase tabular-nums-ui"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  Authorised Signatory Name *
                </label>
                <input
                  required
                  value={signatoryName}
                  onChange={(e) => setSignatoryName(e.target.value)}
                  placeholder="Raghavendra Rao K."
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  Designation
                </label>
                <input
                  value={signatoryDesignation}
                  onChange={(e) => setSignatoryDesignation(e.target.value)}
                  placeholder="Managing Director"
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  Primary NIC Codes (comma-separated)
                </label>
                <input
                  value={nicCodes}
                  onChange={(e) => setNicCodes(e.target.value)}
                  placeholder="2812, 2591"
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-2.5 text-sm tabular-nums-ui"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  Contact Phone
                </label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98450 71234"
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-2.5 text-sm tabular-nums-ui"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  Registered Address
                </label>
                <input
                  value={registeredAddress}
                  onChange={(e) => setRegisteredAddress(e.target.value)}
                  placeholder="Plot 42-B, Peenya Industrial Area Phase II, Bengaluru - 560058"
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[#1B4332] px-6 py-2.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Creating Company Workspace…
                  </>
                ) : (
                  <>
                    Create Company &amp; Enter Workspace
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
}

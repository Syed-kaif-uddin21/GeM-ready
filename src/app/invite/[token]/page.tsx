"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck, Loader2, AlertCircle, CheckCircle2, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function AcceptInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();

  const [checking, setChecking] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [joinedCompany, setJoinedCompany] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          setUserEmail(null);
          return;
        }
        const data = await res.json();
        setUserEmail(data.user?.email ?? null);
      })
      .finally(() => setChecking(false));
  }, []);

  const handleAccept = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.detail ?? "Could not accept invitation.");
        return;
      }
      setJoinedCompany(data.companyId);
      setTimeout(() => {
        router.replace("/");
        router.refresh();
      }, 800);
    } catch {
      setErrorMsg("Network error while verifying invitation.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitchAccount = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);
  };

  return (
    <div className="min-h-screen bg-[#FAF7F0] text-[#111312] flex items-center justify-center p-5">
      <div className="w-full max-w-md rounded-3xl border border-[#D7CEBC] bg-[#FDFBF7] p-7 shadow-xl space-y-5 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1B4332] text-[#FAF7F0]">
          <ShieldCheck className="h-6 w-6" />
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1B4332]">
            Company Workspace Invitation
          </span>
          <h1 className="font-display text-2xl font-semibold">Join GeM-Ready Team</h1>
        </div>

        {checking ? (
          <div className="flex items-center justify-center gap-2 py-4 text-xs text-[#5A574F]">
            <Loader2 className="h-4 w-4 animate-spin text-[#1B4332]" />
            Checking session…
          </div>
        ) : !userEmail ? (
          <div className="space-y-4">
            <p className="text-xs text-[#5A574F]">
              Sign in or create an account with the email address that received this invitation.
            </p>
            <Link
              href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}
              className="inline-flex min-h-[46px] w-full items-center justify-center rounded-full bg-[#1B4332] px-5 py-2.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition"
            >
              Sign In / Register to Accept Invite
            </Link>
          </div>
        ) : joinedCompany ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-[#B7DFC7] bg-[#EBF5EF] p-4 text-xs text-[#1B4332]">
            <CheckCircle2 className="h-5 w-5" />
            <span>Invitation accepted! Redirecting to your company workspace…</span>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-[#5A574F]">
              Signed in as <strong className="text-[#111312]">{userEmail}</strong>. Accepting
              binds your verified account to the company under the assigned subrole.
            </p>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-2xl border border-[#F2CACA] bg-[#FDF2F2] px-3.5 py-2.5 text-left text-xs text-[#B93829]">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleAccept()}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#1B4332] px-5 py-2.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Accept & Join Company"}
            </button>

            <button
              type="button"
              onClick={() => void handleSwitchAccount()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5A574F] hover:text-[#111312]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Switch account
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

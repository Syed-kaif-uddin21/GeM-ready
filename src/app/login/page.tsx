"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ShieldCheck,
  FolderLock,
  Users,
  Lock,
  Mail,
  ArrowRight,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type AuthMode = "signin" | "signup";

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNext(searchParams.get("next"));
  const urlError = searchParams.get("error");
  const urlErrorDesc = searchParams.get("error_description");

  const initialError = urlError
    ? urlError === "access_denied"
      ? "Google sign-in was cancelled before granting access."
      : urlErrorDesc || "Sign-in could not be completed. Please try again."
    : null;

  const [mode, setMode] = useState<AuthMode>("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMsg("Enter your work email and password.");
      return;
    }
    if (mode === "signup" && password.length < 10) {
      setErrorMsg("Use at least 10 characters for your company account password.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const origin = window.location.origin;

      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        router.push(nextPath);
        router.refresh();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
            data: { full_name: fullName.trim() || undefined },
          },
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        if (data.session) {
          router.push(nextPath === "/" ? "/onboarding" : nextPath);
          router.refresh();
        } else {
          setInfoMsg(
            `Verification link sent to ${trimmedEmail}. Confirm your email to register your company workspace.`
          );
        }
      }
    } catch {
      setErrorMsg("Unable to connect to authentication service.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleLoading(true);
    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
      const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      if (supabaseUrl && publishableKey) {
        const settingsRes = await fetch(`${supabaseUrl}/auth/v1/settings`, {
          headers: { apikey: publishableKey },
          cache: "no-store",
        }).catch(() => null);
        if (settingsRes?.ok) {
          const settings = (await settingsRes.json().catch(() => null)) as {
            external?: { google?: boolean };
          } | null;
          if (settings?.external && settings.external.google === false) {
            setErrorMsg(
              "Google sign-in is disabled in Supabase Auth right now. Enable Google under Supabase Dashboard → Authentication → Providers → Google with your Google OAuth Client ID and Secret."
            );
            setGoogleLoading(false);
            return;
          }
        }
      }

      const supabase = createClient();
      const origin = window.location.origin;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
          queryParams: {
            prompt: "select_account",
          },
        },
      });
      if (error) {
        setErrorMsg(error.message);
        setGoogleLoading(false);
      }
    } catch {
      setErrorMsg("Google sign-in could not start. Check provider configuration in Supabase.");
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F0] text-[#111312] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Brand Panel (Obsidian Charcoal + Forest Green Monogram) */}
      <aside className="lg:col-span-5 bg-[#202422] text-[#FAF7F0] p-7 sm:p-10 lg:p-12 flex flex-col justify-between gap-8 border-b lg:border-b-0 lg:border-r border-white/10">
        <div className="space-y-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1B4332] text-[#FAF7F0] font-display text-sm font-bold tracking-wide ring-1 ring-[#95D5B2]/30">
              GR
            </div>
            <div>
              <div className="font-display text-xl font-bold tracking-tight">GeM-Ready</div>
              <div className="text-[11px] uppercase tracking-[0.14em] text-[#B8B2A6]">
                MSME Tender Compliance OS
              </div>
            </div>
          </div>

          <div className="space-y-4 max-w-md pt-2">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold leading-tight text-[#FAF7F0]">
              GeM Bid Compliance &amp; Team Vault
            </h1>
            <p className="text-sm leading-relaxed text-[#D4CBB9]">
              Create your company compliance workspace once. Catch hidden ATC blockers,
              store GST/Udyam/ISO records privately in your company bucket, assemble ordered
              packets, and grant controlled subrole access to your finance and tender team.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            {[
              { icon: ShieldCheck, label: "Deterministic Bid Audit" },
              { icon: FolderLock, label: "Private Company Vault" },
              { icon: Users, label: "Owner & Subrole Access" },
            ].map((pill) => {
              const Icon = pill.icon;
              return (
                <div
                  key={pill.label}
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-[#EFE8DC]"
                >
                  <Icon className="h-3.5 w-3.5 text-[#95D5B2]" />
                  <span>{pill.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-xs text-[#D4CBB9] flex items-start gap-2.5">
          <Lock className="h-4 w-4 text-[#95D5B2] shrink-0 mt-0.5" />
          <span>
            Strict tenant isolation: every bid, Vault scan, and payment record is scoped to your
            company via Supabase Auth JWTs and Postgres Row Level Security.
          </span>
        </div>
      </aside>

      {/* Right Auth Card (Warm Sand Canvas + Alabaster Card) */}
      <main className="lg:col-span-7 flex items-center justify-center p-5 sm:p-8 lg:p-12">
        <div className="w-full max-w-md rounded-3xl border border-[#D7CEBC] bg-[#FDFBF7] p-6 sm:p-8 shadow-[0_18px_40px_-24px_rgba(17,19,18,0.28)] space-y-6">
          {/* Sand Neomorphic Pill Toggle: Sign In | Create Account */}
          <div
            className="grid grid-cols-2 gap-1 rounded-full sand-neo-well p-1"
            role="tablist"
            aria-label="Authentication mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signin"}
              onClick={() => {
                setMode("signin");
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`min-h-[40px] rounded-full text-xs font-semibold transition ${
                mode === "signin"
                  ? "bg-[#1B4332] text-[#FAF7F0] shadow-xs"
                  : "text-[#5A574F] hover:text-[#111312]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signup"}
              onClick={() => {
                setMode("signup");
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`min-h-[40px] rounded-full text-xs font-semibold transition ${
                mode === "signup"
                  ? "bg-[#1B4332] text-[#FAF7F0] shadow-xs"
                  : "text-[#5A574F] hover:text-[#111312]"
              }`}
            >
              Create Account
            </button>
          </div>

          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold text-[#111312]">
              {mode === "signin" ? "Sign in to your company" : "Register company owner"}
            </h2>
            <p className="text-xs text-[#5A574F]">
              {mode === "signin"
                ? "Sign in with your email or Google account to open your assigned workspace."
                : "Create your account first, then register your legal entity details on the next step."}
            </p>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-2xl border border-[#F2CACA] bg-[#FDF2F2] px-3.5 py-2.5 text-xs text-[#B93829]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="flex items-start gap-2 rounded-2xl border border-[#B7DFC7] bg-[#EBF5EF] px-3.5 py-2.5 text-xs text-[#1B4332]">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleEmailAuth} className="space-y-4">
            {mode === "signup" && (
              <div className="space-y-1">
                <label
                  htmlFor="auth-fullname"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]"
                >
                  Full Name
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Raghavendra Rao K."
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-2.5 text-sm text-[#111312] placeholder:text-[#8C877C]"
                />
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="auth-email"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]"
              >
                Work Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C877C]" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="founder@company.in"
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] py-2.5 pl-10 pr-3.5 text-sm text-[#111312] placeholder:text-[#8C877C]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="auth-password"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "signin" ? "Enter your password" : "Minimum 10 characters"}
                className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-2.5 text-sm text-[#111312] placeholder:text-[#8C877C]"
              />
            </div>

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#1B4332] px-5 py-2.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {mode === "signin" ? "Signing in…" : "Creating account…"}
                </>
              ) : (
                <>
                  {mode === "signin" ? "Sign In to Workspace" : "Create Account & Continue"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </form>

          <div className="relative flex items-center justify-center">
            <span className="h-px w-full bg-[#E2DACB]" />
            <span className="bg-[#FDFBF7] px-3 text-[11px] font-medium uppercase tracking-wider text-[#8C877C]">
              or
            </span>
          </div>

          <button
            type="button"
            disabled={loading || googleLoading}
            onClick={() => void handleGoogleAuth()}
            className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-5 py-2.5 text-xs font-semibold text-[#111312] hover:border-[#1B4332] hover:bg-[#EFE8DC]/60 transition disabled:opacity-60"
          >
            {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
            <span>
              {mode === "signup" ? "Sign up with Google" : "Continue with Google"}
            </span>
          </button>

          <div className="border-t border-[#EFE8DC] pt-4 text-center text-[11px] text-[#5A574F]">
            Invited by your company owner? Sign in with your invited email (or Google account)
            to join automatically.
          </div>
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FAF7F0]" />}>
      <LoginForm />
    </Suspense>
  );
}

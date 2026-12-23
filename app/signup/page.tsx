"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { SocialAuth } from "@/app/components/SocialAuth";
import { passwordRequirements, passwordIsValid, firstPasswordProblem } from "@/utils/passwordRules";

import { safeNext } from "@/utils/safeRedirect";

import { USERNAME_RE, suggestUsername } from "@/utils/username";
import { IntlPaymentNote } from "@/app/components/IntlPaymentNote";
import { JoinUsOnline } from "@/app/components/JoinUsOnline";
export default function SignupPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [emailTyped, setEmailTyped] = useState("");
  const defaultName = suggestUsername(emailTyped);
  // Where to land after the account exists (the shop walkthrough passes this).
  const [next] = useState(() =>
    typeof window === "undefined" ? "/profile/edit" : safeNext(new URLSearchParams(window.location.search).get("next"), "/profile/edit")
  );
  const [referralCode, setReferralCode] = useState("");
  const [website, setWebsite] = useState(""); // honeypot, hidden from people

  // When this page was opened, for the server's timing check. Crawlers were
  // creating accounts here by posting within a second or two of load. Stamped
  // in an effect because reading the clock during render is impure; an absent
  // value is treated as "no opinion" server-side, never as a rejection.
  const openedAt = useRef<number | null>(null);
  useEffect(() => {
    openedAt.current = Date.now();
  }, []);

  // Pick up a promoter's referral code from ?ref=CODE
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref) setReferralCode(ref.trim().toUpperCase());
  }, []);
  const [success, setSuccess] = useState(false);
  const [successEmail, setSuccessEmail] = useState("");
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(false);

  // The real rules, checked live. The old meter here scored a password out of
  // four on length plus a capital and a digit, which said "Strong" to
  // passwords the server then refused — it measured something nobody was
  // grading. These are the requirements Supabase actually enforces.
  const requirements = passwordRequirements(password);
  const metCount = requirements.filter((r) => r.met).length;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email") || "").trim();
    const username = String(fd.get("username") || "").trim();
    const pw = String(fd.get("password") || "");
    const confirm = String(fd.get("confirm") || "");

    if (username && !USERNAME_RE.test(username)) {
      setError("Username must be 2–20 characters, letters, numbers, and underscores only.");
      setLoading(false);
      return;
    }
    if (!passwordIsValid(pw)) {
      setError(firstPasswordProblem(pw) ?? "Please choose a stronger password.");
      setLoading(false);
      return;
    }
    if (pw !== confirm) {
      setError("Passwords don't match.");
      setLoading(false);
      return;
    }
    if (!agree) {
      setError("Please tick the box to agree to the Terms of Service and Privacy Policy.");
      setLoading(false);
      return;
    }

    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password: pw,
        username,
        origin: window.location.origin,
        referralCode: referralCode || undefined,
        website,
        next,
        acceptTerms: agree,
        elapsedMs: openedAt.current === null ? undefined : Date.now() - openedAt.current,
      }),
    });
    const json = await res.json();

    if (!res.ok || json.error) {
      setError(json.error ?? "Something went wrong. Please try again.");
      setLoading(false);
      return;
    }

    setSuccessEmail(email);
    setSuccess(true);
    setLoading(false);
  }

  async function handleResend() {
    if (!successEmail || resending || resent) return;
    setResending(true);
    await fetch("/api/auth/resend-confirmation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: successEmail, origin: window.location.origin }),
    });
    setResending(false);
    setResent(true);
    setTimeout(() => setResent(false), 30000);
  }

  if (success) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#3AFFD4]/10 text-2xl text-[#3AFFD4]">
            ✓
          </div>
          <h1 className="font-bebas text-3xl tracking-wide text-white">Check your inbox</h1>
          <p className="mt-3 text-sm text-neutral-400">
            We sent a confirmation link to{" "}
            <span className="text-neutral-200">{successEmail}</span>.
            Click it to activate your account, then come back and log in.
          </p>
          <p className="mt-3 font-dm-mono text-xs text-neutral-600">
            Don&apos;t see it? Check your spam or junk folder.
          </p>
          <JoinUsOnline className="mt-5" compact />

          <div className="mt-6 space-y-3">
            <button
              onClick={handleResend}
              disabled={resending || resent}
              className="w-full rounded-xl border border-white/10 py-2.5 text-sm text-neutral-400 transition hover:bg-white/5 hover:text-white disabled:opacity-50"
            >
              {resent ? "Email resent ✓" : resending ? "Resending…" : "Resend confirmation email"}
            </button>
            <Link
              href="/login"
              className="block rounded-xl bg-[#39FF14] px-6 py-3 font-semibold text-black transition hover:opacity-90"
            >
              Back to Login
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-16">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <p className="font-bebas text-4xl tracking-[0.15em] text-white">NorthEDM</p>
          <p className="mt-1 font-dm-mono text-xs uppercase tracking-[0.3em] text-neutral-500">
            Community Platform
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 shadow-2xl">
          <h1 className="mb-1 font-bebas text-3xl tracking-wide text-white">Join the community</h1>
          <p className="mb-7 text-sm text-neutral-400">
            Your account is your identity across bookings, the marketplace, and the forum.
          </p>

          {referralCode && (
            <div className="mb-6 rounded-xl border border-[#39FF14]/20 bg-[#39FF14]/5 px-4 py-3 text-sm text-[#39FF14]">
              🎁 Referral code applied — confirm your email and you&apos;ll get{" "}
              <span className="font-semibold">$1.00 store credit</span>.
            </div>
          )}

          <SocialAuth next={next} />

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-white/10" />
            <span className="font-dm-mono text-xs uppercase tracking-widest text-neutral-600">or</span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          <form method="post" onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">
                Username
              </label>
              <input
                name="username"
                type="text"
                autoComplete="username"
                placeholder={defaultName || "your_alias"}
                pattern="[a-zA-Z0-9_]{2,20}"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-neutral-100 placeholder:text-neutral-600 outline-none transition focus:border-[#3AFFD4]/50 focus:ring-1 focus:ring-[#3AFFD4]/20"
              />
              <p className="mt-1.5 font-dm-mono text-xs text-neutral-600">
                2–20 chars · letters, numbers, underscores · shown in the forum
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                Optional. Leave it blank and your username will be the start of your email address{defaultName ? <> (<span className="font-dm-mono text-neutral-300">{defaultName}</span>, or close to it if it&apos;s taken)</> : ""}. You can change it later in your profile.
              </p>
            </div>

            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">
                Email
              </label>
              <input
                name="email"
                type="email"
                required
                onChange={(e) => setEmailTyped(e.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-neutral-100 placeholder:text-neutral-600 outline-none transition focus:border-[#3AFFD4]/50 focus:ring-1 focus:ring-[#3AFFD4]/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">
                Referral code <span className="text-neutral-600">(optional)</span>
              </label>
              <input
                name="referralCode"
                type="text"
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                placeholder="Got a code? Enter it for $1 credit"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 font-dm-mono text-sm uppercase tracking-wider text-neutral-100 placeholder:normal-case placeholder:tracking-normal placeholder:text-neutral-600 outline-none transition focus:border-[#39FF14]/50 focus:ring-1 focus:ring-[#39FF14]/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">
                Password
              </label>
              <div className="relative">
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  placeholder="Create a password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 pr-16 text-sm text-neutral-100 placeholder:text-neutral-600 outline-none transition focus:border-[#3AFFD4]/50 focus:ring-1 focus:ring-[#3AFFD4]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 font-dm-mono text-xs text-neutral-500 transition hover:text-neutral-300"
                >
                  {showPassword ? "HIDE" : "SHOW"}
                </button>
              </div>
              <div className="mt-2.5">
                <div className="mb-2 flex gap-1" aria-hidden="true">
                  {requirements.map((r) => (
                    <div
                      key={r.id}
                      className={`h-1 flex-1 rounded-full transition-all ${
                        r.met ? "bg-[#39FF14]" : "bg-white/10"
                      }`}
                    />
                  ))}
                </div>
                <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                  {requirements.map((r) => (
                    <li
                      key={r.id}
                      className={`flex items-center gap-1.5 text-xs transition-colors ${
                        r.met ? "text-[#39FF14]" : "text-neutral-500"
                      }`}
                    >
                      <span aria-hidden="true">{r.met ? "✓" : "○"}</span>
                      {r.label}
                    </li>
                  ))}
                </ul>
                <p className="sr-only" aria-live="polite">
                  {metCount} of {requirements.length} password requirements met.
                </p>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">
                Confirm Password
              </label>
              <input
                name="confirm"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="new-password"
                placeholder="Repeat your password"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-neutral-100 placeholder:text-neutral-600 outline-none transition focus:border-[#3AFFD4]/50 focus:ring-1 focus:ring-[#3AFFD4]/20"
              />
            </div>

            {/* Honeypot. Hidden from people by position and aria, not by
                display:none, which some form-fillers detect and skip. Anything
                that fills it is filling the form programmatically. */}
            <div aria-hidden="true" className="absolute left-[-9999px] top-auto h-px w-px overflow-hidden">
              <label htmlFor="website">Website</label>
              <input
                id="website"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </div>

            <label className="flex items-start gap-3 text-sm text-neutral-300">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#39FF14]" />
              <span>
                I agree to the{" "}
                <Link href="/terms" target="_blank" className="text-[#3AFFD4] underline underline-offset-4">Terms of Service</Link> and{" "}
                <Link href="/privacy" target="_blank" className="text-[#3AFFD4] underline underline-offset-4">Privacy Policy</Link>.
              </span>
            </label>

            {error && (
              <p className="rounded-lg border border-[#FF5C3A]/20 bg-[#FF5C3A]/10 px-4 py-2.5 text-sm text-[#FF5C3A]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#39FF14] py-3 font-semibold text-black transition hover:opacity-90 disabled:opacity-50"
            >
              {loading ? "Creating account…" : "Create Account"}
            </button>
            <IntlPaymentNote className="mt-1" />
          </form>
        </div>

        <p className="mt-6 text-center text-sm text-neutral-500">
          Already have an account?{" "}
          <Link href="/login" className="text-[#3AFFD4] transition hover:opacity-80">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
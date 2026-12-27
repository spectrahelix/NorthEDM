"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import { SocialAuth } from "@/app/components/SocialAuth";

import { safeNext } from "@/utils/safeRedirect";
export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));

  // A failed auth link redirects here with ?error=... and nothing read it, so
  // someone whose confirmation or reset link didn't work landed on a clean
  // login page with no explanation and no idea what to do. Say what happened
  // and point at the way out.
  const linkError = searchParams.get("error");
  const linkMessage = !linkError
    ? ""
    : linkError === "oauth_incomplete"
      ? "Google sign-in didn't complete in this window. Tap Continue with Google once more, or sign in with your email and password."
    : /expired|invalid|not found|already|missing_token/i.test(linkError)
      ? "That link has already been used or has expired — they only work once. Request a fresh one below and open it straight from your email."
      : `We couldn't complete that link: ${linkError}. Request a fresh one below, or use “Trouble signing in?”.`;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const fd = new FormData(e.currentTarget);
    const login = String(fd.get("username") || "").trim();
    const password = String(fd.get("password") || "");

    // A username (no @) is signed in by the server, which knows its email and
    // never sends it here. Phones save "username + password" at signup, so
    // this is what a tap on the saved login fills in.
    if (!login.includes("@")) {
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: login, password }),
        });
        const j = await res.json().catch(() => ({}));
        if (res.ok && j.success) {
          // A full page load, so everything on the page picks up the new session.
          window.location.assign(next);
          return;
        }
        setError(j.error || "That didn't work. Try again, or sign in with your email.");
      } catch {
        setError("We couldn't reach the server. Check your connection and try again.");
      }
      setLoading(false);
      return;
    }

    const supabase = createClient();
    const { error: authError } = await supabase.auth.signInWithPassword({ email: login, password });

    if (authError) {
      // Supabase's wording is for developers. Say what happened and what to do,
      // and never dead-end someone — every branch points at a next step.
      const m = authError.message;
      setError(
        /invalid login credentials/i.test(m)
          ? "Wrong email or password. Try again, or reset your password below."
          : /email not confirmed|not confirmed/i.test(m)
            ? "Please confirm your email first — check your inbox for the link we sent. No email? Use “Trouble signing in?” below."
            : /rate|too many/i.test(m)
              ? "Too many attempts just now. Wait a minute and try again."
              : `${m} — if this keeps happening, use “Trouble signing in?” below.`
      );
      setLoading(false);
      return;
    }

    router.push(next);
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-16">
      <div className="w-full max-w-md">
        {/* Wordmark */}
        <div className="mb-8 text-center">
          <p className="font-bebas text-4xl tracking-[0.15em] text-white">NorthEDM</p>
          <p className="mt-1 font-dm-mono text-xs uppercase tracking-[0.3em] text-neutral-500">
            Community Platform
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 shadow-2xl">
          <h1 className="mb-1 font-bebas text-3xl tracking-wide text-white">Welcome back</h1>
          <p className="mb-7 text-sm text-neutral-400">
            Sign in to post, reply, and connect with the community.
          </p>

          {linkMessage && (
            <div className="mb-6 rounded-xl border border-[#FFC93C]/25 bg-[#FFC93C]/[0.07] px-4 py-3 text-sm text-[#FFC93C]">
              {linkMessage}{" "}
              <Link href="/forgot-password" className="underline underline-offset-2 hover:opacity-80">
                Send a new link
              </Link>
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
                Email or username
              </label>
              {/* type="text" + autoComplete="username": an email-only box refused the
                  username a phone's password manager saved at signup. */}
              <input
                name="username"
                type="text"
                inputMode="email"
                required
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="you@example.com or your_username"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-neutral-100 placeholder:text-neutral-600 outline-none transition focus:border-[#3AFFD4]/50 focus:ring-1 focus:ring-[#3AFFD4]/20"
              />
            </div>

            <div>
              {/* Three items in one justify-between row overlapped on a phone —
                  "Forgot password?" and "Trouble signing in?" ran straight
                  through the PASSWORD label. The links are now one group that
                  wraps to its own line when there isn't room, instead of
                  colliding with the label. */}
              <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <label className="font-dm-mono text-xs uppercase tracking-widest text-neutral-500">
                  Password
                </label>
                <span className="flex items-baseline gap-4">
                  <Link
                    href="/forgot-password"
                    className="font-dm-mono text-xs whitespace-nowrap text-[#3AFFD4]/70 transition hover:text-[#3AFFD4]"
                  >
                    Forgot password?
                  </Link>
                  <Link
                    href="/signin-help"
                    className="font-dm-mono text-xs whitespace-nowrap text-neutral-500 transition hover:text-[#3AFFD4]"
                  >
                    Trouble signing in?
                  </Link>
                </span>
              </div>
              <div className="relative">
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  placeholder="Your password"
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
            </div>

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
              {loading ? "Signing in…" : "Sign In"}
            </button>
          </form>
        </div>

        <p className="mt-6 text-center text-sm text-neutral-500">
          New to NorthEDM?{" "}
          <Link href={next.startsWith("/messages?") ? `/signup?next=${encodeURIComponent(next)}` : "/signup"} className="text-[#3AFFD4] transition hover:opacity-80">
            Create an account
          </Link>
        </p>
      </div>
    </main>
  );
}

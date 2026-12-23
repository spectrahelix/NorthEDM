"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import { Honeypot, useFormShield } from "@/app/components/FormShield";

/**
 * Delete my account — the in-app path (Edit profile → Delete my account) and
 * the public web address Google Play asks for. Works signed out too: it then
 * says how to ask without signing in.
 */
type Info = { signedIn: boolean; email?: string | null; kind?: "admin" | "open_orders" | "request" | "now"; reasons?: string[] };
const CONTACT = "northedm1@gmail.com";

export default function DeleteAccountPage() {
  const { shield, honeypot } = useFormShield();
  const [info, setInfo] = useState<Info | null>(null);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<"deleted" | "requested" | null>(null);

  useEffect(() => {
    fetch("/api/account/delete").then((r) => r.json()).then(setInfo).catch(() => setInfo({ signedIn: false }));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const r = await fetch("/api/account/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm, ...shield() }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok || !j.ok) { setError(j.error ?? "That didn't go through. Please try again."); return; }
    if (j.outcome === "deleted") await createClient().auth.signOut().catch(() => {});
    setOutcome(j.outcome);
  }

  return (
    <main className="min-h-screen px-6 py-16 text-neutral-100">
      <div className="mx-auto max-w-xl">
        <p className="font-dm-mono text-xs uppercase tracking-[0.3em] text-[#FF5C3A]">Account</p>
        <h1 className="mt-3 font-bebas text-5xl tracking-wide">Delete my account</h1>

        {outcome === "deleted" ? (
          <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-sm text-neutral-300">
            <p className="font-semibold text-white">Your account has been deleted.</p>
            <p className="mt-2">You&apos;re signed out. Thanks for being part of NorthEDM.</p>
            {/* A full page load, so the header stops showing the old session. */}
            <button type="button" onClick={() => window.location.assign("/")} className="mt-4 inline-block text-[#3AFFD4] hover:underline">Back to the home page →</button>
          </div>
        ) : outcome === "requested" ? (
          <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-sm text-neutral-300">
            <p className="font-semibold text-white">Your request has been sent to NorthEDM.</p>
            <p className="mt-2">Because a shop, payouts or earnings are attached to your account, we settle those first and then delete it. We&apos;ll confirm by email.</p>
          </div>
        ) : (
          <>
            <div className="mt-6 space-y-3 text-sm leading-relaxed text-neutral-300">
              <p><span className="font-semibold text-white">What is deleted:</span> your sign-in, profile, avatar items, forum posts and replies, direct messages, check-ins, rescue requests, blocks, notifications, and any unused store credit or vouchers.</p>
              <p><span className="font-semibold text-white">What is kept:</span> records of orders and payments, with your account removed from them, for as long as tax, accounting and payment-dispute rules require.</p>
              <p>This can&apos;t be undone. Deleting your account does not cancel a paid plan by itself: cancel it first under Manage billing.</p>
            </div>

            {!info ? (
              <p className="mt-6 font-dm-mono text-sm text-neutral-500">Checking your account…</p>
            ) : !info.signedIn ? (
              <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-sm text-neutral-300">
                <p><Link href="/login?next=/account/delete" className="text-[#3AFFD4] underline underline-offset-4">Sign in</Link> to delete your account here.</p>
                <p className="mt-3">Can&apos;t sign in? Email <a href={`mailto:${CONTACT}?subject=Delete%20my%20NorthEDM%20account`} className="text-[#3AFFD4] underline underline-offset-4">{CONTACT}</a> from the address on your account and we&apos;ll delete it for you.</p>
              </div>
            ) : info.kind === "admin" ? (
              <p className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-sm text-neutral-300">Admin accounts can&apos;t be deleted from this page.</p>
            ) : info.kind === "open_orders" ? (
              <p className="mt-6 rounded-2xl border border-[#FFC93C]/30 bg-[#FFC93C]/5 p-6 text-sm text-neutral-300">You have an order in progress. You can delete your account once it is finished or cancelled.</p>
            ) : (
              <form onSubmit={submit} className="mt-6 rounded-2xl border border-[#FF5C3A]/30 bg-[#FF5C3A]/5 p-6">
                <Honeypot {...honeypot} />
                <p className="text-sm text-neutral-300">Signed in as <span className="text-white">{info.email}</span>.</p>
                {info.kind === "request" && (
                  <p className="mt-2 text-sm text-neutral-300">Because {(info.reasons ?? []).join(", and ")}, NorthEDM settles what is open first and then deletes the account. Pressing the button sends that request.</p>
                )}
                <label className="mt-4 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500" htmlFor="confirm">Type DELETE to confirm</label>
                <input id="confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" autoCapitalize="characters"
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-neutral-100 outline-none focus:border-[#FF5C3A]/60" />
                {error && <p role="alert" className="mt-3 text-sm text-[#FF5C3A]">{error}</p>}
                <button type="submit" disabled={busy || confirm.trim().toUpperCase() !== "DELETE"}
                  className="mt-4 w-full rounded-xl bg-[#FF5C3A] py-3 text-sm font-semibold text-black transition hover:opacity-90 disabled:opacity-40">
                  {busy ? "Working…" : info.kind === "request" ? "Send my deletion request" : "Delete my account for good"}
                </button>
              </form>
            )}
          </>
        )}

        <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 border-t border-white/10 pt-6 text-sm">
          <Link href="/privacy" className="text-[#3AFFD4] hover:underline">Privacy Policy →</Link>
          <Link href="/terms" className="text-[#3AFFD4] hover:underline">Terms of Service →</Link>
        </div>
      </div>
    </main>
  );
}

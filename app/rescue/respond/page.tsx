"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Honeypot, useFormShield } from "@/app/components/FormShield";

/**
 * Sign up as a first responder (owner, 2026-12-08). Festival medical, security
 * and harm reduction staff apply here; the owner and Rescue Coordinators are
 * alerted at once and approve on /rescue/approvals. Nothing is granted by
 * applying: an applicant sees no Rescue request until approved.
 */
type Festival = { id: string; name: string; when: string };
type Application = { id: string; role: string; status: "pending" | "approved" | "declined"; created_at: string; festival: string };
type Info = { signedIn: boolean; festivals: Festival[]; applications: Application[]; responder: boolean; registered: string[] };

const ROLES = [
  { key: "medical", label: "Medical / EMS" },
  { key: "security", label: "Security" },
  { key: "harm_reduction", label: "Harm reduction" },
  { key: "other", label: "Other festival staff" },
];
const STATUS: Record<Application["status"], { label: string; cls: string }> = {
  pending: { label: "Waiting for approval", cls: "bg-yellow-500/15 text-yellow-200" },
  approved: { label: "Approved", cls: "bg-green-500/15 text-green-300" },
  declined: { label: "Not approved", cls: "bg-white/10 text-neutral-400" },
};
const OTHER = "__other__";
const input = "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-neutral-600 focus:border-[#FF6B6B]/50 focus:outline-none";
const label = "mb-1 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500";

export default function RespondPage() {
  const { shield, honeypot } = useFormShield();
  const [info, setInfo] = useState<Info | null>(null);
  const [role, setRole] = useState("");
  const [festival, setFestival] = useState("");
  const [festivalText, setFestivalText] = useState("");
  const [organization, setOrganization] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const load = useCallback(async () => {
    try { setInfo(await (await fetch("/api/rescue/apply", { cache: "no-store" })).json()); } catch { /* keep the last state */ }
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/rescue/apply", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role, organization, phone, note,
          eventId: festival && festival !== OTHER ? festival : null,
          eventText: festival === OTHER ? festivalText : null,
          ...shield(),
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setError(j.error ?? "Couldn't send your application. Try again.");
      else { setSent(true); setFestival(""); setFestivalText(""); setNote(""); await load(); }
    } catch { setError("No connection. Try again."); }
    setBusy(false);
  }

  return (
    <main className="mx-auto min-h-screen max-w-xl px-5 py-10">
      <p className="font-dm-mono text-xs uppercase tracking-[0.3em] text-[#FF6B6B]">Rescue</p>
      <h1 className="mt-2 font-bebas text-5xl tracking-wide text-white">Sign up as a first responder</h1>
      <p className="mt-3 text-sm leading-6 text-neutral-300">
        For festival medical, security and harm reduction staff. Once approved, you get an alert when someone at your festival presses the Rescue button,
        with their location on a map. It&apos;s free for festivals and for the people using it.
      </p>

      <ol className="mt-6 space-y-2 text-sm text-neutral-300">
        {[
          "Create a NorthEDM account and confirm your email.",
          "Send the form below with the festival you're working.",
          "NorthEDM reviews it, usually quickly, and you get an email when you're approved.",
          "On shift, keep the dispatch console open on your phone. That is what puts you on duty.",
        ].map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FF6B6B]/20 font-dm-mono text-[11px] text-[#FF6B6B]">{i + 1}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>

      {!info ? (
        <p className="mt-8 text-sm text-neutral-500">Loading…</p>
      ) : !info.signedIn ? (
        <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-center">
          <p className="text-sm text-neutral-300">Start by creating your account, then come back here.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link href="/signup?next=/rescue/respond" className="rounded-xl bg-[#FF6B6B] px-5 py-2.5 text-sm font-semibold text-black">Create account</Link>
            <Link href="/login?next=/rescue/respond" className="rounded-xl border border-white/15 px-5 py-2.5 text-sm text-white">Log in</Link>
          </div>
        </div>
      ) : (
        <>
          {info.responder && (
            <div className="mt-8 rounded-2xl border border-green-500/30 bg-green-500/10 p-5">
              <p className="font-semibold text-green-200">You&apos;re an approved first responder</p>
              <p className="mt-1 text-sm text-neutral-300">
                {info.registered.length ? `Registered to: ${info.registered.join(", ")}.` : "You see requests from every festival."} Working another festival? Send the form again for that one.
              </p>
              <Link href="/rescue/dispatch" className="mt-3 inline-block rounded-xl bg-white px-4 py-2 text-sm font-semibold text-black">Open dispatch console</Link>
            </div>
          )}

          {info.applications.length > 0 && (
            <section className="mt-8">
              <h2 className={label}>Your applications</h2>
              <ul className="space-y-2">
                {info.applications.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 px-4 py-3 text-sm text-neutral-300">
                    <span>{a.festival}</span>
                    <span className={`rounded-full px-2.5 py-0.5 font-dm-mono text-[11px] ${STATUS[a.status].cls}`}>{STATUS[a.status].label}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {sent && (
            <p className="mt-6 rounded-2xl border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-200">
              Application sent. NorthEDM has been alerted and you&apos;ll get an email when it&apos;s decided.
            </p>
          )}

          <form onSubmit={submit} className="relative mt-8 space-y-4">
            <Honeypot {...honeypot} />
            <div>
              <span className={label}>Your role</span>
              <div className="grid grid-cols-2 gap-2">
                {ROLES.map((r) => (
                  <button key={r.key} type="button" onClick={() => setRole(r.key)} aria-pressed={role === r.key}
                    className={`rounded-xl border px-3 py-3 text-sm font-semibold transition ${role === r.key ? "border-[#FF6B6B] bg-[#FF6B6B]/15 text-white" : "border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/[0.06]"}`}>
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className={label}>Festival you&apos;re working</span>
              <select value={festival} onChange={(e) => setFestival(e.target.value)} className={`${input} bg-neutral-900`}>
                <option value="">Any festival / not sure yet</option>
                {info.festivals.map((f) => <option key={f.id} value={f.id}>{f.name} · {f.when}</option>)}
                <option value={OTHER}>My festival isn&apos;t listed</option>
              </select>
            </label>
            {festival === OTHER && (
              <label className="block">
                <span className={label}>Festival name, place and dates</span>
                <input value={festivalText} onChange={(e) => setFestivalText(e.target.value)} maxLength={160} className={input} placeholder="e.g. Lost Lands, Thornville OH, Sept 2027" />
                <span className="mt-1 block text-xs text-neutral-500">
                  Run the festival yourself? <Link href="/fest/add" className="text-[#7DD3FC] underline underline-offset-4">Add it to NorthEDM</Link> first, then your whole team can pick it here.
                </span>
              </label>
            )}
            <label className="block">
              <span className={label}>Team or organisation</span>
              <input value={organization} onChange={(e) => setOrganization(e.target.value)} maxLength={160} required className={input} placeholder="Who you work with at the festival" />
            </label>
            <label className="block">
              <span className={label}>Phone (optional)</span>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" maxLength={30} className={input} placeholder="So NorthEDM can verify you quickly" />
            </label>
            <label className="block">
              <span className={label}>Anything that helps verify you (optional)</span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={800} className={input} placeholder="Your position, certification, supervisor's name, a work email" />
            </label>
            {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p>}
            <button type="submit" disabled={!role || !organization.trim() || busy}
              className="w-full rounded-2xl bg-[#FF6B6B] px-6 py-4 font-semibold text-black transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40">
              {busy ? "Sending…" : "Send application"}
            </button>
          </form>
        </>
      )}

      <p className="mt-8 text-center text-sm text-neutral-500">
        Need help yourself? <Link href="/rescue" className="text-[#FF6B6B] underline underline-offset-4">Go to Rescue</Link>
      </p>
    </main>
  );
}

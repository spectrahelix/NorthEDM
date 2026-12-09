"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Honeypot, useFormShield } from "@/app/components/FormShield";
import { useUnsavedDraft } from "@/utils/useUnsavedDraft";

/**
 * "Add your festival" (owner, 2026-12-08). An organiser submits their event;
 * NorthEDM's admins are alerted at once and approve it on /fest/approvals.
 * Once approved it has its own page (/fest/<id>), people can check in to it,
 * and its staff can sign up as first responders for it.
 */
type Submission = { id: string; name: string; start_date: string; end_date: string | null; status: "pending" | "approved" | "declined"; event_id: string | null };
const STATUS: Record<Submission["status"], { label: string; cls: string }> = {
  pending: { label: "Waiting for review", cls: "bg-yellow-500/15 text-yellow-200" },
  approved: { label: "Live", cls: "bg-green-500/15 text-green-300" },
  declined: { label: "Not added", cls: "bg-white/10 text-neutral-400" },
};
const EMPTY = {
  name: "", venue: "", city: "", region: "", start_date: "", end_date: "", website: "", description: "",
  organization: "", organizer_title: "", contact_phone: "", expected_attendance: "", note: "",
};
const input = "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-neutral-600 focus:border-[#7DD3FC]/50 focus:outline-none";
const label = "mb-1 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500";

export default function AddFestivalPage() {
  const { shield, honeypot } = useFormShield();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [subs, setSubs] = useState<Submission[]>([]);
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const dirty = Object.values(f).some((v) => v !== "");
  const restored = useUnsavedDraft("festival-submit", f, dirty, setF);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((v) => ({ ...v, [k]: e.target.value }));

  const load = useCallback(async () => {
    try {
      const j = await (await fetch("/api/fest/submit", { cache: "no-store" })).json();
      setSignedIn(!!j.signedIn); setSubs(j.submissions ?? []);
    } catch { setSignedIn((v) => v ?? false); }
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/fest/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, ...shield() }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setError(j.error ?? "Couldn't send it. Try again.");
      else { setSent(true); setF(EMPTY); await load(); }
    } catch { setError("No connection. Try again."); }
    setBusy(false);
  }

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <p className="font-dm-mono text-xs uppercase tracking-[0.3em] text-[#7DD3FC]">For festival organisers</p>
      <h1 className="mt-2 font-bebas text-5xl tracking-wide text-white">Add your festival</h1>
      <p className="mt-3 text-sm leading-6 text-neutral-300">
        Put your festival on NorthEDM. Once it&apos;s approved it gets its own page, your attendees can check in to it, and your medical and
        security staff can sign up to receive Rescue requests from people on site. It&apos;s free to list.
      </p>
      <ol className="mt-6 space-y-2 text-sm text-neutral-300">
        {[
          "Create a NorthEDM account and confirm your email.",
          "Send the form below. NorthEDM is alerted straight away and reviews it.",
          "When it's approved you get an email with your festival's page.",
          "Send your medical, security and harm reduction staff the first responder sign-up, and have them pick your festival.",
        ].map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7DD3FC]/20 font-dm-mono text-[11px] text-[#7DD3FC]">{i + 1}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>

      {signedIn === null ? (
        <p className="mt-8 text-sm text-neutral-500">Loading…</p>
      ) : !signedIn ? (
        <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-center">
          <p className="text-sm text-neutral-300">Start by creating your account, then come back here.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link href="/signup?next=/fest/add" className="rounded-xl bg-[#7DD3FC] px-5 py-2.5 text-sm font-semibold text-black">Create account</Link>
            <Link href="/login?next=/fest/add" className="rounded-xl border border-white/15 px-5 py-2.5 text-sm text-white">Log in</Link>
          </div>
        </div>
      ) : (
        <>
          {subs.length > 0 && (
            <section className="mt-8">
              <h2 className={label}>Your festivals</h2>
              <ul className="space-y-2">
                {subs.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 px-4 py-3 text-sm text-neutral-300">
                    <span>
                      {s.status === "approved" && s.event_id
                        ? <Link href={`/fest/${s.event_id}`} className="font-semibold text-white underline underline-offset-4">{s.name}</Link>
                        : <span className="font-semibold text-white">{s.name}</span>}
                      <span className="text-neutral-500"> · {s.start_date}</span>
                    </span>
                    <span className={`rounded-full px-2.5 py-0.5 font-dm-mono text-[11px] ${STATUS[s.status].cls}`}>{STATUS[s.status].label}</span>
                  </li>
                ))}
              </ul>
              {subs.some((s) => s.status === "approved") && (
                <p className="mt-3 text-sm text-neutral-400">
                  Staff sign-up link to share: <Link href="/rescue/respond" className="text-[#FF6B6B] underline underline-offset-4">northedm.com/rescue/respond</Link>
                </p>
              )}
            </section>
          )}
          {sent && (
            <p className="mt-6 rounded-2xl border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-200">
              Sent. NorthEDM has been alerted, and you&apos;ll get an email when your festival is live.
            </p>
          )}

          {restored && !sent && <p className="mt-6 text-xs text-neutral-500">We put back what you had typed before.</p>}
          <form onSubmit={submit} className="relative mt-8 space-y-4">
            <Honeypot {...honeypot} />
            <label className="block"><span className={label}>Festival name</span>
              <input value={f.name} onChange={set("name")} maxLength={140} required className={input} /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block"><span className={label}>First day</span>
                <input type="date" value={f.start_date} onChange={set("start_date")} required className={input} /></label>
              <label className="block"><span className={label}>Last day</span>
                <input type="date" value={f.end_date} onChange={set("end_date")} min={f.start_date || undefined} className={input} /></label>
            </div>
            <label className="block"><span className={label}>Venue or grounds</span>
              <input value={f.venue} onChange={set("venue")} maxLength={140} className={input} placeholder="e.g. Legend Valley" /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block"><span className={label}>Town</span>
                <input value={f.city} onChange={set("city")} maxLength={80} required className={input} /></label>
              <label className="block"><span className={label}>State or country</span>
                <input value={f.region} onChange={set("region")} maxLength={80} required className={input} placeholder="e.g. OH" /></label>
            </div>
            <label className="block"><span className={label}>Official website (optional)</span>
              <input type="url" value={f.website} onChange={set("website")} maxLength={300} className={input} placeholder="https://" /></label>
            <label className="block"><span className={label}>Short description (optional, shown on the festival page)</span>
              <textarea value={f.description} onChange={set("description")} rows={3} maxLength={1200} className={input} /></label>

            <h2 className="pt-4 font-bebas text-2xl tracking-wide text-white">About you</h2>
            <p className="-mt-2 text-xs text-neutral-500">Only NorthEDM sees this. It&apos;s how we check that you run the festival.</p>
            <label className="block"><span className={label}>Company or team that runs it</span>
              <input value={f.organization} onChange={set("organization")} maxLength={160} required className={input} /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block"><span className={label}>Your role (optional)</span>
                <input value={f.organizer_title} onChange={set("organizer_title")} maxLength={120} className={input} placeholder="e.g. Operations director" /></label>
              <label className="block"><span className={label}>Phone (optional)</span>
                <input type="tel" inputMode="tel" value={f.contact_phone} onChange={set("contact_phone")} maxLength={30} className={input} /></label>
            </div>
            <label className="block"><span className={label}>Expected attendance (optional)</span>
              <input type="number" inputMode="numeric" min={1} value={f.expected_attendance} onChange={set("expected_attendance")} className={input} /></label>
            <label className="block"><span className={label}>Anything else we should know (optional)</span>
              <textarea value={f.note} onChange={set("note")} rows={3} maxLength={800} className={input} placeholder="Who provides medical and security, what you'd like to use NorthEDM for" /></label>

            {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p>}
            <button type="submit" disabled={busy} className="w-full rounded-2xl bg-[#7DD3FC] px-6 py-4 font-semibold text-black transition hover:opacity-90 disabled:opacity-40">
              {busy ? "Sending…" : "Submit festival for review"}
            </button>
          </form>
        </>
      )}
    </main>
  );
}

"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

/**
 * Festival submissions, for the owner and site admins (owner, 2026-12-08).
 * Approving publishes the festival on /events with its own /fest/<id> page
 * and records the submitter as its organiser.
 */
type Row = {
  id: string; name: string; venue: string | null; city: string | null; region: string | null;
  start_date: string; end_date: string | null; website: string | null; description: string | null;
  organization: string | null; organizer_title: string | null; contact_phone: string | null;
  expected_attendance: number | null; note: string | null; status: string; event_id: string | null;
  created_at: string; submitter: string; username: string | null; email: string | null; decider: string | null;
};

export default function FestivalApprovalsPage() {
  const [state, setState] = useState<"loading" | "ok" | "signedout" | "forbidden">("loading");
  const [pending, setPending] = useState<Row[]>([]);
  const [decided, setDecided] = useState<Row[]>([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/fest/submissions", { cache: "no-store" }).catch(() => null);
    if (!r) return;
    if (r.status === 401) { setState("signedout"); return; }
    if (r.status === 403) { setState("forbidden"); return; }
    const j = await r.json();
    setPending(j.pending ?? []); setDecided(j.decided ?? []);
    setState("ok");
  }, []);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 30000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load]);

  async function decide(id: string, action: "approve" | "decline") {
    setBusy(id); setMsg("");
    const r = await fetch("/api/fest/submissions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) setMsg(j.error ?? "That didn't go through. Try again.");
    await load();
    setBusy("");
  }

  const wrap = "mx-auto min-h-screen max-w-3xl px-5 py-10";
  if (state === "loading") return <main className={wrap}><p className="text-sm text-neutral-400">Loading…</p></main>;
  if (state !== "ok") return (
    <main className={wrap}>
      <h1 className="font-bebas text-4xl tracking-wide text-white">Festival submissions</h1>
      <p className="mt-3 text-sm text-neutral-400">{state === "signedout" ? "Log in with an admin account." : "This page is for NorthEDM admins."}</p>
      {state === "signedout" && <Link href="/login?next=/fest/approvals" className="mt-4 inline-block rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-black">Log in</Link>}
    </main>
  );
  const dates = (r: Row) => (r.end_date && r.end_date !== r.start_date ? `${r.start_date} to ${r.end_date}` : r.start_date);
  const place = (r: Row) => [r.venue, [r.city, r.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ");

  return (
    <main className={wrap}>
      <h1 className="font-bebas text-4xl tracking-wide text-white">Festival submissions</h1>
      <p className="mt-2 text-sm text-neutral-400">
        Approving puts the festival on the public events page with its own festival page, opens check-in for it, and lets its staff sign up as first
        responders for it. Check that the person really runs it first. To change details after approving, use the admin events page.
      </p>
      {msg && <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{msg}</p>}

      <h2 className="mb-3 mt-8 font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Waiting ({pending.length})</h2>
      {pending.length === 0 ? (
        <p className="rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-8 text-center text-sm text-neutral-500">No festivals waiting.</p>
      ) : (
        <ul className="space-y-4">
          {pending.map((r) => (
            <li key={r.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <p className="font-bebas text-2xl tracking-wide text-white">{r.name}</p>
              <p className="mt-1 text-sm text-neutral-300">{dates(r)} · {place(r)}</p>
              {r.expected_attendance != null && <p className="mt-1 text-sm text-neutral-300">Expected attendance: {r.expected_attendance.toLocaleString()}</p>}
              {r.website && <a href={r.website} target="_blank" rel="noopener noreferrer" className="mt-1 block break-all text-sm text-[#7DD3FC] underline underline-offset-4">{r.website}</a>}
              {r.description && <p className="mt-2 text-sm text-neutral-400">{r.description}</p>}
              <div className="mt-3 rounded-xl border border-white/10 bg-neutral-950/50 p-3 text-sm text-neutral-300">
                <p>
                  From <span className="font-semibold text-white">{r.submitter}</span>{r.username ? ` @${r.username}` : ""}
                  {r.organizer_title ? `, ${r.organizer_title}` : ""} · {r.organization ?? "no organisation given"}
                </p>
                <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                  {r.email && <a href={`mailto:${r.email}`} className="text-[#7DD3FC] underline underline-offset-4">{r.email}</a>}
                  {r.contact_phone && <a href={`tel:${r.contact_phone}`} className="text-[#7DD3FC] underline underline-offset-4">{r.contact_phone}</a>}
                </p>
                {r.note && <p className="mt-2 text-neutral-400">&ldquo;{r.note}&rdquo;</p>}
              </div>
              <div className="mt-4 flex gap-3">
                <button onClick={() => decide(r.id, "approve")} disabled={busy === r.id} className="rounded-xl bg-[#39FF14] px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-50">Approve and publish</button>
                <button onClick={() => decide(r.id, "decline")} disabled={busy === r.id} className="rounded-xl border border-white/15 px-5 py-2.5 text-sm text-neutral-300 hover:bg-white/5 disabled:opacity-50">Decline</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {decided.length > 0 && (
        <>
          <h2 className="mb-3 mt-10 font-dm-mono text-xs uppercase tracking-widest text-neutral-600">Recently decided</h2>
          <ul className="space-y-2 text-sm text-neutral-400">
            {decided.map((r) => (
              <li key={r.id} className="rounded-xl border border-white/5 px-4 py-2">
                {r.status === "approved" && r.event_id ? <Link href={`/fest/${r.event_id}`} className="text-neutral-200 underline underline-offset-4">{r.name}</Link> : r.name}
                {" "}· {dates(r)} · {r.status}{r.decider ? ` by ${r.decider}` : ""} · from {r.submitter}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-10 text-sm text-neutral-500">
        Responder applications are on a separate page: <Link href="/rescue/approvals" className="text-[#FF6B6B] underline underline-offset-4">responder approvals</Link>.
      </p>
    </main>
  );
}

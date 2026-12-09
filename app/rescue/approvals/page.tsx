"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

/**
 * Approve first responders (owner, 2026-12-08). For admins and people with
 * the Rescue Coordinator tag. Approving gives the First Responder tag and
 * registers the person to the festival they named.
 */
type Row = {
  id: string; role: string; organization: string | null; note: string | null; status: string;
  created_at: string; decided_at: string | null; name: string; username: string | null;
  festival: string | null; festival_typed: string | null; decided_by: string | null; organisers?: string[];
  email?: string | null; phone?: string | null;
};
type Festival = { id: string; name: string; when: string };

export default function ApprovalsPage() {
  const [state, setState] = useState<"loading" | "ok" | "signedout" | "forbidden">("loading");
  const [pending, setPending] = useState<Row[]>([]);
  const [decided, setDecided] = useState<Row[]>([]);
  const [festivals, setFestivals] = useState<Festival[]>([]);
  const [attach, setAttach] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/rescue/approvals", { cache: "no-store" }).catch(() => null);
    if (!r) return;
    if (r.status === 401) { setState("signedout"); return; }
    if (r.status === 403) { setState("forbidden"); return; }
    const j = await r.json();
    setPending(j.pending ?? []); setDecided(j.decided ?? []); setFestivals(j.festivals ?? []);
    setState("ok");
  }, []);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 30000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load]);

  async function decide(id: string, action: "approve" | "decline") {
    setBusy(id); setMsg("");
    const r = await fetch("/api/rescue/approvals", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action, eventId: attach[id] || null }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) setMsg(j.error ?? "That didn't go through. Try again.");
    await load();
    setBusy("");
  }

  const wrap = "mx-auto min-h-screen max-w-3xl px-5 py-10";
  if (state === "loading") return <main className={wrap}><p className="text-sm text-neutral-400">Loading…</p></main>;
  if (state !== "ok") return (
    <main className={wrap}>
      <h1 className="font-bebas text-4xl tracking-wide text-white">Responder approvals</h1>
      <p className="mt-3 text-sm text-neutral-400">
        {state === "signedout" ? "Log in with an account that can approve responders." : "This page is for NorthEDM admins and Rescue Coordinators."}
      </p>
      {state === "signedout" && <Link href="/login?next=/rescue/approvals" className="mt-4 inline-block rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-black">Log in</Link>}
    </main>
  );

  return (
    <main className={wrap}>
      <h1 className="font-bebas text-4xl tracking-wide text-white">Responder approvals</h1>
      <p className="mt-2 text-sm text-neutral-400">
        Approving gives the First Responder tag and registers the person to their festival, so they are alerted to Rescue requests there.
        Check who they are before approving: a responder sees the location and phone number of people asking for help.
      </p>
      {msg && <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{msg}</p>}

      <h2 className="mb-3 mt-8 font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Waiting ({pending.length})</h2>
      {pending.length === 0 ? (
        <p className="rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-8 text-center text-sm text-neutral-500">No applications waiting.</p>
      ) : (
        <ul className="space-y-4">
          {pending.map((a) => (
            <li key={a.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold text-white">{a.name}{a.username ? <span className="font-normal text-neutral-500"> @{a.username}</span> : null}</p>
                <p className="font-dm-mono text-xs text-neutral-500">{new Date(a.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p>
              </div>
              <p className="mt-1 text-sm text-neutral-300">{a.role} · {a.organization ?? "No organisation given"}</p>
              <p className="mt-1 text-sm text-neutral-300">
                Festival: {a.festival ?? (a.festival_typed ? `"${a.festival_typed}" (typed, not on the list)` : "any festival")}
              </p>
              {a.organisers && a.organisers.length > 0 && (
                <p className="mt-1 text-sm text-neutral-400">Festival organiser on NorthEDM: {a.organisers.join("; ")}. Check with them if you&apos;re unsure.</p>
              )}
              {a.note && <p className="mt-2 text-sm text-neutral-400">&ldquo;{a.note}&rdquo;</p>}
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {a.email && <a href={`mailto:${a.email}`} className="text-[#7DD3FC] underline underline-offset-4">{a.email}</a>}
                {a.phone && <a href={`tel:${a.phone}`} className="text-[#7DD3FC] underline underline-offset-4">{a.phone}</a>}
              </p>
              {!a.festival && (
                <label className="mt-3 block text-xs text-neutral-400">
                  Register them to a listed festival (optional; leave blank and they see every festival&apos;s requests)
                  <select value={attach[a.id] ?? ""} onChange={(e) => setAttach((m) => ({ ...m, [a.id]: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-neutral-900 px-3 py-2 text-sm text-white focus:outline-none">
                    <option value="">Every festival</option>
                    {festivals.map((f) => <option key={f.id} value={f.id}>{f.name} · {f.when}</option>)}
                  </select>
                </label>
              )}
              <div className="mt-4 flex gap-3">
                <button onClick={() => decide(a.id, "approve")} disabled={busy === a.id} className="rounded-xl bg-[#39FF14] px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-50">Approve</button>
                <button onClick={() => decide(a.id, "decline")} disabled={busy === a.id} className="rounded-xl border border-white/15 px-5 py-2.5 text-sm text-neutral-300 hover:bg-white/5 disabled:opacity-50">Decline</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {decided.length > 0 && (
        <>
          <h2 className="mb-3 mt-10 font-dm-mono text-xs uppercase tracking-widest text-neutral-600">Recently decided</h2>
          <ul className="space-y-2 text-sm text-neutral-400">
            {decided.map((a) => (
              <li key={a.id} className="rounded-xl border border-white/5 px-4 py-2">
                {a.name} · {a.role} · {a.festival ?? a.festival_typed ?? "any festival"} · {a.status}{a.decided_by ? ` by ${a.decided_by}` : ""}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-10 text-sm text-neutral-500">
        To take the tag away, or to let someone else approve (the Rescue Coordinator tag), use the tags in the admin user list.
      </p>
    </main>
  );
}

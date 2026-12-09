"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import LiveMap, { type MapPoint } from "@/app/components/festdash/LiveMap";
import { useWakeLock } from "@/utils/useWakeLock";

/**
 * Rescue dispatch console (owner, 2026-12-08) — for people with the First
 * Responder tag and admins. While this page is open the responder counts as
 * on duty (the poll renews it; closing the page ends it within 3 minutes),
 * which is what switches the Rescue button on for everyone else.
 */
type Row = {
  id: string; kind: string; note: string | null; phone: string | null; status: string;
  lat: number | null; lng: number | null; accuracy_m: number | null; location_fresh: boolean;
  location_updated_at: string | null; created_at: string; acknowledged_at: string | null;
  resolved_at: string | null; resolved_note: string | null; name: string; responder: string | null; mine: boolean;
  event: string | null;
};
type Scope = { general: boolean; events: string[] };
const KIND: Record<string, string> = { medical: "✚ Medical", safety: "🛡️ Unsafe", lost: "🧭 Lost", other: "❔ Other" };

function ago(iso: string, now: number) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ago`;
}

export default function RescueDispatchPage() {
  const [state, setState] = useState<"loading" | "ok" | "signedout" | "forbidden" | "offline">("loading");
  const [live, setLive] = useState<Row[]>([]);
  const [closed, setClosed] = useState<Row[]>([]);
  const [onDuty, setOnDuty] = useState(0);
  const [scope, setScope] = useState<Scope | null>(null);
  const [approver, setApprover] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [me, setMe] = useState<MapPoint | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [note, setNote] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const mePos = useRef<MapPoint | null>(null);
  const seen = useRef<Set<string>>(new Set());
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  useWakeLock(state === "ok");

  const poll = useCallback(async () => {
    try {
      const r = await fetch("/api/rescue/dispatch", {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify(mePos.current ?? {}),
      });
      if (r.status === 401) { setState("signedout"); return; }
      if (r.status === 403) { setState("forbidden"); return; }
      if (!r.ok) { setState("offline"); return; }
      const j = await r.json();
      const rows = (j.live ?? []) as Row[];
      // Buzz once for each request this console hasn't shown before.
      const fresh = rows.filter((x) => x.status === "open" && !seen.current.has(x.id));
      if (fresh.length) {
        try { navigator.vibrate?.([300, 150, 300]); } catch { /* not supported */ }
      }
      rows.forEach((x) => seen.current.add(x.id));
      setLive(rows); setClosed((j.closed ?? []) as Row[]); setOnDuty(j.onDuty ?? 0);
      setScope((j.scope as Scope) ?? null); setApprover(!!j.approver);
      setSelected((cur) => (cur && rows.some((x) => x.id === cur) ? cur : rows[0]?.id ?? null));
      setNow(Date.now());
      setState("ok");
    } catch { setState("offline"); }
  }, []);

  useEffect(() => {
    const first = setTimeout(poll, 0);
    const t = setInterval(poll, 8000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [poll]);

  // The responder's own position: shown to the person waiting, and used for the route.
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => { const p = { lat: pos.coords.latitude, lng: pos.coords.longitude }; mePos.current = p; setMe(p); },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  async function act(id: string, action: "acknowledge" | "resolve") {
    setBusy(true); setMsg("");
    const r = await fetch(`/api/rescue/${id}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...(action === "resolve" ? { note } : {}) }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) setMsg(j.error ?? "That didn't go through. Try again.");
    else if (action === "resolve") setNote("");
    await poll();
    setBusy(false);
  }

  const wrap = "mx-auto min-h-screen max-w-3xl px-5 py-10";
  if (state === "loading") return <main className={wrap}><p className="text-sm text-neutral-400">Loading dispatch…</p></main>;
  if (state === "signedout") return (
    <main className={wrap}>
      <h1 className="font-bebas text-4xl tracking-wide text-white">Rescue dispatch</h1>
      <p className="mt-3 text-sm text-neutral-400">Log in with your responder account.</p>
      <Link href="/login?next=/rescue/dispatch" className="mt-4 inline-block rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-black">Log in</Link>
    </main>
  );
  if (state === "forbidden") return (
    <main className={wrap}>
      <h1 className="font-bebas text-4xl tracking-wide text-white">Rescue dispatch</h1>
      <p className="mt-3 text-sm text-neutral-400">This console is for approved first responders.</p>
      <Link href="/rescue/respond" className="mt-4 block text-sm text-[#FF6B6B] underline underline-offset-4">Festival staff: sign up as a first responder</Link>
      <Link href="/rescue" className="mt-4 inline-block text-sm text-[#FF6B6B] underline underline-offset-4">Need help yourself? Go to Rescue</Link>
    </main>
  );

  const sel = live.find((x) => x.id === selected) ?? null;
  const selPoint = sel && sel.lat != null && sel.lng != null ? { lat: sel.lat, lng: sel.lng } : null;

  return (
    <main className={wrap}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-bebas text-4xl tracking-wide text-white">Rescue dispatch</h1>
        <span className={`rounded-full border px-3 py-1.5 font-dm-mono text-xs ${state === "offline" ? "border-red-500/40 bg-red-500/10 text-red-300" : "border-green-500/30 bg-green-500/10 text-green-400"}`}>
          {state === "offline" ? "Connection lost. Retrying…" : `On duty · ${onDuty} responder${onDuty === 1 ? "" : "s"} signed in`}
        </span>
      </div>
      <p className="mb-6 text-sm text-neutral-400">
        You are on duty while this page is open, and the Rescue button is live for everyone. Close it and you go off duty within three minutes.
        {!me && " Allow location so the person waiting can see you coming."}
      </p>
      {scope && (
        <p className="mb-6 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-neutral-300">
          {scope.general
            ? "You see requests from every festival, and from people who aren't checked in anywhere."
            : `You see requests from people checked in at: ${scope.events.join(", ")}.`}
          {approver && <> <Link href="/rescue/approvals" className="text-[#FF6B6B] underline underline-offset-4">Review responder applications</Link></>}
        </p>
      )}
      {msg && <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{msg}</p>}

      {live.length === 0 ? (
        <p className="rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-10 text-center text-sm text-neutral-500">No open requests. New ones appear here within a few seconds.</p>
      ) : (
        <div className="space-y-3">
          {live.map((r) => (
            <button key={r.id} type="button" onClick={() => setSelected(r.id)}
              className={`block w-full rounded-2xl border p-4 text-left transition ${r.id === selected ? "border-[#FF6B6B] bg-[#FF6B6B]/10" : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-white">{KIND[r.kind] ?? r.kind} · {r.name}{r.event ? <span className="font-normal text-neutral-400"> · {r.event}</span> : null}</span>
                <span className={`rounded-full px-2 py-0.5 font-dm-mono text-[11px] ${r.status === "open" ? "bg-red-500/20 text-red-300" : "bg-green-500/20 text-green-300"}`}>
                  {r.status === "open" ? `Unanswered · ${ago(r.created_at, now)}` : `${r.mine ? "You" : r.responder ?? "Taken"} responding`}
                </span>
              </div>
              {r.note && <p className="mt-1 text-sm text-neutral-300">&ldquo;{r.note}&rdquo;</p>}
            </button>
          ))}
        </div>
      )}

      {sel && (
        <section className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <h2 className="font-bebas text-2xl tracking-wide text-white">{sel.name}</h2>
          <p className="mt-1 font-dm-mono text-xs text-neutral-500">
            {KIND[sel.kind] ?? sel.kind}{sel.event ? ` · ${sel.event}` : " · not checked in to a festival"} · sent {ago(sel.created_at, now)}
            {sel.location_updated_at ? ` · location ${ago(sel.location_updated_at, now)}${sel.location_fresh ? "" : " (stale)"}` : " · no location"}
            {sel.accuracy_m != null ? ` · within about ${Math.round(sel.accuracy_m)} m` : ""}
          </p>
          {sel.phone && <a href={`tel:${sel.phone}`} className="mt-3 inline-block rounded-xl border border-white/15 px-4 py-2 text-sm text-white hover:bg-white/5">📞 Call {sel.phone}</a>}
          {selPoint && mapboxToken ? (
            <div className="mt-4 overflow-hidden rounded-2xl border border-white/10">
              <LiveMap token={mapboxToken} customer={selPoint} me={me} height={320} className="" route={me ? { from: me, to: selPoint } : null} />
            </div>
          ) : selPoint ? (
            <a className="mt-4 block text-sm text-[#7DD3FC] underline underline-offset-4" target="_blank" rel="noopener noreferrer"
              href={`https://www.google.com/maps/search/?api=1&query=${selPoint.lat},${selPoint.lng}`}>
              Open {selPoint.lat.toFixed(5)}, {selPoint.lng.toFixed(5)} in Maps
            </a>
          ) : (
            <p className="mt-4 text-sm text-yellow-300">No GPS from this person. Go by their description{sel.phone ? " or call them" : ""}.</p>
          )}
          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            {sel.status === "open" && (
              <button onClick={() => act(sel.id, "acknowledge")} disabled={busy} className="flex-1 rounded-xl bg-[#FF6B6B] px-5 py-3 font-semibold text-black disabled:opacity-50">I&apos;m responding</button>
            )}
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Outcome note (optional)"
              className="flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-neutral-600 focus:outline-none" />
            <button onClick={() => act(sel.id, "resolve")} disabled={busy} className="rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-white hover:bg-white/5 disabled:opacity-50">Mark resolved</button>
          </div>
        </section>
      )}

      {closed.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 font-dm-mono text-xs uppercase tracking-widest text-neutral-600">Recently closed</h2>
          <ul className="space-y-2 text-sm text-neutral-400">
            {closed.map((r) => (
              <li key={r.id} className="rounded-xl border border-white/5 px-4 py-2">
                {KIND[r.kind] ?? r.kind} · {r.name} · {r.status}{r.responder ? ` by ${r.responder}` : ""}{r.resolved_at ? ` · ${ago(r.resolved_at, now)}` : ""}
                {r.resolved_note ? <span className="block text-xs text-neutral-500">{r.resolved_note}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

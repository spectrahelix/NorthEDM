"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

/**
 * Festival check-in (owner, 2026-12-08). The home-page card lists events
 * running now and lets a signed-in person check in to the one they're at;
 * `CheckInButton` is the same action for one event (the festival page).
 * Checking in is what ties someone to that festival's vendors and its Rescue
 * response team. One live check-in per person: /api/checkin.
 */
type Card = { id: string; name: string; when: string; where: string; here: number; since?: string };
type Info = { signedIn: boolean; current: Card | null; onNow: Card[]; upcoming: Card[] };

function useCheckin() {
  const [info, setInfo] = useState<Info | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setInfo(await (await fetch("/api/checkin", { cache: "no-store" })).json()); } catch { /* keep the last state */ }
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  const act = useCallback(async (eventId: string | null) => {
    setBusy(true); setError("");
    try {
      const r = eventId
        ? await fetch("/api/checkin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId }) })
        : await fetch("/api/checkin", { method: "DELETE" });
      if (!r.ok) setError((await r.json().catch(() => ({}))).error ?? "That didn't go through. Try again.");
      await load();
    } catch { setError("No connection. Try again."); }
    setBusy(false);
  }, [load]);
  return { info, busy, error, act };
}

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"} checked in`;

/** One event's check-in button, for the festival page. */
export function CheckInButton({ eventId, next }: { eventId: string; next: string }) {
  const { info, busy, error, act } = useCheckin();
  if (!info) return <span className="inline-block rounded-2xl border border-white/10 px-6 py-3 text-sm text-neutral-500">Loading…</span>;
  const here = info.current?.id === eventId;
  const open = info.onNow.some((e) => e.id === eventId) || here;
  return (
    <span className="inline-flex flex-col gap-2">
      {!info.signedIn ? (
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="rounded-2xl bg-[#39FF14] px-6 py-3 text-center font-semibold text-black">Log in to check in</Link>
      ) : here ? (
        <button type="button" onClick={() => act(null)} disabled={busy} className="rounded-2xl border border-[#39FF14]/50 bg-[#39FF14]/10 px-6 py-3 font-semibold text-[#39FF14] disabled:opacity-50">
          ✓ You&apos;re checked in · Check out
        </button>
      ) : open ? (
        <button type="button" onClick={() => act(eventId)} disabled={busy} className="rounded-2xl bg-[#39FF14] px-6 py-3 font-semibold text-black disabled:opacity-50">
          {busy ? "Checking in…" : "I'm here: check in"}
        </button>
      ) : (
        <span className="rounded-2xl border border-white/10 px-6 py-3 text-sm text-neutral-400">Check-in opens the day before it starts</span>
      )}
      {error && <span className="text-sm text-red-300">{error}</span>}
    </span>
  );
}

/** The home-page card. */
export function FestCheckIn() {
  const { info, busy, error, act } = useCheckin();
  const [all, setAll] = useState(false);
  if (!info) return null;
  const { current, onNow, upcoming, signedIn } = info;
  const list = all ? onNow : onNow.slice(0, 5);

  return (
    <section className="mx-auto max-w-6xl px-6 pb-6">
      <div className="rounded-[2rem] border border-[#7DD3FC]/25 bg-[#7DD3FC]/[0.04] p-6 sm:p-8">
        <p className="font-dm-mono text-xs uppercase tracking-[0.3em] text-[#7DD3FC]">Check in</p>
        <h2 className="mt-2 font-bebas text-3xl tracking-wide sm:text-4xl">
          {current ? `You're at ${current.name}` : "At a festival or show right now?"}
        </h2>

        {current ? (
          <>
            <p className="mt-2 text-sm text-neutral-300">
              {[current.where, current.when, people(current.here)].filter(Boolean).join(" · ")}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href={`/fest/${current.id}`} className="rounded-2xl bg-[#7DD3FC] px-5 py-3 text-sm font-semibold text-black transition hover:opacity-90">Festival page</Link>
              <Link href="/festeats/order" className="rounded-2xl border border-orange-500/40 px-5 py-3 text-sm font-semibold text-orange-300 transition hover:bg-orange-500/10">Food: FestEats</Link>
              <Link href="/festdash/order" className="rounded-2xl border border-orange-500/40 px-5 py-3 text-sm font-semibold text-orange-300 transition hover:bg-orange-500/10">Goods: FestDash</Link>
              <Link href="/rescue" className="rounded-2xl border border-red-500/40 px-5 py-3 text-sm font-semibold text-red-200 transition hover:bg-red-500/10">🆘 Rescue</Link>
              <button type="button" onClick={() => act(null)} disabled={busy} className="rounded-2xl border border-white/15 px-5 py-3 text-sm text-neutral-300 transition hover:bg-white/5 disabled:opacity-50">Check out</button>
            </div>
          </>
        ) : onNow.length > 0 ? (
          <>
            <p className="mt-2 max-w-2xl text-sm text-neutral-300">
              Check in to where you are. It connects you with that event&apos;s vendors and, if you ever need it, its Rescue response team.
            </p>
            <ul className="mt-5 divide-y divide-white/5 rounded-2xl border border-white/10 bg-neutral-950/50">
              {list.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <Link href={`/fest/${e.id}`} className="min-w-0 flex-1 hover:opacity-80">
                    <span className="block truncate font-semibold text-white">{e.name}</span>
                    <span className="block truncate text-xs text-neutral-500">{[e.where, e.when, e.here ? people(e.here) : ""].filter(Boolean).join(" · ")}</span>
                  </Link>
                  {signedIn ? (
                    <button type="button" onClick={() => act(e.id)} disabled={busy} className="shrink-0 rounded-xl bg-[#7DD3FC] px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">I&apos;m here</button>
                  ) : (
                    <Link href="/login?next=/" className="shrink-0 rounded-xl border border-white/15 px-4 py-2 text-sm text-neutral-200">Log in to check in</Link>
                  )}
                </li>
              ))}
            </ul>
            {onNow.length > list.length && (
              <button type="button" onClick={() => setAll(true)} className="mt-3 text-sm text-[#7DD3FC] underline underline-offset-4">Show all {onNow.length} events on now</button>
            )}
          </>
        ) : (
          <p className="mt-2 text-sm text-neutral-300">
            Nothing on the calendar is running right now. When an event is on, you can check in here to connect with its vendors and its Rescue response team.
          </p>
        )}

        {!current && upcoming.length > 0 && (
          <p className="mt-5 text-sm text-neutral-400">
            Coming up:{" "}
            {upcoming.map((e, i) => (
              <span key={e.id}>
                {i > 0 && ", "}
                <Link href={`/fest/${e.id}`} className="text-neutral-200 underline underline-offset-4 hover:text-white">{e.name}</Link> ({e.when})
              </span>
            ))}
          </p>
        )}
        {error && <p className="mt-4 text-sm text-red-300">{error}</p>}
        <p className="mt-5 border-t border-white/5 pt-4 text-sm text-neutral-400">
          Run a festival? <Link href="/fest/add" className="text-[#7DD3FC] underline underline-offset-4">Add it to NorthEDM</Link>, free.
        </p>
      </div>
    </section>
  );
}

"use client";
import { useEffect, useState } from "react";
import { DAY_LABELS, type DayHours, type OpenHours } from "@/utils/shopHours";

/**
 * The shop's open/closed switch and opening hours for FestDash orders
 * (`/api/vendor/hours`). Open any time is the default.
 */
const DEFAULT_DAY = { open: "09:00", close: "22:00" };

export function ShopHoursCard() {
  const [loaded, setLoaded] = useState(false);
  const [accepting, setAccepting] = useState(true);
  const [useHours, setUseHours] = useState(false);
  const [days, setDays] = useState<DayHours[]>(() => Array(7).fill(DEFAULT_DAY));
  const [tz, setTz] = useState("America/New_York");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/vendor/hours").then((r) => (r.ok ? r.json() : null)).then((j: { accepting_orders: boolean; open_hours: OpenHours | null; state: { note: string } } | null) => {
      if (!j) return;
      setAccepting(j.accepting_orders);
      setUseHours(!!j.open_hours);
      if (j.open_hours) { setDays(j.open_hours.days); setTz(j.open_hours.tz); }
      else setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York");
      setNote(j.state.note);
      setLoaded(true);
    }).catch(() => {});
  }, []);

  if (!loaded) return null;

  async function save(next?: { accepting?: boolean }) {
    const acc = next?.accepting ?? accepting;
    setBusy(true); setMsg("");
    const r = await fetch("/api/vendor/hours", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accepting_orders: acc, open_hours: useHours ? { tz, days } : null }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg(j.error ?? "Not saved. Try again."); return; }
    setAccepting(acc); setNote(j.state?.note ?? ""); setMsg("Saved.");
  }
  const setDay = (i: number, d: DayHours) => { setMsg(""); setDays((list) => list.map((x, k) => (k === i ? d : x))); };

  return (
    <section className="mb-6 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Shop hours</p>
          <p className="mt-1 text-sm text-neutral-300">
            {accepting ? <span className="text-[#39FF14]">Taking orders</span> : <span className="text-[#FF5C3A]">Closed — not taking orders</span>}
            {accepting && note ? <span className="text-neutral-500"> · {note}</span> : null}
          </p>
        </div>
        <button type="button" disabled={busy} onClick={() => save({ accepting: !accepting })}
          className={`rounded-xl px-5 py-2.5 text-sm font-semibold text-black transition hover:opacity-90 disabled:opacity-50 ${accepting ? "bg-[#FF5C3A]" : "bg-[#39FF14]"}`}>
          {accepting ? "Close shop now" : "Open shop now"}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {[{ v: false, label: "Open any time" }, { v: true, label: "Set my hours" }].map((o) => (
          <button key={o.label} type="button" onClick={() => { setMsg(""); setUseHours(o.v); }}
            className={`rounded-full border px-4 py-1.5 text-sm transition ${useHours === o.v ? "border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF]" : "border-white/15 text-neutral-400 hover:text-white"}`}>
            {o.label}
          </button>
        ))}
      </div>
      {!useHours ? (
        <p className="mt-3 text-sm text-neutral-500">Customers can order whenever you&apos;re switched on. You still accept or decline each order.</p>
      ) : (
        <div className="mt-3 space-y-2">
          {DAY_LABELS.map((label, i) => (
            <div key={label} className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex w-32 items-center gap-2 text-neutral-200">
                <input type="checkbox" className="h-4 w-4 accent-[#39FF14]" checked={!!days[i]} onChange={(e) => setDay(i, e.target.checked ? DEFAULT_DAY : null)} />
                {label}
              </label>
              {days[i] ? (
                <>
                  <input type="time" aria-label={`${label} opens`} value={days[i]!.open} onChange={(e) => setDay(i, { ...days[i]!, open: e.target.value })}
                    className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-neutral-100" />
                  <span className="text-neutral-500">to</span>
                  <input type="time" aria-label={`${label} closes`} value={days[i]!.close} onChange={(e) => setDay(i, { ...days[i]!, close: e.target.value })}
                    className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-neutral-100" />
                </>
              ) : <span className="text-neutral-600">Closed</span>}
            </div>
          ))}
          <p className="text-xs text-neutral-500">Times are in {tz.replace(/_/g, " ")}. A closing time earlier than the opening time runs past midnight (6:00 PM to 2:00 AM).</p>
        </div>
      )}

      <div className="mt-4 flex items-center gap-3">
        <button type="button" disabled={busy} onClick={() => save()} className="rounded-xl border border-[#39FF14]/50 px-5 py-2 text-sm font-medium text-[#39FF14] transition hover:bg-[#39FF14]/10 disabled:opacity-50">
          {busy ? "Saving…" : "Save hours"}
        </button>
        {msg && <p className="text-sm text-neutral-300">{msg}</p>}
      </div>
    </section>
  );
}

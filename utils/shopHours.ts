/**
 * Shop hours — the one rule for "is this shop taking FestDash orders right
 * now" (owner, 2026-12-10). Pure and client-safe.
 *
 *  - `accepting_orders` false  → closed, whatever the hours say (the switch).
 *  - `open_hours` null         → open any time (the default: the shop never stops).
 *  - otherwise one window per weekday, in the shop's own time zone. A window
 *    whose close is earlier than its open runs past midnight (18:00–02:00);
 *    open === close means all day.
 */
export type DayHours = { open: string; close: string } | null;
export type OpenHours = { tz: string; days: DayHours[] }; // days[0] = Sunday
export type OpenState = { open: boolean; note: string };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const DAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function validZone(tz: string): boolean {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

/** A stored or submitted value → clean hours, or null when it isn't usable. */
export function parseOpenHours(v: unknown): OpenHours | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { tz?: unknown; days?: unknown };
  if (typeof o.tz !== "string" || !validZone(o.tz) || !Array.isArray(o.days) || o.days.length !== 7) return null;
  const days: DayHours[] = [];
  for (const d of o.days) {
    if (d == null) { days.push(null); continue; }
    const w = d as { open?: unknown; close?: unknown };
    if (typeof w.open !== "string" || typeof w.close !== "string" || !HHMM.test(w.open) || !HHMM.test(w.close)) return null;
    days.push({ open: w.open, close: w.close });
  }
  return { tz: o.tz, days };
}

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
function clock(t: string): string {
  const h = Number(t.slice(0, 2)), m = t.slice(3, 5);
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? "AM" : "PM"}`;
}

/** Weekday (0 = Sunday) and minutes past midnight, in the shop's zone. */
function localNow(tz: string, now: Date): { day: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { day: Math.max(0, DAY_NAMES.indexOf(get("weekday"))), minute: Number(get("hour")) * 60 + Number(get("minute")) };
}

export function shopOpenState(shop: { accepting_orders?: boolean | null; open_hours?: unknown } | null | undefined, now: Date = new Date()): OpenState {
  if (shop?.accepting_orders === false) return { open: false, note: "Not taking orders right now" };
  const hours = parseOpenHours(shop?.open_hours);
  if (!hours) return { open: true, note: "" };

  const { day, minute } = localNow(hours.tz, now);
  const today = hours.days[day];
  const yesterday = hours.days[(day + 6) % 7];
  // Still inside yesterday's window that ran past midnight.
  if (yesterday && mins(yesterday.close) < mins(yesterday.open) && minute < mins(yesterday.close)) {
    return { open: true, note: `Open until ${clock(yesterday.close)}` };
  }
  if (today) {
    const o = mins(today.open), c = mins(today.close);
    if (o === c) return { open: true, note: "Open all day" };
    if (o < c ? minute >= o && minute < c : minute >= o) return { open: true, note: `Open until ${clock(today.close)}` };
  }
  // Closed: say when it opens next (within a week).
  for (let k = 0; k <= 7; k++) {
    const d = (day + k) % 7;
    const w = hours.days[d];
    if (!w || (k === 0 && mins(w.open) <= minute)) continue;
    const when = k === 0 ? "" : k === 1 ? "tomorrow " : `${DAY_NAMES[d]} `;
    return { open: false, note: `Closed · opens ${when}${clock(w.open)}` };
  }
  return { open: false, note: "Closed" };
}

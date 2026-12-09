import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Festival check-in (owner, 2026-12-08). Server-only. A "festival" is any
 * approved `local_events` row, so whatever the events pipeline or the owner
 * adds can be checked into. `event_checkins` is service-role only;
 * /api/checkin is the access rule. A check-in is what ties a person to an
 * event's vendors, its Rescue responders, and whatever is linked next
 * (artists, schedules), so keep new links keyed on the event id.
 */
export type FestEvent = {
  id: string; name: string; venue: string | null; city: string | null; region: string | null;
  start_date: string; end_date: string | null; lat: number | null; lng: number | null;
  featured: boolean | null; source: string | null;
};
export const EVENT_COLS = "id, name, venue, city, region, start_date, end_date, lat, lng, featured, source";
export const CHECKIN_ROLES = ["attendee", "vendor", "artist", "staff", "responder"] as const;
export type CheckinRole = (typeof CHECKIN_ROLES)[number];

/** Dates are local to the event; a day either side absorbs time zones and late nights. */
function day(offset: number): string {
  return new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
}
const lastDay = (e: Pick<FestEvent, "start_date" | "end_date">) => e.end_date ?? e.start_date;

/** Multi-day, featured, or hand-added: the things people travel to. Listed first. */
export function isFestival(e: FestEvent): boolean {
  return e.featured === true || e.source === "seed" || e.source === "manual" || lastDay(e) > e.start_date;
}
export function isOnNow(e: Pick<FestEvent, "start_date" | "end_date">): boolean {
  return e.start_date <= day(1) && lastDay(e) >= day(-1);
}
const festivalsFirst = (a: FestEvent, b: FestEvent) =>
  Number(isFestival(b)) - Number(isFestival(a)) || a.start_date.localeCompare(b.start_date) || a.name.localeCompare(b.name);

/** Events a person could be standing at right now. */
export async function eventsOnNow(admin: SupabaseClient): Promise<FestEvent[]> {
  const { data } = await admin.from("local_events").select(EVENT_COLS)
    .eq("status", "approved").lte("start_date", day(1))
    .or(`end_date.gte.${day(-1)},and(end_date.is.null,start_date.gte.${day(-1)})`)
    .limit(200);
  return ((data ?? []) as FestEvent[]).sort(festivalsFirst);
}

/** Festivals that haven't started: for "coming up" and for responders registering ahead. */
export async function upcomingFestivals(admin: SupabaseClient, limit = 40): Promise<FestEvent[]> {
  const { data } = await admin.from("local_events").select(EVENT_COLS)
    .eq("status", "approved").gt("start_date", day(1)).order("start_date").limit(400);
  return ((data ?? []) as FestEvent[]).filter(isFestival).slice(0, limit);
}

export async function eventById(admin: SupabaseClient, id: string): Promise<FestEvent | null> {
  const { data } = await admin.from("local_events").select(EVENT_COLS).eq("id", id).eq("status", "approved").maybeSingle();
  return (data as FestEvent | null) ?? null;
}

/** The event a person is checked in to now. A check-in ends by itself once the event is over. */
export async function activeCheckin(admin: SupabaseClient, userId: string): Promise<{ event: FestEvent; role: string; since: string } | null> {
  const { data } = await admin.from("event_checkins")
    .select(`id, role, checked_in_at, event:local_events(${EVENT_COLS}, status)`)
    .eq("user_id", userId).is("checked_out_at", null).maybeSingle();
  if (!data) return null;
  const event = (Array.isArray(data.event) ? data.event[0] : data.event) as (FestEvent & { status: string }) | null;
  if (!event || event.status !== "approved" || !isOnNow(event)) {
    await admin.from("event_checkins").update({ checked_out_at: new Date().toISOString() }).eq("id", data.id);
    return null;
  }
  return { event, role: data.role as string, since: data.checked_in_at as string };
}

export async function checkOut(admin: SupabaseClient, userId: string): Promise<void> {
  await admin.from("event_checkins").update({ checked_out_at: new Date().toISOString() })
    .eq("user_id", userId).is("checked_out_at", null);
}

export async function checkIn(admin: SupabaseClient, userId: string, eventId: string, role: CheckinRole = "attendee"): Promise<{ event?: FestEvent; error?: string }> {
  const event = await eventById(admin, eventId);
  if (!event) return { error: "That event isn't listed." };
  if (!isOnNow(event)) return { error: "You can check in from the day before an event starts until the day after it ends." };
  await checkOut(admin, userId);
  const { error } = await admin.from("event_checkins").insert({ user_id: userId, event_id: eventId, role });
  // A double tap races its twin to the unique index; the twin's row is the check-in.
  if (error && error.code !== "23505") return { error: "Couldn't check you in. Try again." };
  return { event };
}

/** How many people are checked in, per event. Counts only: never who. */
export async function checkinCounts(admin: SupabaseClient, eventIds: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!eventIds.length) return counts;
  const { data } = await admin.from("event_checkins").select("event_id").in("event_id", eventIds).is("checked_out_at", null);
  for (const r of data ?? []) counts.set(r.event_id as string, (counts.get(r.event_id as string) ?? 0) + 1);
  return counts;
}

export function eventWhen(e: Pick<FestEvent, "start_date" | "end_date">): string {
  const f = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return lastDay(e) > e.start_date ? `${f(e.start_date)} – ${f(lastDay(e))}` : f(e.start_date);
}
export function eventWhere(e: Pick<FestEvent, "venue" | "city" | "region">): string {
  return [e.venue, [e.city, e.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
}

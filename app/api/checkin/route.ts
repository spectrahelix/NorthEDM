import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { serviceClient } from "@/utils/coordinator";
import { activeCheckin, checkIn, checkOut, checkinCounts, eventsOnNow, upcomingFestivals, eventWhen, eventWhere, type FestEvent } from "@/utils/checkin";

/**
 * Festival check-in (owner, 2026-12-08).
 * GET     events running now (with how many people are checked in), the next
 *         few festivals, and the caller's own check-in.
 * POST    { eventId } check in. Signed-in accounts; one live check-in each.
 * DELETE  check out.
 * Counts only leave the server: never who is checked in.
 */
const card = (e: FestEvent, here = 0) => ({ id: e.id, name: e.name, when: eventWhen(e), where: eventWhere(e), here });

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const admin = serviceClient();
  const [onNow, upcoming, current] = await Promise.all([
    eventsOnNow(admin),
    upcomingFestivals(admin, 4),
    user ? activeCheckin(admin, user.id) : Promise.resolve(null),
  ]);
  const shown = onNow.slice(0, 30);
  const counts = await checkinCounts(admin, [...new Set([...shown.map((e) => e.id), ...(current ? [current.event.id] : [])])]);
  return NextResponse.json({
    signedIn: !!user,
    current: current ? { ...card(current.event, counts.get(current.event.id) ?? 0), since: current.since } : null,
    onNow: shown.map((e) => card(e, counts.get(e.id) ?? 0)),
    upcoming: upcoming.map((e) => card(e)),
  });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Log in to check in." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const eventId = String(body.eventId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return NextResponse.json({ error: "Choose an event." }, { status: 400 });
  const { event, error } = await checkIn(serviceClient(), user.id, eventId);
  if (error || !event) return NextResponse.json({ error: error ?? "Couldn't check you in." }, { status: 400 });
  return NextResponse.json({ ok: true, event: card(event) });
}

export async function DELETE() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await checkOut(serviceClient(), user.id);
  return NextResponse.json({ ok: true });
}

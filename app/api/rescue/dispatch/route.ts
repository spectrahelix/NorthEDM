import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { serviceClient } from "@/utils/coordinator";
import { FRESH_MS, LIVE_STATUSES, ON_DUTY_MS, canApproveResponders, canSee, onDutyCount, responderScope, validPoint } from "@/utils/rescue";

/**
 * The responder console's poll. POST { lat?, lng? }:
 *   - marks the caller on duty for the next ON_DUTY_MS (the console calls
 *     this every few seconds, so closing it takes them off duty);
 *   - stores their position so the person waiting can see them coming;
 *   - returns the live requests this responder is shown (their festivals',
 *     or all of them for a general responder) and the last few closed ones.
 * Responders only. The requester's phone is returned here and nowhere else.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = serviceClient();
  const scope = await responderScope(admin, user.id);
  if (!scope.responder) return NextResponse.json({ error: "Responders only." }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const point = validPoint(body.lat, body.lng);
  const now = Date.now();
  await admin.from("rescue_responders").upsert({
    user_id: user.id,
    on_duty_until: new Date(now + ON_DUTY_MS).toISOString(),
    ...(point ? { lat: point.lat, lng: point.lng, location_updated_at: new Date(now).toISOString() } : {}),
  }, { onConflict: "user_id" });

  const cols = "id, user_id, event_id, kind, note, callback_phone, lat, lng, accuracy_m, location_updated_at, status, responder_id, acknowledged_at, resolved_at, resolved_note, created_at";
  const [{ data: allLive }, { data: allClosed }, onDuty, approver] = await Promise.all([
    admin.from("rescue_requests").select(cols).in("status", LIVE_STATUSES).order("created_at", { ascending: true }),
    admin.from("rescue_requests").select(cols).in("status", ["resolved", "cancelled"]).order("resolved_at", { ascending: false }).limit(40),
    onDutyCount(admin),
    canApproveResponders(admin, user.id),
  ]);
  const liveRows = (allLive ?? []).filter((r) => canSee(scope, r.event_id as string | null));
  const closedRows = (allClosed ?? []).filter((r) => canSee(scope, r.event_id as string | null)).slice(0, 10);
  const rows = [...liveRows, ...closedRows];
  const eventIds = [...new Set([...scope.eventIds, ...rows.map((r) => r.event_id as string | null).filter(Boolean)])] as string[];
  const { data: evs } = eventIds.length
    ? await admin.from("local_events").select("id, name").in("id", eventIds)
    : { data: [] as { id: string; name: string }[] };
  const eventName = new Map((evs ?? []).map((e) => [e.id as string, e.name as string]));
  const ids = [...new Set(rows.flatMap((r) => [r.user_id, r.responder_id]).filter(Boolean))] as string[];
  const { data: profs } = ids.length
    ? await admin.from("user_profiles").select("id, display_name").in("id", ids)
    : { data: [] as { id: string; display_name: string | null }[] };
  const nameOf = new Map((profs ?? []).map((p) => [p.id, p.display_name || "Member"]));
  const shape = (r: (typeof rows)[number]) => ({
    id: r.id, kind: r.kind, note: r.note, phone: r.callback_phone, status: r.status,
    event: r.event_id ? eventName.get(r.event_id as string) ?? null : null,
    lat: r.lat, lng: r.lng, accuracy_m: r.accuracy_m,
    location_fresh: !!r.location_updated_at && now - new Date(r.location_updated_at as string).getTime() < FRESH_MS,
    location_updated_at: r.location_updated_at, created_at: r.created_at,
    acknowledged_at: r.acknowledged_at, resolved_at: r.resolved_at, resolved_note: r.resolved_note,
    name: nameOf.get(r.user_id as string) ?? "Member",
    responder: r.responder_id ? nameOf.get(r.responder_id as string) ?? "A responder" : null,
    mine: r.responder_id === user.id,
  });
  return NextResponse.json({
    onDuty, live: liveRows.map(shape), closed: closedRows.map(shape),
    // What this console is showing: every festival, or the ones this responder is registered to.
    scope: { general: scope.general, events: scope.eventIds.map((id) => eventName.get(id) ?? "A festival") },
    approver,
  });
}

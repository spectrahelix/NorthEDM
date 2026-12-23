import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { serviceClient } from "@/utils/coordinator";
import { notifyRescueRequest } from "@/utils/alerts";
import { emailUser, userEmailById } from "@/utils/notifyEmail";
import { activeCheckin, eventsOnNow } from "@/utils/checkin";
import { FRESH_MS, KIND_LABEL, LIVE_STATUSES, RESCUE_KINDS, isResponder, onDutyCountFor, responderIdsFor, validPoint, type RescueKind } from "@/utils/rescue";

/**
 * A request belongs to the festival its sender is checked in to, and goes to
 * that festival's responders (utils/rescue.ts has the rule).
 *
 * GET   what the rescue page needs: is anyone on duty, the caller's live
 *       request (with the responder's name and position once one has taken
 *       it), and whether the caller is a responder.
 * POST  { kind, note?, phone?, lat?, lng?, accuracy? } send a request. Signed-in
 *       accounts only, one live request each. Deliberately NOT behind
 *       shieldForm: its timing trap refuses anything sent within 2.5 seconds,
 *       which is exactly how an emergency button is used.
 */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const admin = serviceClient();
  if (!user) {
    return NextResponse.json({ signedIn: false, onDuty: await onDutyCountFor(admin, null), active: null, isResponder: false, event: null, events: [] });
  }

  const [checkin, onNow] = await Promise.all([activeCheckin(admin, user.id), eventsOnNow(admin)]);
  const eventId = checkin?.event.id ?? null;
  const onDuty = await onDutyCountFor(admin, eventId);
  const [{ data: req }, responder] = await Promise.all([
    admin.from("rescue_requests")
      .select("id, kind, note, status, lat, lng, created_at, acknowledged_at, responder_id")
      .eq("user_id", user.id).in("status", LIVE_STATUSES).maybeSingle(),
    isResponder(admin, user.id),
  ]);
  let responderInfo: { name: string; lat: number | null; lng: number | null } | null = null;
  if (req?.responder_id) {
    const [{ data: prof }, { data: pos }] = await Promise.all([
      admin.from("user_profiles").select("display_name").eq("id", req.responder_id).maybeSingle(),
      admin.from("rescue_responders").select("lat, lng, location_updated_at").eq("user_id", req.responder_id).maybeSingle(),
    ]);
    const fresh = !!pos?.location_updated_at && Date.now() - new Date(pos.location_updated_at as string).getTime() < FRESH_MS;
    responderInfo = { name: (prof?.display_name as string) || "A responder", lat: fresh ? (pos!.lat as number) : null, lng: fresh ? (pos!.lng as number) : null };
  }
  return NextResponse.json({
    signedIn: true, onDuty, isResponder: responder,
    event: checkin ? { id: checkin.event.id, name: checkin.event.name } : null,
    // Events running now, so someone who hasn't checked in can say where they are.
    events: onNow.slice(0, 30).map((e) => ({ id: e.id, name: e.name, city: e.city })),
    active: req ? { id: req.id, kind: req.kind, note: req.note, status: req.status, lat: req.lat, lng: req.lng, created_at: req.created_at, acknowledged_at: req.acknowledged_at, responder: responderInfo } : null,
  });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Log in to send a rescue request. If this is life-threatening, call 911." }, { status: 401 });
  const admin = serviceClient();

  const body = await req.json().catch(() => ({}));
  const kind = RESCUE_KINDS.includes(body.kind) ? (body.kind as RescueKind) : null;
  if (!kind) return NextResponse.json({ error: "Choose what kind of help you need." }, { status: 400 });
  const note = String(body.note ?? "").trim().slice(0, 500) || null;
  const phone = String(body.phone ?? "").trim().slice(0, 30) || null;
  const point = validPoint(body.lat, body.lng);
  if (!point && !note) return NextResponse.json({ error: "We couldn't get your location. Describe where you are so a responder can find you." }, { status: 400 });

  // Already have a live request? Return it rather than making a second.
  const { data: existing } = await admin.from("rescue_requests").select("id").eq("user_id", user.id).in("status", LIVE_STATUSES).maybeSingle();
  if (existing) return NextResponse.json({ ok: true, id: existing.id, existing: true });

  // The festival this belongs to: where the sender is checked in.
  const checkin = await activeCheckin(admin, user.id);
  const eventId = checkin?.event.id ?? null;

  // Never accept a request nobody will see.
  if ((await onDutyCountFor(admin, eventId)) === 0) {
    return NextResponse.json({ error: "No response team is on duty right now. Call 911, or find festival staff." }, { status: 503 });
  }

  const now = new Date().toISOString();
  const accuracy = Number(body.accuracy);
  const { data: created, error } = await admin.from("rescue_requests").insert({
    user_id: user.id, kind, note, callback_phone: phone, event_id: eventId,
    lat: point?.lat ?? null, lng: point?.lng ?? null,
    accuracy_m: point && Number.isFinite(accuracy) ? accuracy : null,
    location_updated_at: point ? now : null,
  }).select("id").single();
  if (error) {
    // The unique index caught a double tap: hand back the first request.
    if (error.code === "23505") {
      const { data: again } = await admin.from("rescue_requests").select("id").eq("user_id", user.id).in("status", LIVE_STATUSES).maybeSingle();
      if (again) return NextResponse.json({ ok: true, id: again.id, existing: true });
    }
    return NextResponse.json({ error: "Couldn't send the request. Call 911 if this is life-threatening." }, { status: 500 });
  }

  const { data: prof } = await admin.from("user_profiles").select("display_name").eq("id", user.id).maybeSingle();
  const who = (prof?.display_name as string) || "A member";
  const at = checkin ? ` at ${checkin.event.name}` : "";
  const message = `RESCUE${at}: ${KIND_LABEL[kind]} — ${who}${note ? `: "${note.slice(0, 140)}"` : ""}`;
  // Tell everyone who can see it: the bell for all of them, and an email to
  // the festival's own responders (the owner is told by notifyRescueRequest).
  const ids = await responderIdsFor(admin, eventId);
  const emails = (await Promise.all(ids.slice(0, 60).map((id) => userEmailById(admin, id)))).filter(Boolean) as string[];
  await Promise.allSettled([
    ids.length ? admin.from("notifications").insert(ids.map((id) => ({ user_id: id, type: "rescue_request", message, link: "/rescue/dispatch" }))) : Promise.resolve(),
    notifyRescueRequest({ title: `Rescue${at}: ${KIND_LABEL[kind]}`, message: `${who}${note ? ` — ${note.slice(0, 140)}` : ""}` }),
    ...emails.map((to) => emailUser(to, `🆘 Rescue request${at}: ${KIND_LABEL[kind]}`, {
      heading: `Rescue request${at}`,
      intro: `${who} needs help: ${KIND_LABEL[kind]}.${note ? ` They wrote: "${note.slice(0, 300)}"` : ""} Open the dispatch console to see their location and respond.`,
      cta: { label: "Open dispatch console", path: "/rescue/dispatch" },
    })),
  ]);
  return NextResponse.json({ ok: true, id: created.id });
}

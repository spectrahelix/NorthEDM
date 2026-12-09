import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { serviceClient } from "@/utils/coordinator";
import { notifyUserInApp } from "@/utils/notifyEmail";
import { LIVE_STATUSES, canSee, responderScope, validPoint } from "@/utils/rescue";

/**
 * POST { action } on one rescue request.
 *   The person who sent it:  "location" { lat, lng, accuracy? } · "cancel"
 *   A responder:             "acknowledge" · "resolve" { note? }
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = serviceClient();
  const { data: row } = await admin.from("rescue_requests").select("id, user_id, status, responder_id, event_id").eq("id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");
  const live = LIVE_STATUSES.includes(row.status as string);
  const mine = row.user_id === user.id;
  const now = new Date().toISOString();

  if (action === "location" || action === "cancel") {
    if (!mine) return NextResponse.json({ error: "Not your request." }, { status: 403 });
    if (!live) return NextResponse.json({ error: "This request is closed." }, { status: 409 });
    if (action === "cancel") {
      await admin.from("rescue_requests").update({ status: "cancelled", resolved_at: now, resolved_note: "Cancelled by the person who sent it." }).eq("id", id);
      if (row.responder_id) await notifyUserInApp(admin, row.responder_id as string, "rescue_cancelled", "A rescue request you took was cancelled by the person who sent it.", "/rescue/dispatch");
      return NextResponse.json({ ok: true });
    }
    const point = validPoint(body.lat, body.lng);
    if (!point) return NextResponse.json({ error: "Invalid coordinates" }, { status: 400 });
    const accuracy = Number(body.accuracy);
    await admin.from("rescue_requests").update({ lat: point.lat, lng: point.lng, accuracy_m: Number.isFinite(accuracy) ? accuracy : null, location_updated_at: now }).eq("id", id);
    return NextResponse.json({ ok: true });
  }

  if (action === "acknowledge" || action === "resolve") {
    // Only a responder who is shown this request (their festival, or general) may act on it.
    if (!canSee(await responderScope(admin, user.id), row.event_id as string | null)) return NextResponse.json({ error: "Responders only." }, { status: 403 });
    if (!live) return NextResponse.json({ error: "This request is already closed." }, { status: 409 });
    if (action === "acknowledge") {
      // Only an untaken request can be taken, so two responders can't both claim it.
      const { data: took } = await admin.from("rescue_requests")
        .update({ status: "acknowledged", responder_id: user.id, acknowledged_at: now })
        .eq("id", id).eq("status", "open").select("id");
      if (!took?.length) return NextResponse.json({ error: "Another responder already took this one." }, { status: 409 });
      await notifyUserInApp(admin, row.user_id as string, "rescue_acknowledged", "A responder has your rescue request and is on the way.", "/rescue");
      return NextResponse.json({ ok: true });
    }
    const note = String(body.note ?? "").trim().slice(0, 500) || null;
    await admin.from("rescue_requests").update({ status: "resolved", resolved_at: now, resolved_note: note, responder_id: row.responder_id ?? user.id }).eq("id", id);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}

import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { serviceClient } from "@/utils/coordinator";
import { requireVerifiedUser } from "@/utils/authGate";
import { shieldForm } from "@/utils/botSignals";
import { notifyResponderApplication } from "@/utils/alerts";
import { eventById, eventsOnNow, upcomingFestivals, eventWhen, isFestival } from "@/utils/checkin";
import { RESPONDER_ROLES, RESPONDER_ROLE_LABEL, approverIds, responderScope, type ResponderRole } from "@/utils/rescue";

/**
 * Apply for the First Responder tag (owner, 2026-12-08).
 * GET   the festivals to choose from, the caller's own applications, and the
 *       festivals they are already registered to.
 * POST  { role, eventId? | eventText?, organization?, phone?, note? }. Verified
 *       accounts only. The owner and every Rescue Coordinator are alerted at
 *       once; nothing is granted until one of them approves (/rescue/approvals).
 */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const admin = serviceClient();
  const [onNow, upcoming] = await Promise.all([eventsOnNow(admin), upcomingFestivals(admin, 60)]);
  const festivals = [...onNow.filter(isFestival), ...upcoming].map((e) => ({ id: e.id, name: e.name, when: eventWhen(e) }));
  if (!user) return NextResponse.json({ signedIn: false, festivals, applications: [], responder: false, registered: [] });

  const [{ data: apps }, scope] = await Promise.all([
    admin.from("first_responder_applications").select("id, role, event_id, event_text, status, created_at")
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
    responderScope(admin, user.id),
  ]);
  const ids = [...new Set([...(apps ?? []).map((a) => a.event_id as string | null), ...scope.eventIds].filter(Boolean))] as string[];
  const { data: evs } = ids.length ? await admin.from("local_events").select("id, name").in("id", ids) : { data: [] as { id: string; name: string }[] };
  const nameOf = new Map((evs ?? []).map((e) => [e.id as string, e.name as string]));
  return NextResponse.json({
    signedIn: true, festivals, responder: scope.responder,
    registered: scope.eventIds.map((id) => nameOf.get(id) ?? "A festival"),
    applications: (apps ?? []).map((a) => ({
      id: a.id, role: a.role, status: a.status, created_at: a.created_at,
      festival: a.event_id ? nameOf.get(a.event_id as string) ?? "A festival" : (a.event_text as string | null) ?? "Any festival",
    })),
  });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const gate = await requireVerifiedUser(supabase);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });
  const user = gate.user;
  const body = await req.json().catch(() => ({}));
  const shield = await shieldForm(req, body, "responder-apply");
  if (shield.verdict !== "ok") return shield.response;

  const role = RESPONDER_ROLES.includes(body.role) ? (body.role as ResponderRole) : null;
  if (!role) return NextResponse.json({ error: "Choose your role." }, { status: 400 });
  const clean = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;
  const organization = clean(body.organization, 160);
  const phone = clean(body.phone, 30);
  const note = clean(body.note, 800);
  const eventText = clean(body.eventText, 160);
  if (!organization) return NextResponse.json({ error: "Tell us which team or organisation you work with." }, { status: 400 });

  const admin = serviceClient();
  const eventId = /^[0-9a-f-]{36}$/i.test(String(body.eventId ?? "")) ? String(body.eventId) : null;
  const event = eventId ? await eventById(admin, eventId) : null;
  if (eventId && !event) return NextResponse.json({ error: "That festival isn't listed. Pick another or type its name." }, { status: 400 });

  const { error } = await admin.from("first_responder_applications").insert({
    user_id: user.id, role, organization, phone, note,
    event_id: event?.id ?? null, event_text: event ? null : eventText,
  });
  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "You already have an application waiting for that festival." }, { status: 409 });
    return NextResponse.json({ error: "Couldn't send your application. Try again." }, { status: 500 });
  }

  const { data: prof } = await admin.from("user_profiles").select("display_name").eq("id", user.id).maybeSingle();
  const who = (prof?.display_name as string) || user.email || "A member";
  const festival = event?.name ?? eventText ?? "any festival";
  const message = `First Responder application: ${who} — ${RESPONDER_ROLE_LABEL[role]}, ${organization}, for ${festival}. Waiting for approval.`;
  const ids = await approverIds(admin);
  await Promise.allSettled([
    ids.length ? admin.from("notifications").insert(ids.map((id) => ({ user_id: id, type: "responder_application", message, link: "/rescue/approvals" }))) : Promise.resolve(),
    notifyResponderApplication({ who, email: user.email ?? null, role: RESPONDER_ROLE_LABEL[role], organization, festival }),
  ]);
  await shield.record();
  return NextResponse.json({ ok: true });
}

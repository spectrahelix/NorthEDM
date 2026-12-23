import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { serviceClient } from "@/utils/coordinator";
import { setMemberTag } from "@/utils/memberTags";
import { emailUser, notifyUserInApp, userEmailById } from "@/utils/notifyEmail";
import { eventById, upcomingFestivals, eventsOnNow, eventWhen, isFestival } from "@/utils/checkin";
import { RESPONDER_ROLE_LABEL, canApproveResponders, type ResponderRole } from "@/utils/rescue";

/**
 * First Responder applications, for the people who may approve them: admins
 * and holders of the Rescue Coordinator tag (owner, 2026-12-08).
 * GET   pending applications (with the applicant's email and phone) and the
 *       last few decided ones.
 * POST  { id, action: "approve" | "decline", eventId? }. Approving gives the
 *       First Responder tag and, when a festival is named, registers them to
 *       it. `eventId` lets the approver attach a listed festival to an
 *       application that typed one in.
 */
async function approver() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const admin = serviceClient();
  if (!(await canApproveResponders(admin, user.id))) return { error: NextResponse.json({ error: "Approvers only." }, { status: 403 }) };
  return { user, admin };
}

export async function GET() {
  const a = await approver();
  if (a.error) return a.error;
  const { admin } = a;
  const cols = "id, user_id, event_id, event_text, role, organization, phone, note, status, decided_by, decided_at, created_at";
  const [{ data: pending }, { data: decided }, onNow, upcoming] = await Promise.all([
    admin.from("first_responder_applications").select(cols).eq("status", "pending").order("created_at"),
    admin.from("first_responder_applications").select(cols).neq("status", "pending").order("decided_at", { ascending: false }).limit(15),
    eventsOnNow(admin), upcomingFestivals(admin, 60),
  ]);
  const rows = [...(pending ?? []), ...(decided ?? [])];
  const userIds = [...new Set(rows.flatMap((r) => [r.user_id, r.decided_by]).filter(Boolean))] as string[];
  const eventIds = [...new Set(rows.map((r) => r.event_id).filter(Boolean))] as string[];
  // Each festival's organiser on NorthEDM, so an approver knows who to check a claim with.
  const { data: orgs } = eventIds.length
    ? await admin.from("event_organizers").select("event_id, user_id, organization").in("event_id", eventIds)
    : { data: [] as { event_id: string; user_id: string; organization: string | null }[] };
  for (const o of orgs ?? []) if (!userIds.includes(o.user_id as string)) userIds.push(o.user_id as string);
  const [{ data: profs }, { data: evs }, emails] = await Promise.all([
    userIds.length ? admin.from("user_profiles").select("id, display_name, username").in("id", userIds) : Promise.resolve({ data: [] as { id: string; display_name: string | null; username: string | null }[] }),
    eventIds.length ? admin.from("local_events").select("id, name").in("id", eventIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    Promise.all((pending ?? []).map(async (r) => [r.user_id as string, await userEmailById(admin, r.user_id as string)] as const)),
  ]);
  const prof = new Map((profs ?? []).map((p) => [p.id as string, p]));
  const eventName = new Map((evs ?? []).map((e) => [e.id as string, e.name as string]));
  const emailOf = new Map(emails);
  const organisersOf = (eventId: string | null) => (orgs ?? []).filter((o) => o.event_id === eventId)
    .map((o) => `${prof.get(o.user_id as string)?.display_name || "Member"}${o.organization ? `, ${o.organization}` : ""}`);
  const shape = (r: (typeof rows)[number]) => ({
    id: r.id, role: RESPONDER_ROLE_LABEL[r.role as ResponderRole] ?? r.role, organization: r.organization, note: r.note,
    status: r.status, created_at: r.created_at, decided_at: r.decided_at,
    name: prof.get(r.user_id as string)?.display_name || "Member",
    username: prof.get(r.user_id as string)?.username ?? null,
    festival: r.event_id ? eventName.get(r.event_id as string) ?? "A festival" : null,
    festival_typed: r.event_id ? null : r.event_text,
    organisers: r.event_id ? organisersOf(r.event_id as string) : [],
    decided_by: r.decided_by ? prof.get(r.decided_by as string)?.display_name ?? null : null,
    // Contact details only for applications still waiting on a decision.
    ...(r.status === "pending" ? { email: emailOf.get(r.user_id as string) ?? null, phone: r.phone } : {}),
  });
  return NextResponse.json({
    pending: (pending ?? []).map(shape), decided: (decided ?? []).map(shape),
    festivals: [...onNow.filter(isFestival), ...upcoming].map((e) => ({ id: e.id, name: e.name, when: eventWhen(e) })),
  });
}

export async function POST(req: Request) {
  const a = await approver();
  if (a.error) return a.error;
  const { admin, user } = a;
  const body = await req.json().catch(() => ({}));
  const action = body.action === "approve" ? "approve" : body.action === "decline" ? "decline" : null;
  if (!action) return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  const { data: app } = await admin.from("first_responder_applications")
    .select("id, user_id, event_id, event_text, role, status").eq("id", String(body.id ?? "")).maybeSingle();
  if (!app) return NextResponse.json({ error: "Application not found." }, { status: 404 });
  if (app.status !== "pending") return NextResponse.json({ error: "Someone already decided this one." }, { status: 409 });
  // An approver never decides their own application.
  if (app.user_id === user.id) return NextResponse.json({ error: "Someone else has to decide your own application." }, { status: 403 });

  const now = new Date().toISOString();
  if (action === "decline") {
    await admin.from("first_responder_applications").update({ status: "declined", decided_by: user.id, decided_at: now }).eq("id", app.id).eq("status", "pending");
    await notifyUserInApp(admin, app.user_id as string, "responder_declined", "Your First Responder application wasn't approved. Reply to NorthEDM if you think that's a mistake.", "/rescue/respond");
    return NextResponse.json({ ok: true });
  }

  let eventId = (app.event_id as string | null) ?? null;
  if (!eventId && /^[0-9a-f-]{36}$/i.test(String(body.eventId ?? ""))) {
    const ev = await eventById(admin, String(body.eventId));
    if (!ev) return NextResponse.json({ error: "That festival isn't listed." }, { status: 400 });
    eventId = ev.id;
  }
  const tag = await setMemberTag(admin, app.user_id as string, "first_responder", true);
  if (tag.error) return NextResponse.json({ error: `Couldn't give the tag: ${tag.error}` }, { status: 500 });
  if (eventId) {
    await admin.from("rescue_responder_events").upsert({ user_id: app.user_id, event_id: eventId, role: app.role }, { onConflict: "user_id,event_id" });
  }
  await admin.from("first_responder_applications").update({ status: "approved", decided_by: user.id, decided_at: now, event_id: eventId }).eq("id", app.id).eq("status", "pending");

  const ev = eventId ? await eventById(admin, eventId) : null;
  const where = ev ? ` for ${ev.name}` : "";
  const intro = `You're approved as a First Responder${where}. Open the dispatch console and keep it open while you're on shift: that is what puts you on duty and switches the Rescue button on for people${ev ? " at your festival" : ""}.`;
  await Promise.allSettled([
    notifyUserInApp(admin, app.user_id as string, "responder_approved", `You're approved as a First Responder${where}. Open the dispatch console when you're on shift.`, "/rescue/dispatch"),
    emailUser(await userEmailById(admin, app.user_id as string), `You're approved as a First Responder${where}`, {
      heading: "You're a First Responder", intro, cta: { label: "Open dispatch console", path: "/rescue/dispatch" },
    }),
  ]);
  return NextResponse.json({ ok: true });
}

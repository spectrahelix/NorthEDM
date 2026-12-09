import { NextResponse } from "next/server";
import { adminGuard } from "@/utils/admin";
import { dedupKey } from "@/utils/localEvents";
import { emailUser, notifyUserInApp, userEmailById } from "@/utils/notifyEmail";

/**
 * Festival submissions, for the owner and site admins only (adminGuard:
 * archon / warden). Rescue Coordinators approve responders, not festivals
 * (owner's decision, 2026-12-08).
 * GET   pending submissions with the organiser's contact details, and the
 *       last few decided ones.
 * POST  { id, action: "approve" | "decline" }. Approving publishes the
 *       festival as a `local_events` row (source "manual", the same shape as
 *       /admin/events → Add an event), records the submitter in
 *       `event_organizers`, and emails them their festival page and the staff
 *       sign-up link.
 */
const COLS = "id, user_id, name, venue, city, region, start_date, end_date, website, description, organization, organizer_title, contact_phone, expected_attendance, note, status, event_id, decided_by, decided_at, created_at";

export async function GET() {
  const g = await adminGuard();
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const [{ data: pending }, { data: decided }] = await Promise.all([
    g.admin.from("festival_submissions").select(COLS).eq("status", "pending").order("created_at"),
    g.admin.from("festival_submissions").select(COLS).neq("status", "pending").order("decided_at", { ascending: false }).limit(15),
  ]);
  const rows = [...(pending ?? []), ...(decided ?? [])];
  const ids = [...new Set(rows.flatMap((r) => [r.user_id, r.decided_by]).filter(Boolean))] as string[];
  const [{ data: profs }, emails] = await Promise.all([
    ids.length ? g.admin.from("user_profiles").select("id, display_name, username").in("id", ids) : Promise.resolve({ data: [] as { id: string; display_name: string | null; username: string | null }[] }),
    Promise.all((pending ?? []).map(async (r) => [r.user_id as string, await userEmailById(g.admin, r.user_id as string)] as const)),
  ]);
  const prof = new Map((profs ?? []).map((p) => [p.id as string, p]));
  const emailOf = new Map(emails);
  const shape = (r: (typeof rows)[number]) => ({
    ...r,
    user_id: undefined, decided_by: undefined,
    submitter: prof.get(r.user_id as string)?.display_name || "Member",
    username: prof.get(r.user_id as string)?.username ?? null,
    email: r.status === "pending" ? emailOf.get(r.user_id as string) ?? null : null,
    contact_phone: r.status === "pending" ? r.contact_phone : null,
    decider: r.decided_by ? prof.get(r.decided_by as string)?.display_name ?? null : null,
  });
  return NextResponse.json({ pending: (pending ?? []).map(shape), decided: (decided ?? []).map(shape) });
}

export async function POST(req: Request) {
  const g = await adminGuard();
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const body = await req.json().catch(() => ({}));
  const action = body.action === "approve" ? "approve" : body.action === "decline" ? "decline" : null;
  if (!action) return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  const { data: sub } = await g.admin.from("festival_submissions").select(COLS).eq("id", String(body.id ?? "")).maybeSingle();
  if (!sub) return NextResponse.json({ error: "Submission not found." }, { status: 404 });
  if (sub.status !== "pending") return NextResponse.json({ error: "Someone already decided this one." }, { status: 409 });
  const now = new Date().toISOString();

  if (action === "decline") {
    await g.admin.from("festival_submissions").update({ status: "declined", decided_by: g.userId, decided_at: now }).eq("id", sub.id).eq("status", "pending");
    await notifyUserInApp(g.admin, sub.user_id as string, "festival_declined", `Your festival "${sub.name}" wasn't added. Reply to NorthEDM if you think that's a mistake.`, "/fest/add");
    return NextResponse.json({ ok: true });
  }

  // Publish it. Same row shape as the admin "Add an event" form.
  const e = {
    name: sub.name as string, venue: sub.venue as string | null, city: sub.city as string | null, region: sub.region as string | null,
    start_date: sub.start_date as string, end_date: (sub.end_date as string | null) ?? (sub.start_date as string),
    description: sub.description as string | null, source: "manual" as const, source_url: sub.website as string | null,
  };
  const key = dedupKey(e);
  let eventId: string | null = null;
  const { data: made, error } = await g.admin.from("local_events").insert({ ...e, status: "approved", dedup_key: key }).select("id").single();
  if (made) eventId = made.id as string;
  else if (error?.code === "23505") {
    // Already on the calendar (the pipeline or an admin added it): use that row.
    const byKey = await g.admin.from("local_events").select("id, status").eq("dedup_key", key).limit(1).maybeSingle();
    const existing = byKey.data ?? (await g.admin.from("local_events").select("id, status")
      .eq("name", e.name).eq("start_date", e.start_date).limit(1).maybeSingle()).data;
    if (existing) {
      eventId = existing.id as string;
      if (existing.status !== "approved") await g.admin.from("local_events").update({ status: "approved" }).eq("id", eventId);
    }
  }
  if (!eventId) return NextResponse.json({ error: `Couldn't publish the festival: ${error?.message ?? "unknown error"}` }, { status: 500 });

  await Promise.all([
    g.admin.from("event_organizers").upsert(
      { event_id: eventId, user_id: sub.user_id, title: sub.organizer_title, organization: sub.organization },
      { onConflict: "event_id,user_id" }),
    g.admin.from("festival_submissions").update({ status: "approved", decided_by: g.userId, decided_at: now, event_id: eventId }).eq("id", sub.id).eq("status", "pending"),
  ]);
  await Promise.allSettled([
    notifyUserInApp(g.admin, sub.user_id as string, "festival_approved", `"${sub.name}" is now on NorthEDM. Share its page, and send your medical and security staff the first responder sign-up.`, `/fest/${eventId}`),
    emailUser(await userEmailById(g.admin, sub.user_id as string), `${sub.name} is now on NorthEDM`, {
      heading: `${sub.name} is live`,
      intro:
        `Your festival has its own page on NorthEDM. People can check in to it from the day before it starts, order from its vendors, and use the free Rescue button.\n\n` +
        `Next: send your medical, security and harm reduction staff to northedm.com/rescue/respond and have them choose "${sub.name}". Each one is approved by NorthEDM, then gets an alert when someone at your festival asks for help.`,
      cta: { label: "Open your festival page", path: `/fest/${eventId}` },
    }),
  ]);
  return NextResponse.json({ ok: true, eventId });
}

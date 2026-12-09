import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { serviceClient } from "@/utils/coordinator";
import { requireVerifiedUser } from "@/utils/authGate";
import { shieldForm } from "@/utils/botSignals";
import { notifyFestivalSubmission } from "@/utils/alerts";

/**
 * "Add your festival" (owner, 2026-12-08).
 * GET   the caller's own submissions and where each stands.
 * POST  a festival organiser submits their event. Verified accounts only.
 *       Nothing is published: the owner and site admins are alerted at once
 *       and decide on /fest/approvals (Rescue Coordinators do not — owner's
 *       decision). Approval creates the public `local_events` row.
 */
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ signedIn: false, submissions: [] });
  const { data } = await serviceClient().from("festival_submissions")
    .select("id, name, start_date, end_date, status, event_id, created_at")
    .eq("user_id", user.id).order("created_at", { ascending: false }).limit(20);
  return NextResponse.json({ signedIn: true, submissions: data ?? [] });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const gate = await requireVerifiedUser(supabase);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });
  const user = gate.user;
  const body = await req.json().catch(() => ({}));
  const shield = await shieldForm(req, body, "festival-submit");
  if (shield.verdict !== "ok") return shield.response;

  const clean = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;
  const name = clean(body.name, 140);
  const city = clean(body.city, 80);
  const region = clean(body.region, 80);
  const organization = clean(body.organization, 160);
  const start = String(body.start_date ?? "");
  const end = String(body.end_date ?? "") || null;
  if (!name) return NextResponse.json({ error: "Give the festival's name." }, { status: 400 });
  if (!city || !region) return NextResponse.json({ error: "Say where it is: town and state or country." }, { status: 400 });
  if (!DATE.test(start) || (end && !DATE.test(end))) return NextResponse.json({ error: "Give the dates." }, { status: 400 });
  if (end && end < start) return NextResponse.json({ error: "The last day can't be before the first." }, { status: 400 });
  if ((end ?? start) < new Date(Date.now() - 86400000).toISOString().slice(0, 10)) {
    return NextResponse.json({ error: "Those dates have already passed." }, { status: 400 });
  }
  if (!organization) return NextResponse.json({ error: "Tell us the company or team that runs it." }, { status: 400 });
  const website = clean(body.website, 300);
  if (website && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(website)) {
    return NextResponse.json({ error: "The website should be a full link starting with https://" }, { status: 400 });
  }
  const attendance = Number.parseInt(String(body.expected_attendance ?? ""), 10);

  const admin = serviceClient();
  const { error } = await admin.from("festival_submissions").insert({
    user_id: user.id, name, city, region, start_date: start, end_date: end, website, organization,
    venue: clean(body.venue, 140),
    description: clean(body.description, 1200),
    organizer_title: clean(body.organizer_title, 120),
    contact_phone: clean(body.contact_phone, 30),
    expected_attendance: Number.isFinite(attendance) && attendance > 0 ? Math.min(attendance, 10_000_000) : null,
    note: clean(body.note, 800),
  });
  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "You've already submitted that festival. It's waiting for review." }, { status: 409 });
    return NextResponse.json({ error: "Couldn't send it. Try again." }, { status: 500 });
  }

  const { data: prof } = await admin.from("user_profiles").select("display_name").eq("id", user.id).maybeSingle();
  await notifyFestivalSubmission({
    who: (prof?.display_name as string) || user.email || "A member", email: user.email ?? null,
    festival: name, where: `${city}, ${region}`, when: end && end !== start ? `${start} to ${end}` : start, organization,
  });
  await shield.record();
  return NextResponse.json({ ok: true });
}

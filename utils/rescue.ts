import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Rescue button (owner, 2026-12-08). Server-only helpers shared by
 * /api/rescue/*. Both tables are service-role only; these routes are the
 * whole access rule:
 *   - a request is seen by the person who sent it and by responders;
 *   - a responder is anyone with the First Responder tag, or an admin;
 *   - a request carries the festival its sender was checked in to. A
 *     responder registered to festivals (rescue_responder_events) sees only
 *     those festivals' requests; one with no registrations, and every admin,
 *     is "general" and sees them all. A request with no festival goes to
 *     general responders only;
 *   - "on duty" means a responder's dispatch console was open within
 *     ON_DUTY_MS. The button is offered only while someone who would SEE the
 *     request is on duty, so a request never goes to an empty room;
 *   - First Responder applications are approved by admins and by people
 *     with the Rescue Coordinator tag.
 */
export const RESCUE_KINDS = ["medical", "safety", "lost", "other"] as const;
export type RescueKind = (typeof RESCUE_KINDS)[number];
export const KIND_LABEL: Record<RescueKind, string> = {
  medical: "Medical help",
  safety: "I feel unsafe",
  lost: "Lost or separated",
  other: "Something else",
};
export const LIVE_STATUSES = ["open", "acknowledged"];
export const ON_DUTY_MS = 3 * 60 * 1000;
/** A position older than this is shown as stale, not as where someone is. */
export const FRESH_MS = 10 * 60 * 1000;

export function validPoint(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  if (lat == null || lng == null || lat === "" || lng === "") return null;
  const a = Number(lat), b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return null;
  return { lat: a, lng: b };
}

export type ResponderScope = {
  /** May use the dispatch console at all. */
  responder: boolean;
  admin: boolean;
  /** Sees every request, whatever festival it belongs to. */
  general: boolean;
  eventIds: string[];
};

type ProfileBits = { id: string; role: string | null; is_first_responder: boolean | null };
const isAdminRole = (role: string | null | undefined) => role === "archon" || role === "warden";

function scopeOf(p: ProfileBits | null | undefined, eventIds: string[]): ResponderScope {
  const admin = isAdminRole(p?.role);
  const tagged = p?.is_first_responder === true;
  return { responder: admin || tagged, admin, general: admin || (tagged && eventIds.length === 0), eventIds };
}

export async function responderScope(admin: SupabaseClient, userId: string): Promise<ResponderScope> {
  const [{ data: prof }, { data: regs }] = await Promise.all([
    admin.from("user_profiles").select("id, role, is_first_responder").eq("id", userId).maybeSingle(),
    admin.from("rescue_responder_events").select("event_id").eq("user_id", userId),
  ]);
  return scopeOf(prof as ProfileBits | null, (regs ?? []).map((r) => r.event_id as string));
}

/** May this responder see a request that belongs to `eventId` (null = no festival)? */
export function canSee(scope: ResponderScope, eventId: string | null | undefined): boolean {
  return scope.responder && (scope.general || (!!eventId && scope.eventIds.includes(eventId)));
}

export async function isResponder(admin: SupabaseClient, userId: string): Promise<boolean> {
  return (await responderScope(admin, userId)).responder;
}

/** Of these people, the ones who would see a request for `eventId`. */
async function whoCanSee(admin: SupabaseClient, userIds: string[], eventId: string | null): Promise<string[]> {
  if (!userIds.length) return [];
  const [{ data: profs }, { data: regs }] = await Promise.all([
    admin.from("user_profiles").select("id, role, is_first_responder").in("id", userIds),
    admin.from("rescue_responder_events").select("user_id, event_id").in("user_id", userIds),
  ]);
  const events = new Map<string, string[]>();
  for (const r of regs ?? []) events.set(r.user_id as string, [...(events.get(r.user_id as string) ?? []), r.event_id as string]);
  return ((profs ?? []) as ProfileBits[]).filter((p) => canSee(scopeOf(p, events.get(p.id) ?? []), eventId)).map((p) => p.id);
}

/** Everyone with a dispatch console open right now. */
export async function onDutyCount(admin: SupabaseClient): Promise<number> {
  const { count } = await admin.from("rescue_responders")
    .select("user_id", { count: "exact", head: true })
    .gt("on_duty_until", new Date().toISOString());
  return count ?? 0;
}

/** Responders on duty who would see a request for `eventId`. This is the gate on the button. */
export async function onDutyCountFor(admin: SupabaseClient, eventId: string | null): Promise<number> {
  const { data } = await admin.from("rescue_responders").select("user_id").gt("on_duty_until", new Date().toISOString());
  return (await whoCanSee(admin, (data ?? []).map((r) => r.user_id as string), eventId)).length;
}

/** Everyone to tell about a new request for `eventId`, on duty or not. */
export async function responderIdsFor(admin: SupabaseClient, eventId: string | null): Promise<string[]> {
  const { data } = await admin.from("user_profiles").select("id")
    .or("is_first_responder.eq.true,role.in.(archon,warden)");
  return whoCanSee(admin, (data ?? []).map((r) => r.id as string), eventId);
}

export const RESPONDER_ROLES = ["medical", "security", "harm_reduction", "other"] as const;
export type ResponderRole = (typeof RESPONDER_ROLES)[number];
export const RESPONDER_ROLE_LABEL: Record<ResponderRole, string> = {
  medical: "Medical / EMS",
  security: "Security",
  harm_reduction: "Harm reduction",
  other: "Other festival staff",
};

/** Who may approve First Responder applications: admins and Rescue Coordinators. */
export async function canApproveResponders(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await admin.from("user_profiles").select("role, is_rescue_coordinator").eq("id", userId).maybeSingle();
  return !!data && (isAdminRole(data.role as string) || data.is_rescue_coordinator === true);
}

export async function approverIds(admin: SupabaseClient): Promise<string[]> {
  const { data } = await admin.from("user_profiles").select("id")
    .or("is_rescue_coordinator.eq.true,role.in.(archon,warden)");
  return (data ?? []).map((r) => r.id as string);
}

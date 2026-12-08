import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Rescue button (owner, 2026-12-08). Server-only helpers shared by
 * /api/rescue/*. Both tables are service-role only; these routes are the
 * whole access rule:
 *   - a request is seen by the person who sent it and by responders;
 *   - a responder is anyone with the First Responder tag, or an admin;
 *   - "on duty" means a responder's dispatch console was open within
 *     ON_DUTY_MS. The button is offered only while someone is on duty, so a
 *     request never goes to an empty room.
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

export async function isResponder(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await admin.from("user_profiles").select("role, is_first_responder").eq("id", userId).maybeSingle();
  return !!data && (data.is_first_responder === true || data.role === "archon" || data.role === "warden");
}

export async function onDutyCount(admin: SupabaseClient): Promise<number> {
  const { count } = await admin.from("rescue_responders")
    .select("user_id", { count: "exact", head: true })
    .gt("on_duty_until", new Date().toISOString());
  return count ?? 0;
}

/** Everyone who should be told about a new request: tagged responders and admins. */
export async function responderIds(admin: SupabaseClient): Promise<string[]> {
  const { data } = await admin.from("user_profiles").select("id")
    .or("is_first_responder.eq.true,role.in.(archon,warden)");
  return (data ?? []).map((r) => r.id as string);
}

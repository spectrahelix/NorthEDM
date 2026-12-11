import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The members this person has blocked (`message_blocks`, read through their
 * own session — RLS shows a person only their own list). A block stops direct
 * messages both ways (database policy) and hides the blocked member's forum
 * threads and replies from the blocker (forum pages filter with this).
 */
export async function blockedIds(supabase: SupabaseClient, userId: string | null | undefined): Promise<Set<string>> {
  if (!userId) return new Set();
  const { data } = await supabase.from("message_blocks").select("blocked_id").eq("blocker_id", userId);
  return new Set((data ?? []).map((b) => b.blocked_id as string));
}

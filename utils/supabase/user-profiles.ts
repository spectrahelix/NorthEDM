import type { SupabaseClient } from "@supabase/supabase-js";
import { TAG_ORDER, type TagKey } from "@/app/components/roleColors";

export type ForumRole = "archon" | "warden" | "merchant" | "wanderer" | "drifter";

export type Social = { label: string; url: string };

export type UserProfile = {
  id: string;
  display_name: string;
  avatar_url: string | null;
  avatar_border: string;
  bio: string;
  home_city: string;
  role: ForumRole;
  created_at: string;
  // Artisan + expanded profile fields
  is_artisan?: boolean;
  artisan_status?: "none" | "pending" | "approved";
  stage_name?: string | null;
  artisan_craft?: string | null;
  artisan_profession?: string | null;
  artisan_specialty?: string | null;
  artisan_statement?: string | null;
  pronouns?: string | null;
  website?: string | null;
  socials?: Social[] | null;
  // Approval tags (denormalized flags)
  is_vendor?: boolean;
  vendor_id?: number | null;
  is_marketplace?: boolean;
  is_festdash_vendor?: boolean;
  is_promoter?: boolean;
  is_founder?: boolean;
  is_driver?: boolean;
  is_forager?: boolean;
  is_first_responder?: boolean;
  is_rescue_coordinator?: boolean;
  is_verified?: boolean;
  hidden_tags?: string[] | null;
  // Personal info (checkout autofill)
  full_name?: string | null;
  phone?: string | null;
  address_line1?: string | null;
  address_line2?: string | null;
  city?: string | null;
  region?: string | null;
  postal_code?: string | null;
  hide_shows?: boolean;
  username?: string | null;
  username_chosen_at?: string | null;
  /** Additional ranks (utils/ranks.ts); archon holds all of them without storing. */
  extra_ranks?: string[] | null;
  is_site_moderator?: boolean;
};

/**
 * Every column of user_profiles an ordinary session may read. The personal
 * columns (full_name, phone, address, pending email) are grant-protected in
 * the database — `select("*")` fails for everyone but the service role — and
 * reach their owner only through the `my_private_profile()` RPC.
 */
export const PROFILE_COLUMNS =
  "id, display_name, avatar_url, avatar_border, bio, home_city, role, created_at, avatar_config, is_artisan, artisan_status, artisan_applied_at, stage_name, artisan_craft, artisan_profession, artisan_specialty, artisan_statement, pronouns, website, socials, is_vendor, vendor_id, is_marketplace, is_festdash_vendor, is_promoter, is_founder, is_driver, is_forager, is_first_responder, is_rescue_coordinator, is_verified, hidden_tags, hide_shows, username, username_chosen_at, extra_ranks, is_site_moderator";

/** Existing anonymous column grants; never broaden profile access to render a public page. */
export const PUBLIC_PROFILE_COLUMNS =
  "id, display_name, avatar_url, avatar_border, bio, home_city, role, created_at, avatar_config, is_artisan, stage_name, artisan_craft, artisan_profession, artisan_specialty, artisan_statement, pronouns, website, socials, is_vendor, is_festdash_vendor, is_promoter, is_founder, is_driver, is_forager, is_first_responder, is_rescue_coordinator, is_verified, hidden_tags, hide_shows, extra_ranks, is_site_moderator";

// The ordered tag keys a profile has earned. Pass forum=true to drop any the
// user chose to hide from the forum (they always show on their own profile).
export function profileTags(
  p: Pick<UserProfile, "is_founder" | "is_vendor" | "is_marketplace" | "is_festdash_vendor" | "is_promoter" | "is_artisan" | "is_driver" | "is_forager" | "is_first_responder" | "is_rescue_coordinator" | "is_verified" | "hidden_tags"> & { extra_ranks?: string[] | null },
  opts: { forum?: boolean } = {}
): TagKey[] {
  const has: Record<TagKey, boolean | undefined> = {
    founder: p.is_founder,
    verified: p.is_verified,
    vendor: p.is_vendor,
    marketplace: p.is_marketplace || !!p.extra_ranks?.includes("merchant"),
    festdash_vendor: p.is_festdash_vendor,
    driver: p.is_driver,
    promoter: p.is_promoter || !!p.extra_ranks?.includes("promoter"),
    artisan: p.is_artisan,
    forager: p.is_forager,
    first_responder: p.is_first_responder,
    rescue_coordinator: p.is_rescue_coordinator,
  };
  const hidden = new Set(opts.forum ? p.hidden_tags ?? [] : []);
  return TAG_ORDER.filter((k) => has[k] && !hidden.has(k));
}

export type VendorShow = {
  id: number;
  user_id: string;
  festival_name: string;
  location: string | null;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
};

// The current or most-upcoming show (skips past shows). `live` = happening now.
export function currentShow(shows: VendorShow[]): { show: VendorShow; live: boolean } | null {
  const today = new Date().toISOString().slice(0, 10);
  const notPast = shows.filter((s) => {
    const end = s.end_date || s.start_date;
    return end ? end >= today : true;
  });
  notPast.sort((a, b) => ((a.start_date || "9999-99-99") < (b.start_date || "9999-99-99") ? -1 : 1));
  const show = notPast[0];
  if (!show) return null;
  const start = show.start_date;
  const end = show.end_date || show.start_date;
  const live = !!start && start <= today && !!end && end >= today;
  return { show, live };
}

export type ArtisanWork = {
  id: number;
  user_id: string;
  kind: "image" | "embed" | "link" | "audio";
  title: string | null;
  caption: string | null;
  image_url: string | null;
  url: string | null;
  sort: number;
  created_at: string;
};

export async function getUserProfile(
  supabase: SupabaseClient,
  userId: string,
  options: { publicOnly?: boolean } = {}
): Promise<UserProfile | null> {
  const columns: string = options.publicOnly ? PUBLIC_PROFILE_COLUMNS : PROFILE_COLUMNS;
  const { data } = await supabase
    .from("user_profiles")
    .select(columns)
    .eq("id", userId)
    .single();
  return data as UserProfile | null;
}

export async function getUserProfileMap(
  supabase: SupabaseClient,
  userIds: string[]
): Promise<Record<string, UserProfile>> {
  if (userIds.length === 0) return {};
  const { data } = await supabase
    .from("user_profiles")
    .select(PROFILE_COLUMNS)
    .in("id", userIds);
  const map: Record<string, UserProfile> = {};
  for (const row of (data ?? []) as UserProfile[]) {
    map[row.id] = row;
  }
  return map;
}

export async function getMyUserProfile(
  supabase: SupabaseClient
): Promise<UserProfile | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  return getUserProfile(supabase, user.id);
}

export function displayName(profile: UserProfile | undefined, fallback = "Unknown"): string {
  return profile?.display_name?.trim() || fallback;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase() || "?";
}

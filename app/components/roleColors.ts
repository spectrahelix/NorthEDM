// Shared role colors/config — plain module (no "use client") so it can be used
// from both server components (e.g. profile page) and client components
// (RankBadge). Calling a function exported from a "use client" module on the
// server throws, which is why this lives separately.

export type ForumRole = "archon" | "warden" | "merchant" | "wanderer" | "drifter";

export const ROLE_CONFIG: Record<
  ForumRole,
  { label: string; color: string; effect: "sparkle" | "pulse" | "none" }
> = {
  archon:   { label: "Archon",   color: "#7DF9FF", effect: "sparkle" },
  warden:   { label: "Warden",   color: "#FF9A3C", effect: "sparkle" },
  merchant: { label: "Merchant", color: "#7FFF6E", effect: "sparkle" },
  wanderer: { label: "Wanderer", color: "#F5E6C8", effect: "pulse"   },
  drifter:  { label: "Drifter",  color: "#A8A8A8", effect: "none"    },
};

export function getRoleColor(role: string): string {
  return ROLE_CONFIG[role as ForumRole]?.color ?? ROLE_CONFIG.drifter.color;
}

// Approval tags shown as chips next to a name (profile + forum + hover cards).
// Order here = display order. Each maps to a boolean flag on user_profiles.
export type TagKey =
  | "founder"
  | "verified"
  | "vendor"
  | "marketplace"
  | "festdash_vendor"
  | "driver"
  | "promoter"
  | "artisan"
  | "forager"
  | "first_responder"
  | "rescue_coordinator";

export const TAG_CONFIG: Record<
  TagKey,
  { label: string; color: string; glyph: string; flag: string }
> = {
  founder:         { label: "Founder",     color: "#CC00FF", glyph: "♛", flag: "is_founder" },
  verified:        { label: "Verified",    color: "#7DD3FC", glyph: "✔", flag: "is_verified" },
  vendor:          { label: "Vendor",      color: "#39FF14", glyph: "⬢", flag: "is_vendor" },
  // "marketplace" is the seller tag: shown as Merchant (owner, 2026-11-05). Key kept for hidden_tags.
  marketplace:     { label: "Merchant",    color: "#00D4FF", glyph: "▣", flag: "is_marketplace" },
  festdash_vendor: { label: "FestDash",    color: "#FB923C", glyph: "◆", flag: "is_festdash_vendor" },
  // Shown as "Dasher" (owner, 2026-12-23): someone set as a Driver is a FestDash
  // Dasher. The key and the is_driver flag keep their names (hidden_tags, RLS).
  driver:          { label: "Dasher",      color: "#3AFFD4", glyph: "⬗", flag: "is_driver" },
  promoter:        { label: "Promoter",    color: "#E8FF47", glyph: "✦", flag: "is_promoter" },
  artisan:         { label: "Artisan",     color: "#FFC93C", glyph: "◈", flag: "is_artisan" },
  forager:         { label: "Forager",     color: "#7FFF6E", glyph: "❦", flag: "is_forager" },
  // Sees and answers Rescue requests (owner, 2026-12-08). Admin-granted only.
  first_responder: { label: "First Responder", color: "#FF6B6B", glyph: "✚", flag: "is_first_responder" },
  // Trusted to approve First Responder applications (owner, 2026-12-08). Admin-granted only.
  rescue_coordinator: { label: "Rescue Coordinator", color: "#FFA8A8", glyph: "✪", flag: "is_rescue_coordinator" },
};

// "verified" is no longer shown (owner, 2026-11-05): an approved rank or tag
// already says it. The sign-up gate is the confirmed email, not this flag.
export const TAG_ORDER: TagKey[] = [
  "founder", "vendor", "marketplace", "festdash_vendor", "driver", "promoter", "artisan", "forager", "first_responder", "rescue_coordinator",
];

/** Tags an admin (or a moderator, for merchant/promoter) can give, in editor order, with what each one does. */
export const MEMBER_TAGS = [
  { key: "merchant", tag: "marketplace", help: "Can build a shop and list items. Doesn't make the shop public." },
  { key: "promoter", tag: "promoter", help: "Gets a referral code and earns commission." },
  { key: "festdash_vendor", tag: "festdash_vendor", help: "Sells on FestDash." },
  { key: "vendor", tag: "vendor", help: "Approved vendor badge." },
  { key: "driver", tag: "driver", help: "FestDash Dasher — delivers orders." },
  { key: "artisan", tag: "artisan", help: "Approved artisan." },
  { key: "forager", tag: "forager", help: "Forager badge." },
  { key: "founder", tag: "founder", help: "Founding vendor badge." },
  { key: "first_responder", tag: "first_responder", help: "Medical or security staff. Sees Rescue requests on the dispatch console." },
  { key: "rescue_coordinator", tag: "rescue_coordinator", help: "Trusted to approve First Responder applications, and is alerted to new ones." },
] as const satisfies readonly { key: string; tag: TagKey; help: string }[];
export type MemberTag = (typeof MEMBER_TAGS)[number]["key"];
/** Tags a site moderator may give or take (non-admins only). */
export const MODERATOR_TAGS: readonly MemberTag[] = ["merchant", "promoter"];

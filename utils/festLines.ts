import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * FestDash and FestEats (owner, 2026-12-20): ONE festival pickup-and-delivery
 * engine, TWO lines.
 *
 *   FestEats — food and drink   (products.is_food = true)
 *   FestDash — goods            (products.is_food = false)
 *
 * An item is one or the other, set by the seller on /vendor/sync. Everything
 * else is shared: `on_festdash` still means "sells through festival delivery"
 * for both lines, and orders, runners, codes, fees, passes, listings, payouts
 * and the /festdash/* back-office pages are one implementation. An order
 * carries its line in `festdash_orders.line`.
 *
 * A new reader of the festival menu or vendor list takes a line and filters
 * with it. Don't build a second order table, runner pool or checkout.
 */
export type FestLine = "festdash" | "festeats";

export type FestLineInfo = {
  key: FestLine;
  name: string;      // "FestDash"
  tail: string;      // the coloured half of the wordmark: "Dash"
  path: string;      // "/festdash"
  food: boolean;     // which items this line sells
  sells: string;     // lower case, for sentences: "goods"
  other: FestLine;
};

export const FEST_LINES: Record<FestLine, FestLineInfo> = {
  festdash: { key: "festdash", name: "FestDash", tail: "Dash", path: "/festdash", food: false, sells: "goods", other: "festeats" },
  festeats: { key: "festeats", name: "FestEats", tail: "Eats", path: "/festeats", food: true, sells: "food and drinks", other: "festdash" },
};

/** Anything that isn't exactly "festeats" is FestDash, the original line. */
export function festLine(v: unknown): FestLine {
  return v === "festeats" ? "festeats" : "festdash";
}

export function lineInfo(v: unknown): FestLineInfo {
  return FEST_LINES[festLine(v)];
}

/**
 * Which of these shops belong on a line's vendor list.
 *   FestEats: shops with at least one food item on sale through festival delivery.
 *   FestDash: shops with at least one goods item — and shops with no festival
 *             items yet, so a shop that is still setting up stays where it
 *             always was. A shop that sells only food is on FestEats only.
 */
export async function vendorIdsOnLine(admin: SupabaseClient, vendorIds: number[], line: FestLine): Promise<Set<number>> {
  if (vendorIds.length === 0) return new Set();
  const { data } = await admin.from("products")
    .select("vendor_id, is_food")
    .in("vendor_id", vendorIds)
    .eq("is_public", true).eq("status", "published").eq("on_festdash", true);
  const food = new Set<number>();
  const goods = new Set<number>();
  for (const r of (data ?? []) as { vendor_id: number; is_food: boolean | null }[]) {
    (r.is_food ? food : goods).add(Number(r.vendor_id));
  }
  if (line === "festeats") return food;
  return new Set(vendorIds.filter((id) => goods.has(id) || !food.has(id)));
}

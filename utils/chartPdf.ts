import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BirthChartInput } from "@/utils/numerology/report";
import { isActivePromoter } from "@/utils/brandShop";
import { isAdminRank } from "@/utils/ranks";

/**
 * Birth chart PDF pricing (owner, 2026-12-12). Server only.
 *
 * The calculator, the chart on screen, and the word and number tools are
 * always free. Only MAKING THE PDF of a birth chart is counted:
 *   - a member's first PDF is free;
 *   - each later PDF costs `chart_pdf_price_cents` (99), paid by card first;
 *   - promoters, wardens and archons never pay.
 * Off unless `coordinator_program_settings.chart_pdf_enabled` is on; while it
 * is off the tool behaves as before (no sign-in, no count).
 *
 * `chart_pdf_uses` (service role only) holds one row per PDF a member is
 * entitled to. Nothing about the chart is stored.
 */
export type ChartPdfSettings = { enabled: boolean; priceCents: number };

export async function loadChartPdfSettings(admin: SupabaseClient): Promise<ChartPdfSettings> {
  const { data } = await admin.from("coordinator_program_settings").select("chart_pdf_enabled, chart_pdf_price_cents").eq("id", 1).maybeSingle();
  const price = Number(data?.chart_pdf_price_cents ?? 99);
  return { enabled: data?.chart_pdf_enabled === true, priceCents: Number.isFinite(price) && price >= 50 ? Math.round(price) : 99 };
}

/** Promoters "and above" make PDFs free of charge, always. */
export async function chartPdfExempt(admin: SupabaseClient, userId: string): Promise<boolean> {
  if (await isActivePromoter(admin, userId)) return true;
  const { data } = await admin.from("user_profiles").select("role").eq("id", userId).maybeSingle();
  return isAdminRank(data?.role as string | null | undefined);
}

export type ChartPdfStatus = { enabled: boolean; priceCents: number; signedIn: boolean; exempt: boolean; firstFree: boolean; credits: number };

/** What the Download button should say. Reads only. */
export async function chartPdfStatus(admin: SupabaseClient, userId: string | null | undefined): Promise<ChartPdfStatus> {
  const s = await loadChartPdfSettings(admin);
  const base = { enabled: s.enabled, priceCents: s.priceCents, signedIn: !!userId, exempt: false, firstFree: true, credits: 0 };
  if (!s.enabled || !userId) return base;
  if (await chartPdfExempt(admin, userId)) return { ...base, exempt: true };
  const { data } = await admin.from("chart_pdf_uses").select("source, used_at").eq("user_id", userId);
  const rows = data ?? [];
  return { ...base, firstFree: !rows.some((r) => r.source === "free"), credits: rows.filter((r) => r.source === "paid" && !r.used_at).length };
}

/**
 * Take one PDF for this member. Free first, then a paid one if they hold any.
 * `allowed: false` means a payment is needed first.
 */
export async function takeChartPdf(admin: SupabaseClient, userId: string): Promise<{ allowed: true; via: "exempt" | "free" | "paid" } | { allowed: false }> {
  if (await chartPdfExempt(admin, userId)) return { allowed: true, via: "exempt" };
  // The unique index allows one free row per member, so two presses at once
  // can't both be free.
  const free = await admin.from("chart_pdf_uses").insert({ user_id: userId, source: "free", used_at: new Date().toISOString() }).select("id").maybeSingle();
  if (!free.error && free.data) return { allowed: true, via: "free" };
  // 23505 = their free PDF is already used. Anything else is a real failure,
  // and must not be reported to a first-time member as "payment needed".
  if (free.error && free.error.code !== "23505") throw new Error(`chart_pdf_uses insert failed: ${free.error.message}`);
  for (let i = 0; i < 3; i++) {
    const { data: credit } = await admin.from("chart_pdf_uses").select("id").eq("user_id", userId).eq("source", "paid").is("used_at", null).order("created_at").limit(1).maybeSingle();
    if (!credit) return { allowed: false };
    // Conditional on still being unused: a second press can't spend it twice.
    const { data: spent } = await admin.from("chart_pdf_uses").update({ used_at: new Date().toISOString() }).eq("id", credit.id).is("used_at", null).select("id");
    if (spent?.length) return { allowed: true, via: "paid" };
  }
  return { allowed: false };
}

/** A paid checkout completed: one more PDF for this member. Idempotent per session. */
export async function addPaidChartPdf(admin: SupabaseClient, userId: string, stripeSessionId: string, priceCents: number | null): Promise<void> {
  const { error } = await admin.from("chart_pdf_uses").insert({ user_id: userId, source: "paid", stripe_session_id: stripeSessionId, price_cents: priceCents });
  // 23505 = this session was already recorded (a retried webhook).
  if (error && error.code !== "23505") throw new Error(`chart_pdf_uses insert failed: ${error.message}`);
}

/**
 * One chart = who, when and where. The matching words picked afterwards are
 * not part of it, so changing one never costs a second PDF. (The page keeps
 * the same idea in its own `chartKey`.)
 */
export function chartKeyOf(input: BirthChartInput): string {
  const parts = Array.isArray(input.components) ? input.components.map((c) => [c?.role, c?.original, c?.hebrew]) : [];
  const what = JSON.stringify([
    input.displayName ?? "", parts, input.date,
    input.timeAccuracy === "unknown" ? null : input.time, input.timeAccuracy,
    input.place?.lat, input.place?.lon,
  ]);
  return createHash("sha256").update(what).digest("hex");
}

const PASS_MS = 24 * 60 * 60 * 1000;
const passSecret = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const sign = (userId: string, key: string, exp: number) =>
  createHmac("sha256", passSecret()).update(`chart-pdf:${userId}:${key}:${exp}`).digest("hex");

/** A day's pass to save the same chart again without taking another PDF. */
export function chartPdfToken(userId: string, key: string): string | null {
  if (!passSecret()) return null;
  const exp = Date.now() + PASS_MS;
  return `${exp}.${sign(userId, key, exp)}`;
}

export function chartPdfTokenOk(token: unknown, userId: string, key: string): boolean {
  if (typeof token !== "string" || !passSecret()) return false;
  const [expRaw, mac] = token.split(".");
  const exp = Number(expRaw);
  if (!mac || !Number.isFinite(exp) || exp < Date.now()) return false;
  const want = Buffer.from(sign(userId, key, exp));
  const got = Buffer.from(mac);
  return want.length === got.length && timingSafeEqual(want, got);
}

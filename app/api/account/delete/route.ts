import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { serviceClient } from "@/utils/coordinator";
import { shieldForm } from "@/utils/botSignals";
import { notifyAccountDeletion } from "@/utils/alerts";

// Delete my account (2026-12-10; Google Play requires it in the app and on the
// web). An ordinary member is deleted on the spot: the auth user goes, and the
// database cascades take the profile, posts, replies, messages, check-ins and
// the rest with it; order rows stay with the customer link cleared. An account
// with money or a business attached (shop, promoter, runner, audio seller) is
// NOT deleted here — the owner is alerted and settles it first. Admin accounts
// can't be deleted from this page at all.
const OWNER_EMAIL = "cjblue27@gmail.com";
const DONE_FESTDASH = ["delivered", "declined", "canceled", "cancelled"];
const OPEN_STORE = ["authorized", "awaiting_confirmation"];

type Status =
  | { kind: "admin" }
  | { kind: "open_orders" }
  | { kind: "request"; reasons: string[] }
  | { kind: "now" };

async function deletionStatus(admin: SupabaseClient, user: User): Promise<{ status: Status; name: string }> {
  const uid = user.id;
  const { data: p } = await admin.from("user_profiles").select("username, display_name, role, vendor_id").eq("id", uid).maybeSingle();
  const name = (p?.username as string | null) || (p?.display_name as string | null) || user.email || uid;
  if (user.email === OWNER_EMAIL || p?.role === "archon" || p?.role === "warden") return { status: { kind: "admin" }, name };

  const doneList = `(${DONE_FESTDASH.join(",")})`;
  const [fdCustomer, fdRunner, storeOpen, ownVendor, ownStore, promoter, runner, seller] = await Promise.all([
    admin.from("festdash_orders").select("id", { count: "exact", head: true }).eq("customer_id", uid).not("status", "in", doneList),
    admin.from("festdash_orders").select("id", { count: "exact", head: true }).eq("driver_id", uid).not("status", "in", doneList),
    admin.from("store_orders").select("id", { count: "exact", head: true }).eq("customer_id", uid).in("status", OPEN_STORE),
    admin.from("vendors").select("id", { count: "exact", head: true }).eq("user_id", uid),
    admin.from("stores").select("id", { count: "exact", head: true }).eq("owner_user_id", uid),
    admin.from("festdash_promoters").select("user_id", { count: "exact", head: true }).eq("user_id", uid),
    admin.from("festdash_drivers").select("user_id", { count: "exact", head: true }).eq("user_id", uid),
    admin.from("artisan_sellers").select("user_id", { count: "exact", head: true }).eq("user_id", uid),
  ]);
  // A count that couldn't be read is treated as "something is there": never
  // delete on the strength of a failed check.
  const has = (r: { count: number | null; error: unknown }) => !!r.error || (r.count ?? 0) > 0;
  if (has(fdCustomer) || has(fdRunner) || has(storeOpen)) return { status: { kind: "open_orders" }, name };

  const reasons: string[] = [];
  if (p?.vendor_id || has(ownVendor) || has(ownStore)) reasons.push("a shop is linked to this account");
  if (has(promoter)) reasons.push("it is a promoter account (codes, commissions)");
  if (has(runner)) reasons.push("it is a runner account (delivery fees)");
  if (has(seller)) reasons.push("it is an audio seller account");
  return { status: reasons.length ? { kind: "request", reasons } : { kind: "now" }, name };
}

// GET — what the page should show for this person.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ signedIn: false });
  const { status } = await deletionStatus(serviceClient(), user);
  return NextResponse.json({ signedIn: true, email: user.email ?? null, kind: status.kind, reasons: status.kind === "request" ? status.reasons : [] });
}

// POST { confirm: "DELETE" } — delete, or pass the request to the owner.
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in to delete your account." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const shield = await shieldForm(req, body, "account-delete");
  if (shield.verdict !== "ok") return shield.response;
  if (String(body.confirm ?? "").trim().toUpperCase() !== "DELETE") {
    return NextResponse.json({ error: "Type DELETE to confirm." }, { status: 400 });
  }

  const admin = serviceClient();
  const { status, name } = await deletionStatus(admin, user);
  if (status.kind === "admin") return NextResponse.json({ error: "Admin accounts can't be deleted here." }, { status: 403 });
  if (status.kind === "open_orders") {
    return NextResponse.json({ error: "You have an order in progress. You can delete your account once it is finished or cancelled." }, { status: 409 });
  }
  if (status.kind === "request") {
    await notifyAccountDeletion({ who: name, email: user.email, outcome: "requested", reasons: status.reasons });
    await shield.record();
    return NextResponse.json({ ok: true, outcome: "requested" });
  }

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    // Nothing was deleted (it is one transaction). Don't leave the person stuck.
    console.error("self account delete failed:", error.message);
    await notifyAccountDeletion({ who: name, email: user.email, outcome: "requested", reasons: [`automatic deletion failed: ${error.message}`] });
    await shield.record();
    return NextResponse.json({ ok: true, outcome: "requested" });
  }
  await notifyAccountDeletion({ who: name, email: user.email, outcome: "deleted" });
  await shield.record();
  return NextResponse.json({ ok: true, outcome: "deleted" });
}

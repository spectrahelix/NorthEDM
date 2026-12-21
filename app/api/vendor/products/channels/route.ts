import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { canManageInventory } from "@/utils/marketplace";
import { resolveMyVendor } from "@/utils/myVendor";

// Sync inventory (owner, 2026-12-10). A shop has ONE item list (`products`);
// `on_marketplace` / `on_festdash` say where each item sells, and `is_food`
// says which festival line it is on: food sells on FestEats, goods on FestDash
// (utils/festLines.ts). This route reads and sets only those three switches —
// Square-synced items included, because where an item sells on NorthEDM is not
// something Square knows about.
async function me() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const mine = await resolveMyVendor(user.id);
  if (!mine) return { error: NextResponse.json({ error: "No shop linked to this account" }, { status: 403 }) };
  if (!(await canManageInventory(supabase, user))) return { error: NextResponse.json({ error: "Seller access required." }, { status: 403 }) };
  return { mine };
}

export async function GET() {
  const r = await me();
  if (r.error) return r.error;
  const { admin, vendorId, festdash } = r.mine;
  const { data, error } = await admin.from("products")
    .select("id, name, variant_label, price, image_url, is_public, status, on_marketplace, on_festdash, is_food")
    .eq("vendor_id", vendorId).order("name").order("price");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ festdash, items: data ?? [] });
}

export async function POST(req: Request) {
  const r = await me();
  if (r.error) return r.error;
  const { admin, vendorId } = r.mine;
  const body = (await req.json().catch(() => null)) as { items?: { id?: unknown; on_marketplace?: unknown; on_festdash?: unknown; is_food?: unknown }[] } | null;
  const items = Array.isArray(body?.items) ? body.items.slice(0, 1000) : [];
  if (items.length === 0) return NextResponse.json({ error: "Nothing to save." }, { status: 400 });

  // One update per combination of the three switches, always scoped to the caller's own shop.
  const groups = new Map<string, number[]>();
  for (const it of items) {
    const id = Number(it.id);
    if (!Number.isInteger(id)) continue;
    const key = `${it.on_marketplace === true ? 1 : 0}${it.on_festdash === true ? 1 : 0}${it.is_food === true ? 1 : 0}`;
    groups.set(key, [...(groups.get(key) ?? []), id]);
  }
  let saved = 0;
  for (const [key, ids] of groups) {
    const { data, error } = await admin.from("products")
      .update({ on_marketplace: key[0] === "1", on_festdash: key[1] === "1", is_food: key[2] === "1" })
      .eq("vendor_id", vendorId).in("id", ids).select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    saved += data?.length ?? 0;
  }
  return NextResponse.json({ ok: true, saved });
}

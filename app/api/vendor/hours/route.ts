import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { canManageInventory } from "@/utils/marketplace";
import { resolveMyVendor } from "@/utils/myVendor";
import { parseOpenHours, shopOpenState } from "@/utils/shopHours";

// A shop's own open/closed switch and opening hours (utils/shopHours.ts).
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
  const { data, error } = await r.mine.admin.from("vendors").select("accepting_orders, open_hours").eq("id", r.mine.vendorId).maybeSingle();
  if (error || !data) return NextResponse.json({ error: error?.message ?? "Shop not found" }, { status: 500 });
  return NextResponse.json({ accepting_orders: data.accepting_orders !== false, open_hours: parseOpenHours(data.open_hours), state: shopOpenState(data) });
}

// POST { accepting_orders: boolean, open_hours: OpenHours | null }
export async function POST(req: Request) {
  const r = await me();
  if (r.error) return r.error;
  const body = (await req.json().catch(() => null)) as { accepting_orders?: unknown; open_hours?: unknown } | null;
  if (!body || typeof body.accepting_orders !== "boolean") return NextResponse.json({ error: "Nothing to save." }, { status: 400 });
  const hours = body.open_hours == null ? null : parseOpenHours(body.open_hours);
  if (body.open_hours != null && !hours) return NextResponse.json({ error: "Those hours aren't valid. Use times like 09:00 and 22:00." }, { status: 400 });
  if (hours && hours.days.every((d) => d === null)) return NextResponse.json({ error: "Pick at least one open day, or choose Open any time." }, { status: 400 });
  const patch = { accepting_orders: body.accepting_orders, open_hours: hours };
  const { data, error } = await r.mine.admin.from("vendors").update(patch).eq("id", r.mine.vendorId).select("id");
  if (error || !data?.length) return NextResponse.json({ error: error?.message ?? "Not saved." }, { status: 500 });
  return NextResponse.json({ ok: true, state: shopOpenState(patch) });
}

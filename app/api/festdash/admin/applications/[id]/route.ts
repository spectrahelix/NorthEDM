import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

const ADMIN_EMAIL = "cjblue27@gmail.com";

function getAdminClient() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: profile } = await supabase
    .from("user_profiles").select("role").eq("id", user.id).single();
  const isAdmin =
    profile?.role === "archon" || profile?.role === "warden" || user.email === ADMIN_EMAIL;
  if (!isAdmin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const adminClient = getAdminClient();
  const { id } = await params;
  const { action } = await req.json(); // "approve" | "reject"

  if (action === "approve") {
    const { data: app } = await adminClient
      .from("festdash_vendor_applications")
      .select("vendor_id, user_id, business_name, email, product_types")
      .eq("id", id)
      .single();

    // vendor_id is copied from the applicant's profile AT APPLY TIME, so it is
    // null for anyone who applied before being granted vendor access — which,
    // until 2026-10-10, was everyone, because nothing set it. When it is
    // missing this upsert was simply skipped: the admin saw "approved" and the
    // vendor was never actually enrolled, silently. Look it up now instead.
    let vendorId: number | null = (app?.vendor_id as number | null) ?? null;
    if (!vendorId && app?.user_id) {
      const { data: prof } = await adminClient
        .from("user_profiles").select("vendor_id").eq("id", app.user_id).maybeSingle();
      vendorId = (prof?.vendor_id as number | null) ?? null;
      if (vendorId) {
        await adminClient
          .from("festdash_vendor_applications")
          .update({ vendor_id: vendorId })
          .eq("id", id);
      }
    }

    // Still none: this person only ever sent the FestDash application, which
    // creates no vendor record (2026-12-08: every brand-new US vendor hit the
    // 409 below and had to apply a second time on /marketplace/apply). Use the
    // vendor record their account already owns, or create one from this
    // application, approved and listed, and link their account to it. They
    // still aren't orderable until their FestDash listing is paid.
    if (!vendorId && app?.user_id) {
      const { data: own } = await adminClient
        .from("vendors").select("id").eq("user_id", app.user_id).order("id").limit(1).maybeSingle();
      vendorId = (own?.id as number | null) ?? null;
      if (!vendorId) {
        const { data: made, error: makeErr } = await adminClient.from("vendors").insert({
          name: app.business_name,
          email: app.email,
          business_email: app.email,
          user_id: app.user_id,
          category: "FestDash",
          description: app.product_types,
          status: "approved",
          is_public: true,
          vendor_type: "listed",
          is_founder: false,
        }).select("id").single();
        if (makeErr) return NextResponse.json({ ok: false, error: `Couldn't create the vendor record: ${makeErr.message}` }, { status: 500 });
        vendorId = made.id as number;
      }
      await Promise.all([
        adminClient.from("user_profiles").update({ vendor_id: vendorId, is_vendor: true }).eq("id", app.user_id),
        adminClient.from("festdash_vendor_applications").update({ vendor_id: vendorId }).eq("id", id),
      ]);
    }

    if (vendorId) {
      await adminClient.from("festdash_vendors").upsert({
        vendor_id: vendorId,
        user_id: app?.user_id ?? null,
        is_active: true,
      }, { onConflict: "vendor_id" });
    } else {
      // Never approve into silence. The admin needs to know this did nothing.
      return NextResponse.json({
        ok: false,
        error:
          "This application isn't tied to an account, so there is nobody to enrol. Ask them to sign in and apply again, or approve them on /admin/vendors first.",
      }, { status: 409 });
    }
    if (app?.user_id) {
      // Light up the FestDash Vendor tag on their profile.
      await adminClient.from("user_profiles")
        .update({ is_festdash_vendor: true }).eq("id", app.user_id);
    }
  }

  const { error } = await adminClient
    .from("festdash_vendor_applications")
    .update({ status: action === "approve" ? "approved" : "rejected" })
    .eq("id", id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ success: true });
}

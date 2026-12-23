import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { serviceClient } from "@/utils/coordinator";
import { getStripe } from "@/utils/stripe";
import { safeOrigin } from "@/utils/safeRedirect";
import { chartPdfStatus, loadChartPdfSettings, takeChartPdf } from "@/utils/chartPdf";

// Birth chart PDF pricing — see utils/chartPdf.ts. The calculation itself
// (../calculate) is never charged for and never needs an account.
export const dynamic = "force-dynamic";

const TOOL_PATH = "/apps-and-tools/astrology-hebrew-numerology";

// GET — what the Download PDF button should say for this visitor.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return NextResponse.json(await chartPdfStatus(serviceClient(), user?.id));
}

// POST { action: "use" }      — take one PDF (free first, then a paid one).
// POST { action: "checkout" } — start a card payment for one more PDF.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const admin = serviceClient();
  const settings = await loadChartPdfSettings(admin);
  if (!settings.enabled) return NextResponse.json({ allowed: true, via: "open" });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to download your PDF. Your first one is free.", signIn: true }, { status: 401 });

  if (body.action === "use") {
    const r = await takeChartPdf(admin, user.id);
    if (r.allowed) return NextResponse.json(r);
    return NextResponse.json({ allowed: false, needPayment: true, priceCents: settings.priceCents }, { status: 402 });
  }

  if (body.action === "checkout") {
    const origin = safeOrigin(null, req.url);
    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: settings.priceCents,
          product_data: { name: "Birth chart PDF", description: "One PDF export from the NorthEDM Astrology and Hebrew Numerology Calculator." },
        },
      }],
      customer_email: user.email ?? undefined,
      success_url: `${origin}${TOOL_PATH}?pdf=paid`,
      cancel_url: `${origin}${TOOL_PATH}?pdf=cancelled`,
      // No order_id / client_reference_id: the shop webhook keys on those.
      metadata: { kind: "chart_pdf", user_id: user.id },
    });
    return NextResponse.json({ url: session.url });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}

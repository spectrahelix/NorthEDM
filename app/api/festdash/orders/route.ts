import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { getStripe, platformFeeCents } from "@/utils/stripe";

import { isLocalMethod, isLocalRail, isWalletMethod, minRunnerFeeCents, platformShareBps, walletNumberFor } from "@/utils/gambiaPay";
import { activeSubscription, coordinatorFor, loadSplitSettings } from "@/utils/coordinator";
import { festdashListingActive } from "@/utils/billing";
import { activePass, loadFeeSettings, serviceFeeCents } from "@/utils/festdashPass";
import { createPaymentRequest, WAYCHIT_MAX_GMD, waychitCharge, waychitState } from "@/utils/waychit";
import { safeOrigin } from "@/utils/safeRedirect";
import { loadLocalRules, transferFeeCents } from "@/utils/localRules";
import { rate } from "@/utils/fx";
import { hasStock } from "@/utils/stock";
import { shopOpenState } from "@/utils/shopHours";
import { lineInfo } from "@/utils/festLines";
// Stripe's minimum chargeable amount (USD). Below this we can't run a card.
const STRIPE_MIN_CENTS = 50;

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const {
    vendorId, eventName, campgroundZone, campsiteNotes,
    campsitePhotoUrl, deliveryWindow, items, customerName,
    customerPhone, campground, subCampground, campsiteRow, tent,
    licensePlate, carPhotoUrl, customerLat, customerLng,
    promoCode, paymentMethod, runnerFeeCents, fulfillment,
  } = body;
  // FestEats (food) or FestDash (goods). An order holds one line's items only.
  const line = lineInfo(body.line);

  // Pickup (2026-11-03): the customer collects at the shop. No campsite, no
  // runner, no runner fee; the 4-digit code is given at the counter.
  const pickup = fulfillment === "pickup";
  if (!vendorId || !items?.length || (!pickup && (!eventName || !campgroundZone || !deliveryWindow))) {
    return NextResponse.json({ error: "Missing required fields." }, { status: 400 });
  }

  const admin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  // The vendor must be live on FestDash and visible to the public. The order
  // page only lists such vendors, but a crafted request could name a hidden
  // ("lights out") one — this is the check that actually enforces it.
  const vid = Number(vendorId);
  const [{ data: vendorRow }, { data: fdRow }] = await Promise.all([
    admin.from("vendors").select("id, status, is_public, suspended_at, coordinator_user_id, currency, fulfillment_modes, accepting_orders, open_hours").eq("id", vid).maybeSingle(),
    admin.from("festdash_vendors").select("vendor_id").eq("vendor_id", vid).eq("is_active", true).maybeSingle(),
  ]);
  if (!vendorRow || vendorRow.status !== "approved" || !vendorRow.is_public || vendorRow.suspended_at || !fdRow) {
    return NextResponse.json({ error: "This vendor isn't taking FestDash orders right now." }, { status: 403 });
  }
  // The shop's own switch and opening hours (utils/shopHours.ts).
  const openState = shopOpenState(vendorRow);
  if (!openState.open) {
    return NextResponse.json({ error: `This shop is closed right now (${openState.note}). Your order wasn't placed.` }, { status: 409 });
  }

  // A shop on the local rail (a coordinator AND a non-USD currency — see
  // isLocalRail) is paid through its purse keeper's mobile wallet or in cash on
  // delivery — never a card — and is open only while its monthly fee is
  // current. A USD vendor with a coordinator stays on card checkout. The wallet
  // number is snapshotted onto the order so the customer always sees the number
  // that was current when they ordered.
  // The shop decides which fulfilment it offers (both | pickup | delivery).
  const modes = String(vendorRow.fulfillment_modes ?? "both");
  if (pickup && modes === "delivery") return NextResponse.json({ error: "This shop delivers only." }, { status: 400 });
  if (!pickup && modes === "pickup") return NextResponse.json({ error: "This shop is pickup only right now." }, { status: 400 });
  const local = isLocalRail(vendorRow);
  const currency = String(vendorRow.currency || "USD");
  // A card on a local-rail shop (2026-11-03): charged in the shop's currency
  // to NorthEDM's Stripe, held until delivery like any card order. Stripe can't
  // pay a Gambian shop or runner, so at delivery the shop's share, the
  // coordinator's share and the runner fee are booked as owed BY the owner and
  // sent to the coordinator to disburse (collected_by = 'owner').
  const localCard = local && paymentMethod === "card";
  // Waychit (2026-11-04): Wave / QMoney / Afrimoney paid on Waychit's page into
  // NorthEDM's own merchant account; confirmed by its signed webhook, not by
  // the coordinator. Offered only while the owner has it switched on, and only
  // in dalasi (Waychit is GMD-only). utils/waychit.ts.
  const waychit = local && paymentMethod === "waychit" ? await waychitState(admin) : null;
  if (waychit && (!waychit.enabled || currency !== "GMD")) {
    return NextResponse.json({ error: "Paying through Waychit isn't available yet — pick another way to pay." }, { status: 400 });
  }
  const localWaychit = !!waychit;
  // Interim rule (2026-11-05, utils/localRules.ts): Gambian shops take card /
  // Google Pay only, plus a transfer fee for the owner's Remitly cost.
  const localRules = local ? await loadLocalRules(admin) : null;
  // Dollar stablecoins (2026-12-11, utils/localRules.ts): paid from the
  // customer's own wallet on Stripe's page, settled to NorthEDM in USD. Like a
  // card on a local-rail shop, the money sits with NorthEDM and the shares are
  // booked as owed by the owner at delivery. It can't be held, so it is
  // charged now and refunded if the shop declines (orders/[id]).
  const localCrypto = local && paymentMethod === "crypto";
  if (localCrypto && !localRules?.cryptoEnabled) {
    return NextResponse.json({ error: "Paying with crypto isn't available yet — pick another way to pay." }, { status: 400 });
  }
  if (localRules && !localRules.walletsEnabled && !localCard && !localCrypto) {
    return NextResponse.json({ error: "For now this shop takes card or Google Pay only." }, { status: 400 });
  }
  // Wallet orders that wait for the coordinator's manual confirmation.
  const manualWallet = local && !localCard && !localWaychit && !localCrypto;
  let payTo: string | null = null;
  if (local) {
    // Cash on delivery was removed on 2026-11-02 (owner's decision): an order
    // reaches the shop only after its payment is confirmed, and cash skipped
    // that gate. Old cash orders keep their status values for history.
    if (!isWalletMethod(paymentMethod) && !localCard && !localWaychit && !localCrypto) {
      return NextResponse.json({ error: "Choose how you'll pay: Wave, QMoney, Afrimoney or card." }, { status: 400 });
    }
    const sub = await activeSubscription(admin, vid);
    if (!sub) return NextResponse.json({ error: "This shop's FestDash listing isn't active right now." }, { status: 403 });
    if (isWalletMethod(paymentMethod)) {
      const purse = await coordinatorFor(admin, vendorRow.coordinator_user_id as string);
      payTo = walletNumberFor(purse, paymentMethod);
      if (!payTo) {
        return NextResponse.json({ error: `${paymentMethod} isn't set up for this shop yet — pick another way to pay.` }, { status: 400 });
      }
    }
  } else {
    if (paymentMethod && paymentMethod !== "card") {
      return NextResponse.json({ error: "This vendor takes card payments only." }, { status: 400 });
    }
    // Card-rail vendors must hold an active monthly FestDash listing.
    const listed = await festdashListingActive(admin, [vid]);
    if (!listed.has(vid)) return NextResponse.json({ error: "This vendor's FestDash listing isn't active right now." }, { status: 403 });
  }

  // Re-price every line from the database. The browser's prices and total are
  // ignored — they used to be trusted, so an edited request could have bought
  // an $85 item for a cent. Lines are matched by product_id (what the order
  // page sends now) or, for a page loaded before that change, by name within
  // this vendor's menu. The stored line carries product_id so the payment
  // webhook can take the stock down, which it was silently failing to do.
  const { data: menu } = await admin
    .from("products")
    .select("id, name, price, inventory_count")
    .eq("vendor_id", vid)
    .eq("is_public", true)
    .eq("status", "published")
    .eq("on_festdash", true)
    .eq("is_food", line.food);
  const byId = new Map((menu ?? []).map((m) => [Number(m.id), m]));
  const byName = new Map((menu ?? []).map((m) => [String(m.name ?? "").trim().toLowerCase(), m]));
  const lines: { product_id: number; name: string; qty: number; price: number }[] = [];
  for (const raw of items as { product_id?: unknown; id?: unknown; name?: unknown; qty?: unknown }[]) {
    const qty = Math.floor(Number(raw?.qty) || 0);
    if (qty < 1) return NextResponse.json({ error: "Each item needs a quantity of at least 1." }, { status: 400 });
    const m = byId.get(Number(raw.product_id ?? raw.id)) ?? byName.get(String(raw.name ?? "").trim().toLowerCase());
    if (!m) {
      return NextResponse.json(
        { error: `“${String(raw.name ?? "An item")}” isn't on this vendor's menu any more — please refresh and try again.` },
        { status: 400 }
      );
    }
    if (!hasStock(m, qty)) {
      return NextResponse.json({ error: `Only ${m.inventory_count ?? 0} of “${m.name}” left.` }, { status: 400 });
    }
    lines.push({ product_id: Number(m.id), name: String(m.name), qty, price: Math.round(Number(m.price) * 100) });
  }
  const grossCents = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  if (grossCents <= 0) return NextResponse.json({ error: "Your cart is empty." }, { status: 400 });

  // Apply a commission code if supplied. The customer gets percent_off the
  // vendor's items; the same amount is booked as commission to NorthEDM (the
  // vendor absorbs both). Re-validated here server-side — the client preview
  // is not trusted. The code's redemption count is claimed with an optimistic
  // update so it can't exceed max_redemptions under concurrency.
  let discountCents = 0;
  let commissionCents = 0;
  let promoCodeId: string | null = null;
  let claimedTimes = 0;
  const promo = typeof promoCode === "string" ? promoCode.trim() : "";
  if (promo) {
    const { data: pc } = await admin
      .from("festdash_promo_codes")
      .select("id, percent_off, vendor_id, active, expires_at, max_redemptions, times_redeemed")
      .ilike("code", promo)
      .maybeSingle();

    const invalid =
      !pc || !pc.active || pc.vendor_id !== Number(vendorId) ||
      (pc.expires_at && new Date(pc.expires_at) < new Date()) ||
      (pc.max_redemptions != null && pc.times_redeemed >= pc.max_redemptions);
    if (invalid) {
      return NextResponse.json({ error: "Promo code is not valid." }, { status: 400 });
    }

    const { data: claimed } = await admin
      .from("festdash_promo_codes")
      .update({ times_redeemed: pc!.times_redeemed + 1 })
      .eq("id", pc!.id)
      .eq("times_redeemed", pc!.times_redeemed) // optimistic lock
      .select("id, times_redeemed")
      .maybeSingle();
    if (!claimed) {
      return NextResponse.json({ error: "Promo code just became unavailable — try again." }, { status: 409 });
    }

    discountCents = Math.floor((grossCents * pc!.percent_off) / 100);
    commissionCents = discountCents;
    promoCodeId = pc!.id;
    claimedTimes = claimed.times_redeemed;
  }

  // Store credit is NOT accepted on FestDash orders (owner's decision,
  // 2026-11-02). Credit is NorthEDM's own liability; on an independent vendor's
  // order the credit-covered part never reached the vendor through Stripe, so a
  // credit-paid order was delivered and never paid for, with nothing recording
  // the debt. Credit stays spendable on NorthEDM's own shop and avatar items.
  // A `useCredit` flag from an older client is ignored; the columns stay so old
  // orders still read correctly.
  const discountedCents = grossCents - discountCents;
  const creditCents = 0;
  // Runner fee: the customer's pick, never below 10% of the items. It rides on
  // top of the items and goes to the runner in full (utils/runnerPay.ts).
  const runnerFee = pickup ? 0 : Math.max(minRunnerFeeCents(discountedCents), Math.floor(Number(runnerFeeCents) || 0));
  // Service fee (2026-11-04): NorthEDM's, on top of the items — 5%, at least
  // $1 on USD orders — waived while the customer holds a FestDash pass. It is
  // outside the shop's split, like the runner fee (utils/festdashPass.ts).
  const [feeSettings, pass] = await Promise.all([loadFeeSettings(admin), activePass(admin, user.id)]);
  const serviceFee = serviceFeeCents(discountedCents, currency, feeSettings, !!pass);
  // The owner's fee on top: the transfer fee on a card order, the crypto
  // processing fee on a stablecoin order. Same column, same treatment.
  const remitFee = localRules && (localCard || localCrypto) ? transferFeeCents(discountedCents + runnerFee + serviceFee, currency, localCrypto ? localRules.cryptoFeeBps : localRules.remitFeeBps) : 0;
  const netCents = discountedCents + runnerFee + serviceFee + remitFee;

  // Delivery confirmation code = last 4 digits of the customer's phone
  const phoneDigits = String(customerPhone ?? "").replace(/\D/g, "");
  const confirmationCode = phoneDigits.length >= 4 ? phoneDigits.slice(-4) : null;

  // Service role: ordinary sessions can't insert order rows (closed in the
  // 2026-11-01 hardening); every check above is what stands in for that.
  const { data, error } = await admin
    .from("festdash_orders")
    .insert([{
      vendor_id: Number(vendorId),
      customer_id: user.id,
      customer_name: customerName || user.email?.split("@")[0] || "Guest",
      customer_email: user.email,
      event_name: pickup ? (eventName || "Pickup") : eventName,
      campground_zone: pickup ? "Pick up at the shop" : campgroundZone,
      campsite_notes: campsiteNotes || null,
      campsite_photo_url: campsitePhotoUrl || null,
      campground: campground || null,
      sub_campground: subCampground || null,
      campsite_row: campsiteRow || null,
      tent: tent || null,
      car_photo_url: carPhotoUrl || null,
      license_plate: licensePlate || null,
      customer_phone: customerPhone || null,
      confirmation_code: confirmationCode,
      customer_lat: typeof customerLat === "number" ? customerLat : null,
      customer_lng: typeof customerLng === "number" ? customerLng : null,
      delivery_window: pickup ? (deliveryWindow || "ASAP") : deliveryWindow,
      fulfillment: pickup ? "pickup" : "delivery",
      line: line.key,
      items: lines,
      total_cents: netCents,
      runner_fee_cents: runnerFee,
      service_fee_cents: serviceFee,
      remit_fee_cents: remitFee,
      store_credit_cents: creditCents,
      discount_cents: discountCents,
      commission_cents: commissionCents,
      promo_code: promo || null,
      promo_code_id: promoCodeId,
      // Hold new orders out of the vendor queue until the card is authorized.
      // The webhook / confirm step promotes them to "pending" once escrowed.
      status: manualWallet ? (paymentMethod === "cash" ? "pending" : "awaiting_confirmation") : "awaiting_payment",
      payment_status: manualWallet ? (paymentMethod === "cash" ? "cod" : "awaiting_confirmation") : localWaychit ? "awaiting_payment" : "unpaid",
      paid: false,
      payment_method: manualWallet ? paymentMethod : localWaychit ? "waychit" : localCrypto ? "crypto" : "card",
      payment_to: payTo,
      currency,
    }])
    .select()
    .single();

  if (error) {
    // Release the promo redemption we optimistically claimed.
    if (promoCodeId) {
      await admin.from("festdash_promo_codes")
        .update({ times_redeemed: claimedTimes - 1 })
        .eq("id", promoCodeId);
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Record the commission redemption.
  if (promoCodeId) {
    await admin.from("festdash_promo_redemptions").insert({
      code_id: promoCodeId,
      order_id: data.id,
      customer_id: user.id,
      discount_cents: discountCents,
      commission_cents: commissionCents,
    });
  }

  // Local-rail orders stop here: no card, no escrow. A wallet order waits for
  // the purse keeper's confirmation (/festdash/purse); a cash order goes
  // straight into the shop's queue and settles at handover.
  if (manualWallet) {
    return NextResponse.json({ order: data });
  }

  // Waychit: send the customer to Waychit's page for the order total plus the
  // processing fee (shown as its own line; the shop's split is untouched).
  if (localWaychit && waychit) {
    const { chargeGmd, processingFeeCents } = waychitCharge(Number(data.total_cents), waychit.fee_bps);
    if (chargeGmd > WAYCHIT_MAX_GMD) {
      await admin.from("festdash_orders").delete().eq("id", data.id);
      return NextResponse.json({ error: `Waychit takes up to D${WAYCHIT_MAX_GMD.toLocaleString()} per payment.` }, { status: 400 });
    }
    const site = safeOrigin(null, req.url);
    try {
      const pr = await createPaymentRequest({
        amountGmd: chargeGmd, description: `${line.name} order ${String(data.id).slice(0, 8)}`, clientReference: String(data.id).replace(/-/g, ""),
        successRedirectUrl: `${site}/festdash/track/${data.id}?paid=1`, failureRedirectUrl: `${site}/festdash/order?canceled=${data.id}`,
        metadata: { kind: "festdash", orderId: String(data.id) },
      });
      await admin.from("festdash_orders").update({ waychit_request_id: pr.id, processing_fee_cents: processingFeeCents }).eq("id", data.id);
      return NextResponse.json({ order: { ...data, processing_fee_cents: processingFeeCents }, checkoutUrl: pr.waychitLaunchUrl });
    } catch (e) {
      console.error("waychit payment request failed:", e);
      await admin.from("festdash_orders").delete().eq("id", data.id);
      return NextResponse.json({ error: "Couldn't open Waychit. Please try again or pick another way to pay." }, { status: 502 });
    }
  }

  // The amount owed on the card after any code discount.
  const dueCents = data.total_cents as number;

  // Nothing to charge (a 100% code) → straight into the queue, no escrow. The
  // status value predates the no-credit rule and is kept for old rows.
  if (dueCents <= 0) {
    await admin
      .from("festdash_orders")
      .update({ paid: true, payment_status: "paid_credit", status: "pending" })
      .eq("id", data.id);
    data.paid = true;
    data.payment_status = "paid_credit";
    data.status = "pending";
    return NextResponse.json({ order: data });
  }

  // Stripe's floor is about US$0.50 in any currency; non-USD uses a generous
  // 50.00 in the shop's currency so a tiny GMD order can't fail at Stripe.
  const minCents = currency === "USD" ? STRIPE_MIN_CENTS : 5000;
  if (dueCents < minCents) {
    // Can't run a sub-$0.50 card. Roll back the order so it isn't orphaned.
    await admin.from("festdash_orders").delete().eq("id", data.id);
    return NextResponse.json(
      { error: `Card orders must be at least ${currency === "USD" ? "$" : currency + " "}${(minCents / 100).toFixed(2)}.` },
      { status: 400 }
    );
  }

  // Escrow via Stripe Checkout with MANUAL CAPTURE: the customer's card is
  // authorized (held) now, and only captured when the driver confirms delivery.
  // If the vendor has an onboarded Connect account, the charge is a destination
  // transfer minus FestDash's share — owner % + coordinator % from
  // coordinator_program_settings, 10% by default, so the vendor keeps 90% — and
  // capture pays the vendor directly. The coordinator's part of that share is
  // booked to them at delivery (orders/[id]) and paid out by the commissions
  // cron after the hold window. If the vendor has no Connect account, funds are
  // held on the platform and settled to the vendor manually.
  const { data: fv } = await admin
    .from("festdash_vendors")
    .select("stripe_account_id")
    .eq("vendor_id", Number(vendorId))
    .maybeSingle();
  // Never a destination transfer on the local rail: the funds stay with
  // NorthEDM and are disbursed through the coordinator (see localCard above).
  const vendorAccount = localCard || localCrypto ? null : (fv?.stripe_account_id as string | null) || null;

  const itemSummary = lines
    .map((i) => `${i.qty}× ${i.name}`)
    .join(", ")
    .slice(0, 250);

  // A stablecoin order is charged in US dollars (the only currency Stripe
  // presents crypto in) at today's rate, and can't be authorised-then-captured.
  let toPay = (cents: number) => cents;
  let payCurrency = currency.toLowerCase();
  if (localCrypto && currency !== "USD") {
    const fx = await rate(currency, "USD");
    if (!fx || fx.fallback) {
      // No live rate: don't guess what to charge.
      await admin.from("festdash_orders").delete().eq("id", data.id);
      return NextResponse.json({ error: "Couldn't get today's exchange rate for a crypto payment. Try again in a few minutes, or pay by card." }, { status: 503 });
    }
    toPay = (cents: number) => Math.round(cents * fx.rate);
    payCurrency = "usd";
  }
  const paymentIntentData: Record<string, unknown> = {
    ...(localCrypto ? {} : { capture_method: "manual" }),
    metadata: { festdash_order_id: data.id, vendor_id: String(vendorId), customer_id: user.id, rail: localCrypto ? "local_crypto" : localCard ? "local_card" : "card" },
  };
  if (vendorAccount) {
    // Platform share of the ITEMS, plus the whole runner fee (transferred to
    // the runner at the delivery code) and the whole service fee (NorthEDM's).
    const splits = await loadSplitSettings(admin);
    paymentIntentData.application_fee_amount = platformFeeCents(dueCents - runnerFee - serviceFee, platformShareBps(splits, !pickup)) + runnerFee + serviceFee;
    paymentIntentData.transfer_data = { destination: vendorAccount };
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
  try {
    const stripe = getStripe();
    const payLines = [
        { cents: dueCents - runnerFee - serviceFee - remitFee, name: `${line.name} order — ${pickup ? "pickup" : eventName}`, description: itemSummary || undefined },
        { cents: runnerFee, name: "Runner fee", description: "Goes to your runner in full" },
        { cents: serviceFee, name: "Service fee", description: "Waived with a FestDash pass" },
        localCrypto
          ? { cents: remitFee, name: "Crypto processing fee", description: "Covers the cost of taking and passing on a crypto payment" }
          : { cents: remitFee, name: "Transfer fee", description: "Sending the shop its share in The Gambia" },
      ].filter((l) => l.cents > 0).map((l) => ({ ...l, pay: toPay(l.cents) }));
    const chargedCents = payLines.reduce((sum, l) => sum + l.pay, 0);
    if (localCrypto && chargedCents < 100) {
      await admin.from("festdash_orders").delete().eq("id", data.id);
      return NextResponse.json({ error: "Crypto orders must come to at least US$1.00." }, { status: 400 });
    }
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      ...(localCrypto ? { payment_method_types: ["crypto" as const] } : {}),
      // Items, runner fee and service fee as separate lines so the Stripe
      // receipt shows what each part is (same total as dueCents).
      line_items: payLines.map((l) => ({
        quantity: 1,
        price_data: { currency: payCurrency, unit_amount: l.pay, product_data: { name: l.name, description: l.description } },
      })),
      payment_intent_data: paymentIntentData,
      customer_email: user.email ?? undefined,
      success_url: `${origin}/festdash/track/${data.id}?paid=1`,
      cancel_url: `${origin}${line.path}/order?canceled=${data.id}`,
      metadata: { festdash_order_id: data.id },
      client_reference_id: data.id,
    });

    await admin
      .from("festdash_orders")
      .update({ payment_status: "awaiting_payment", stripe_checkout_session: session.id, ...(localCrypto ? { charged_currency: payCurrency.toUpperCase(), charged_cents: chargedCents } : {}) })
      .eq("id", data.id);

    return NextResponse.json({ order: data, checkoutUrl: session.url });
  } catch (e) {
    // Payment setup failed — remove the unpaid order so it doesn't linger.
    console.error("festdash checkout error:", e);
    await admin.from("festdash_orders").delete().eq("id", data.id);
    return NextResponse.json(
      { error: "Couldn't start secure payment. Please try again." },
      { status: 502 }
    );
  }
}

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("festdash_orders")
    .select("*")
    .eq("customer_id", user.id)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ orders: data ?? [] });
}

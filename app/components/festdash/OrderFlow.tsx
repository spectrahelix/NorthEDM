"use client";
import { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ACCEPT_WEB_IMAGES, toWebImage } from "@/utils/webImage";
import { ProductThumb } from "@/app/components/ProductThumb";
import { MessageSellerLink } from "@/app/components/MessageSellerLink";

import LiveMap from "@/app/components/festdash/LiveMap";
import { formatMoney } from "@/utils/money";
import { METHOD_LABEL, RUNNER_FEE_CHOICES_BPS, WALLET_METHODS, isLocalRail, minRunnerFeeCents, walletNumberFor, whatsappLink, type LocalMethod, type VendorPayments } from "@/utils/gambiaPay";
import { PaymentTimingNote } from "@/app/components/festdash/PaymentTimingNote";
import { serviceFeeCents } from "@/utils/festdashPass";
import { FEST_LINES, type FestLine } from "@/utils/festLines";
import { waychitCharge } from "@/utils/waychitFee";
import { IntlPaymentNote } from "@/app/components/IntlPaymentNote";
import { transferFeeCents } from "@/utils/localRules";
type Vendor = {
  id: number; name: string; category: string; description: string;
  coordinator_user_id?: string | null; region?: string | null; currency?: string | null; whatsapp_number?: string | null;
  payments?: VendorPayments; pickup_location?: string | null; area?: string | null; fulfillment_modes?: string | null;
  open?: boolean; open_note?: string;
};
type MenuItem = { id: number; name: string; description: string; price: number; image_url: string | null; category: string };
type CartItem = MenuItem & { qty: number };

const NE_EVENTS = [
  "Elements Music & Arts Festival",
  "Rootwire Transformational Arts Festival",
  "Disc Jam Music Festival",
  "Strange Creek Campout",
  "Wormtown Music Festival",
  "Resonance Music Festival",
  "Catskill Chill Music Festival",
  "Local Market / Other",
];

const PICKUP_WINDOWS = ["ASAP", "In 30 minutes", "In 1 hour", "In 2 hours", "Later today"];
const DELIVERY_WINDOWS = [
  "ASAP (next 30 min)",
  "30 min – 1 hour",
  "1:00 – 1:30 PM", "1:30 – 2:00 PM",
  "2:00 – 2:30 PM", "2:30 – 3:00 PM",
  "3:00 – 3:30 PM", "3:30 – 4:00 PM",
  "4:00 – 4:30 PM", "4:30 – 5:00 PM",
  "5:00 – 5:30 PM", "5:30 – 6:00 PM",
  "6:00 – 6:30 PM", "6:30 – 7:00 PM",
  "7:00 – 7:30 PM", "7:30 – 8:00 PM",
  "8:00 – 9:00 PM", "9:00 – 10:00 PM",
];

// The order page of both lines (utils/festLines.ts): /festdash/order sells a
// shop's goods, /festeats/order its food. Everything else is the same flow.
export function OrderFlow({ line = "festdash" }: { line?: FestLine }) {
  const L = FEST_LINES[line];
  const router = useRouter();
  const supabase = createClient();

  const [step, setStep] = useState(1);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [selectedVendor, setSelectedVendor] = useState<Vendor | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [canMessageSeller, setCanMessageSeller] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [loadingVendors, setLoadingVendors] = useState(true);
  const [loadingMenu, setLoadingMenu] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Delivery info
  const [eventName, setEventName] = useState("");
  const [customEvent, setCustomEvent] = useState("");
  const [campground, setCampground] = useState("");
  const [subCampground, setSubCampground] = useState("");
  const [campsiteRow, setCampsiteRow] = useState("");
  const [tent, setTent] = useState("");
  const [campsiteNotes, setCampsiteNotes] = useState("");
  const [campsitePhotoUrl, setCampsitePhotoUrl] = useState("");
  const [carPhotoUrl, setCarPhotoUrl] = useState("");
  const [licensePlate, setLicensePlate] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryWindow, setDeliveryWindow] = useState("");
  const [fulfillment, setFulfillment] = useState<"delivery" | "pickup">("delivery");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingCar, setUploadingCar] = useState(false);
  const [customerLat, setCustomerLat] = useState<number | null>(null);
  const [customerLng, setCustomerLng] = useState<number | null>(null);
  const [showMap, setShowMap] = useState(false);
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState("");

  const [paymentMethod, setPaymentMethod] = useState<LocalMethod | "card" | "waychit" | "crypto" | null>(null);
  // Runner fee: the customer's pick for the runner, 10% of the items minimum.
  const [runnerPctBps, setRunnerPctBps] = useState<number>(1000);
  const [runnerCustom, setRunnerCustom] = useState<string>("");

  // Promo / commission code
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState<{ code: string; discountCents: number; percentOff: number } | null>(null);
  const [promoError, setPromoError] = useState("");
  const [validatingPromo, setValidatingPromo] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setAuthed(false); setLoadingVendors(false); return; }
      setAuthed(true);
      // Auto-fill name + phone from the user's saved profile personal info.
      // Personal details come back only to their owner, through the RPC.
      const { data: me } = await supabase.rpc("my_private_profile");
      const mine = (me ?? {}) as { full_name?: string | null; phone?: string | null };
      setCustomerName(mine.full_name || (user.email ? user.email.split("@")[0] : ""));
      if (mine.phone) setCustomerPhone(mine.phone);

      const res = await fetch(`/api/festdash/vendors?line=${line}`);
      const json = await res.json();
      const list = json.vendors ?? [];
      setVendors(list);
      setLoadingVendors(false);

      // Deep link: <line>/order?vendor=<id> jumps straight into that vendor's menu.
      const pv = new URLSearchParams(window.location.search).get("vendor");
      if (pv) {
        const match = list.find((v: Vendor) => String(v.id) === pv);
        if (match) selectVendor(match);
      }

    })();
  }, [supabase, line]);

  async function selectVendor(vendor: Vendor) {
    setSelectedVendor(vendor);
    setCart([]);
    setLoadingMenu(true);
    const res = await fetch(`/api/festdash/menu/${vendor.id}?line=${line}`);
    const json = await res.json();
    setMenuItems(json.items ?? []);
    setCanMessageSeller(json.canMessageSeller === true);
    setLoadingMenu(false);
    setStep(2);
    if ((vendor.fulfillment_modes ?? "both") === "pickup") { setFulfillment("pickup"); setDeliveryWindow("ASAP"); }
  }

  function adjustCart(item: MenuItem, delta: number) {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (!existing && delta > 0) return [...prev, { ...item, qty: 1 }];
      return prev
        .map((c) => c.id === item.id ? { ...c, qty: c.qty + delta } : c)
        .filter((c) => c.qty > 0);
    });
  }

  function qtyFor(id: number) {
    return cart.find((c) => c.id === id)?.qty ?? 0;
  }

  const cartTotal = cart.reduce((sum, c) => sum + c.price * c.qty, 0);
  const cartTotalCents = Math.round(cartTotal * 100);
  const promoDiscountCents = promo ? Math.min(promo.discountCents, cartTotalCents) : 0;
  const discountedCents = cartTotalCents - promoDiscountCents;
  // Store credit is not accepted on FestDash orders (it is NorthEDM's liability,
  // and a vendor would never be paid for the credit-covered part).
  const netTotalCents = discountedCents;
  const runnerMinCents = minRunnerFeeCents(discountedCents);
  const runnerCustomCents = runnerCustom.trim() ? Math.round(Number(runnerCustom) * 100) : NaN;
  const runnerFeeCents = Number.isFinite(runnerCustomCents)
    ? Math.max(runnerMinCents, runnerCustomCents)
    : Math.max(runnerMinCents, Math.round((discountedCents * runnerPctBps) / 10000));

  // Coordinator-region shops: local rails, local currency.
  const local = isLocalRail(selectedVendor);
  const currency = selectedVendor?.currency ?? "USD";
  const money = (cents: number) => formatMoney(cents, currency);
  // Interim rule (utils/localRules.ts): Gambian shops take card / Google Pay
  // only for now, plus a transfer fee covering the owner's Remitly cost.
  const [localRules, setLocalRules] = useState<{ walletsEnabled: boolean; remitFeeBps: number; cryptoEnabled: boolean; cryptoFeeBps: number } | null>(null);
  useEffect(() => {
    if (!local) return;
    fetch(`/api/local-rules`).then((r) => r.json())
      .then((j) => {
        setLocalRules({ walletsEnabled: !!j.walletsEnabled, remitFeeBps: Number(j.remitFeeBps ?? 0), cryptoEnabled: !!j.cryptoEnabled, cryptoFeeBps: Number(j.cryptoFeeBps ?? 0) });
        if (!j.walletsEnabled) setPaymentMethod("card"); // the only way to pay for now
      }).catch(() => {});
  }, [local, currency]);
  const walletsOff = local && localRules !== null && !localRules.walletsEnabled;
  const walletOptions = walletsOff ? [] : WALLET_METHODS.filter((m) => !!walletNumberFor(selectedVendor?.payments, m));
  const whatsappTo = selectedVendor?.payments?.whatsapp ?? selectedVendor?.whatsapp_number ?? null;
  const modes = selectedVendor?.fulfillment_modes ?? "both";
  const pickupOnly = modes === "pickup", deliveryOnly = modes === "delivery";
  const pickup = pickupOnly ? true : deliveryOnly ? false : fulfillment === "pickup";
  // Service fee (5%, $1 minimum on USD) — none while the customer holds a
  // FestDash pass. The server recomputes it; this is the same rule for display.
  const [feeInfo, setFeeInfo] = useState<{ bps: number; min: number; passEnds: string | null } | null>(null);
  useEffect(() => {
    fetch("/api/festdash/pass").then((r) => r.json()).then((j) => setFeeInfo({ bps: Number(j.service_fee_bps ?? 0), min: Number(j.service_fee_min_cents ?? 0), passEnds: j.active?.ends_at ?? null })).catch(() => {});
  }, []);
  const serviceFee = feeInfo ? serviceFeeCents(discountedCents, currency, { service_fee_bps: feeInfo.bps, service_fee_min_cents: feeInfo.min, festdash_passes: [] }, !!feeInfo.passEnds) : 0;
  // Waychit (Wave / QMoney / Afrimoney into NorthEDM's account): shown only
  // while the owner has it switched on; its 3% is the customer's, on its own line.
  const [waychit, setWaychit] = useState<{ enabled: boolean; fee_bps: number } | null>(null);
  useEffect(() => {
    fetch("/api/waychit/status").then((r) => r.json()).then((j) => setWaychit({ enabled: !!j.enabled, fee_bps: Number(j.fee_bps ?? 300) })).catch(() => {});
  }, []);
  const waychitOn = !!waychit?.enabled && local && currency === "GMD" && !walletsOff;
  // Dollar stablecoins (utils/localRules.ts): offered only while the owner has it switched on.
  const cryptoOn = local && !!localRules?.cryptoEnabled;
  const payByCrypto = cryptoOn && paymentMethod === "crypto";
  const remitFeeCents = local && localRules && (paymentMethod === "card" || payByCrypto) ? transferFeeCents(discountedCents + (pickup ? 0 : runnerFeeCents) + serviceFee, currency, payByCrypto ? localRules.cryptoFeeBps : localRules.remitFeeBps) : 0;
  const beforeProcessing = (local ? discountedCents : netTotalCents) + (pickup ? 0 : runnerFeeCents) + serviceFee + remitFeeCents;
  const processingFeeCents = waychitOn && paymentMethod === "waychit" ? waychitCharge(beforeProcessing, waychit!.fee_bps).processingFeeCents : 0;
  const payableCents = beforeProcessing + processingFeeCents;

  async function applyPromo() {
    if (!promoInput.trim() || !selectedVendor) return;
    setValidatingPromo(true);
    setPromoError("");
    const res = await fetch("/api/festdash/promo-codes/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: promoInput.trim(), vendorId: selectedVendor.id, subtotalCents: cartTotalCents }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.valid) {
      setPromo(null);
      setPromoError(j.error ?? "Invalid code.");
    } else {
      setPromo({ code: promoInput.trim().toUpperCase(), discountCents: j.discountCents, percentOff: j.percentOff });
    }
    setValidatingPromo(false);
  }

  function removePromo() {
    setPromo(null);
    setPromoInput("");
    setPromoError("");
  }

  async function handleUpload(
    file: File,
    setUrl: (url: string) => void,
    setBusy: (b: boolean) => void
  ) {
    setBusy(true);
    file = await toWebImage(file);
    const { data: { user } } = await supabase.auth.getUser();
    const path = `${user?.id ?? "anon"}/${Date.now()}-${file.name}`;
    const { error: uploadError } = await supabase.storage
      .from("festdash-campsites")
      .upload(path, file, { upsert: true });
    if (uploadError) {
      setError(`Photo upload failed: ${uploadError.message}`);
    } else {
      const { data } = supabase.storage.from("festdash-campsites").getPublicUrl(path);
      setUrl(data.publicUrl);
    }
    setBusy(false);
  }

  function onCampsitePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) handleUpload(file, setCampsitePhotoUrl, setUploadingPhoto);
  }
  function onCarPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) handleUpload(file, setCarPhotoUrl, setUploadingCar);
  }

  function pinCampsiteLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocError("Location isn't available on this device.");
      return;
    }
    setLocating(true);
    setLocError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCustomerLat(pos.coords.latitude);
        setCustomerLng(pos.coords.longitude);
        setLocating(false);
      },
      (err) => {
        setLocError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied — enable it to pin your site."
            : "Couldn't get your location. Try again."
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
  }

  function whatsappText() {
    return [
      `Hi! I'd like to order from ${selectedVendor?.name ?? "your shop"} on ${L.name}:`,
      ...cart.map((c) => `${c.qty}× ${c.name} (${money(Math.round(c.price * c.qty * 100))})`),
      `Total: ${money(cartTotalCents)}`,
      `Name: ${customerName}`,
      `Phone: ${customerPhone}`,
      `Deliver to: ${[campground, subCampground, campsiteRow && `row ${campsiteRow}`, tent && `tent ${tent}`].filter(Boolean).join(", ")}`,
      campsiteNotes && `Notes: ${campsiteNotes}`,
      `Window: ${deliveryWindow}`,
    ].filter(Boolean).join("\n");
  }

  async function submitOrder() {
    if (local && !paymentMethod) { setError("Choose how you'll pay first."); return; }
    setSubmitting(true);
    setError("");
    const finalEvent = eventName === "Local Market / Other" ? customEvent : eventName;

    const res = await fetch("/api/festdash/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vendorId: selectedVendor!.id,
        line,
        fulfillment,
        eventName: pickup ? "Pickup" : finalEvent,
        campgroundZone: pickup ? "Pick up at the shop" : [
          campground,
          subCampground,
          campsiteRow && `row ${campsiteRow}`,
          tent && `tent ${tent}`,
        ].filter(Boolean).join(", "),
        campground,
        subCampground,
        campsiteRow,
        tent,
        campsiteNotes,
        campsitePhotoUrl,
        carPhotoUrl,
        licensePlate,
        customerPhone,
        customerLat,
        customerLng,
        deliveryWindow,
        items: cart.map((c) => ({ product_id: c.id, name: c.name, qty: c.qty, price: Math.round(c.price * 100) })),
        totalCents: cartTotalCents,
        runnerFeeCents: pickup ? 0 : runnerFeeCents,
        promoCode: promo?.code,
        customerName,
        paymentMethod: local ? paymentMethod : undefined,
      }),
    });

    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Failed to place order.");
      setSubmitting(false);
      return;
    }

    // If there's a balance to charge, go to Stripe's secure checkout to
    // authorize (hold) the card. A fully discounted order skips straight to
    // tracking.
    if (json.checkoutUrl) {
      window.location.href = json.checkoutUrl;
      return;
    }

    router.push(`/festdash/track/${json.order.id}`);
  }

  // ── Auth gate ────────────────────────────────────────────────────
  if (authed === false) {
    return (
      <main className="flex min-h-screen items-center justify-center px-6">
        <div className="max-w-sm text-center">
          <div className="mb-4 text-4xl">🎪</div>
          <h2 className="mb-2 font-bebas text-3xl tracking-wide text-white">Sign in to Order</h2>
          <p className="mb-6 text-neutral-500">You need a NorthEDM account to place a {L.name} order.</p>
          <a
            href={`/signup?next=${encodeURIComponent(`${L.path}/order`)}`}
            className="inline-block rounded-2xl bg-orange-500 px-6 py-3 font-semibold text-white hover:bg-orange-400"
          >
            Sign In
          </a>
          <a href="/signup" className="mt-3 block text-sm text-neutral-500 hover:text-neutral-300">
            Don&apos;t have an account? Sign up →
          </a>
        </div>
      </main>
    );
  }

  if (authed === null) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="font-dm-mono text-sm text-neutral-500">Loading…</p>
      </main>
    );
  }

  // ── Step 1: Choose vendor ───────────────────────────────────────
  if (step === 1) {
    return (
      <main className="min-h-screen px-6 py-16">
        <div className="mx-auto max-w-2xl">
          <button onClick={() => router.push(L.path)} className="mb-6 font-dm-mono text-xs text-neutral-500 hover:text-white">
            ← Back to {L.name}
          </button>
          <h1 className="mb-2 font-bebas text-5xl tracking-wide text-white">
            Choose a <span className="text-orange-400">Vendor</span>
          </h1>
          <p className="mb-8 text-neutral-500">Select who you want to order from.</p>

          {loadingVendors ? (
            <div className="py-16 text-center font-dm-mono text-sm text-neutral-500">Loading vendors…</div>
          ) : vendors.length === 0 ? (
            <div className="rounded-2xl border border-white/8 py-16 text-center">
              <p className="text-neutral-500">No {L.name} vendors active yet.</p>
              <p className="mt-1 text-sm text-neutral-600">Check back soon — vendors are joining the network.</p>
              <p className="mt-4 text-sm text-neutral-500">
                Looking for {FEST_LINES[L.other].sells}?{" "}
                <a href={`${FEST_LINES[L.other].path}/order`} className="text-orange-400 hover:underline">Order on {FEST_LINES[L.other].name} →</a>
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {vendors.map((v) => (
                <button
                  key={v.id}
                  onClick={() => selectVendor(v)}
                  className="w-full rounded-2xl border border-white/8 bg-white/3 p-5 text-left transition hover:border-orange-500/40 hover:bg-orange-950/10"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-white">{v.name}</p>
                      <p className="text-sm text-neutral-500">{v.category}</p>
                    </div>
                    {v.open === false ? (
                      <span className="rounded-full bg-white/10 px-3 py-1 font-dm-mono text-xs text-neutral-400">Closed</span>
                    ) : (
                      <span className="rounded-full bg-orange-500/15 px-3 py-1 font-dm-mono text-xs text-orange-400">
                        Order →
                      </span>
                    )}
                  </div>
                  {v.open_note && <p className={`mt-1 font-dm-mono text-xs ${v.open === false ? "text-[#FFC93C]" : "text-neutral-500"}`}>{v.open_note}</p>}
                  {v.description && (
                    <p className="mt-2 text-sm text-neutral-400 line-clamp-2">{v.description}</p>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </main>
    );
  }

  // ── Step 2: Browse menu + build cart ───────────────────────────
  if (step === 2) {
    const categories = [...new Set(menuItems.map((i) => i.category))];
    return (
      <main className="min-h-screen px-6 pb-40 pt-16">
        <div className="mx-auto max-w-2xl">
          <button onClick={() => setStep(1)} className="mb-6 font-dm-mono text-xs text-neutral-500 hover:text-white">
            ← Back
          </button>
          <h1 className="mb-1 font-bebas text-4xl tracking-wide text-white">{selectedVendor?.name}</h1>
          {selectedVendor?.open === false ? (
            <p className="mb-8 rounded-xl border border-[#FFC93C]/30 bg-[#FFC93C]/5 p-3 text-sm text-[#FFC93C]">This shop is closed right now{selectedVendor.open_note ? ` (${selectedVendor.open_note})` : ""}. You can look at the menu, but it can&apos;t take an order until it opens.</p>
          ) : (
            <p className="mb-8 text-neutral-500">Add items to your order.</p>
          )}

          {loadingMenu ? (
            <div className="py-16 text-center font-dm-mono text-sm text-neutral-500">Loading menu…</div>
          ) : menuItems.length === 0 ? (
            <div className="rounded-2xl border border-white/8 py-12 text-center">
              <p className="text-neutral-500">No menu items available right now.</p>
            </div>
          ) : (
            <>
              {categories.map((cat) => (
                <div key={cat} className="mb-8">
                  <h2 className="mb-3 font-dm-mono text-xs uppercase tracking-widest text-neutral-500">{cat}</h2>
                  <div className="space-y-3">
                    {menuItems.filter((i) => i.category === cat).map((item) => {
                      const qty = qtyFor(item.id);
                      return (
                        <div key={item.id} className="flex items-center gap-4 rounded-xl border border-white/8 bg-white/3 p-4">
                          {item.image_url && (
                            <div className="w-16 shrink-0 overflow-hidden rounded-lg">
                              <ProductThumb src={item.image_url} alt={item.name} />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-white">{item.name}</p>
                            {item.description && (
                              <p className="text-xs text-neutral-500 line-clamp-2">{item.description}</p>
                            )}
                            <p className="mt-1 text-sm text-orange-400">{money(Math.round(item.price * 100))}</p>
                            {canMessageSeller && <MessageSellerLink item={{ product: item.id }} name={item.name} className="mt-2" />}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {qty > 0 ? (
                              <>
                                <button onClick={() => adjustCart(item, -1)} className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 text-white hover:bg-white/5">−</button>
                                <span className="w-5 text-center font-semibold text-white">{qty}</span>
                                <button onClick={() => adjustCart(item, 1)} className="flex h-8 w-8 items-center justify-center rounded-full bg-orange-500 text-white hover:bg-orange-400">+</button>
                              </>
                            ) : (
                              <button onClick={() => adjustCart(item, 1)} className="rounded-xl bg-orange-500/15 px-4 py-2 font-dm-mono text-xs text-orange-400 hover:bg-orange-500/25">Add</button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>

        {/* Sticky cart bar */}
        {cart.length > 0 && (
          <div className="fixed bottom-0 left-0 right-0 border-t border-white/10 bg-neutral-950/95 p-4 backdrop-blur">
            <div className="mx-auto flex max-w-2xl items-center justify-between">
              <div>
                <p className="text-sm text-neutral-400">{cart.reduce((s, c) => s + c.qty, 0)} items</p>
                <p className="font-semibold text-white">{money(cartTotalCents)}</p>
              </div>
              <button
                onClick={() => setStep(3)}
                className="rounded-2xl bg-orange-500 px-6 py-3 font-semibold text-white hover:bg-orange-400"
              >
                Continue to Delivery →
              </button>
            </div>
          </div>
        )}
      </main>
    );
  }

  // ── Step 3: Delivery info ───────────────────────────────────────
  if (step === 3) {
    return (
      <main className="min-h-screen px-6 py-16">
        <div className="mx-auto max-w-lg">
          <button onClick={() => setStep(2)} className="mb-6 font-dm-mono text-xs text-neutral-500 hover:text-white">
            ← Back to menu
          </button>
          <h1 className="mb-2 font-bebas text-4xl tracking-wide text-white">{pickup ? <>Pickup <span className="text-orange-400">Details</span></> : <>Delivery <span className="text-orange-400">Details</span></>}</h1>
          <p className="mb-5 text-neutral-500">{pickup ? "You collect from the shop. No runner fee." : "Tell us where to find you."}</p>

          {/* Delivery or pickup — hidden when the shop offers only one */}
          {pickupOnly && <p className="mb-6 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-neutral-300">🛍️ This shop is <span className="font-semibold text-white">pickup only</span> right now. You collect at the shop; no runner fee.</p>}
          {!pickupOnly && !deliveryOnly && <div className="mb-6 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setFulfillment("delivery")} className={`rounded-xl border px-4 py-3 text-left text-sm transition ${!pickup ? "border-orange-500/60 bg-orange-500/10 text-white" : "border-white/10 text-neutral-300 hover:bg-white/5"}`}>
              <span className="font-semibold">🏕️ Deliver to me</span>
              <span className="block text-xs text-neutral-500">A runner brings it. Runner fee applies.</span>
            </button>
            <button type="button" onClick={() => { setFulfillment("pickup"); if (!deliveryWindow || !PICKUP_WINDOWS.includes(deliveryWindow)) setDeliveryWindow("ASAP"); }} className={`rounded-xl border px-4 py-3 text-left text-sm transition ${pickup ? "border-orange-500/60 bg-orange-500/10 text-white" : "border-white/10 text-neutral-300 hover:bg-white/5"}`}>
              <span className="font-semibold">🛍️ I&apos;ll pick it up</span>
              <span className="block text-xs text-neutral-500">Collect at the shop. No runner fee.</span>
            </button>
          </div>}

          <div className="space-y-5">
            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Your Name</label>
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-neutral-600 focus:border-orange-500/50 focus:outline-none"
                placeholder="How should the runner ask for you?"
              />
            </div>

            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Phone Number *</label>
              <input
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                type="tel"
                inputMode="tel"
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-neutral-600 focus:border-orange-500/50 focus:outline-none"
                placeholder="(570) 555-1234"
              />
              <p className="mt-1 text-xs text-neutral-600">The last 4 digits are your confirmation code — give them at {pickup ? "the counter" : "handover"}.</p>
            </div>

            {pickup && (
              <div className="rounded-2xl border border-white/8 bg-white/3 p-4">
                <p className="font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Where to collect</p>
                <p className="mt-1 text-white">{selectedVendor?.pickup_location || selectedVendor?.area || "The shop will tell you where — check your order page."}</p>
                <label className="mt-4 mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">When will you collect? *</label>
                <select value={deliveryWindow} onChange={(e) => setDeliveryWindow(e.target.value)} className="w-full rounded-xl border border-white/10 bg-neutral-900 px-4 py-3 text-sm text-white focus:border-orange-500/50 focus:outline-none">
                  {PICKUP_WINDOWS.map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
                <p className="mt-2 text-xs text-neutral-500">The shop marks it ready; you&apos;ll see that on your order page. Show your code when you collect.</p>
              </div>
            )}

            {!pickup && (<>

            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Event *</label>
              <select
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-neutral-900 px-4 py-3 text-sm text-white focus:border-orange-500/50 focus:outline-none"
              >
                <option value="">Select your event…</option>
                {NE_EVENTS.map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
              {eventName === "Local Market / Other" && (
                <input
                  value={customEvent}
                  onChange={(e) => setCustomEvent(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-neutral-600 focus:border-orange-500/50 focus:outline-none"
                  placeholder="Event name"
                />
              )}
            </div>

            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Campground *</label>
              <input
                value={campground}
                onChange={(e) => setCampground(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-neutral-600 focus:border-orange-500/50 focus:outline-none"
                placeholder="e.g. Camp Stegosaurus"
              />
            </div>

            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Sub-campground / Area</label>
              <input
                value={subCampground}
                onChange={(e) => setSubCampground(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-neutral-600 focus:border-orange-500/50 focus:outline-none"
                placeholder="e.g. North Loop"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Row</label>
                <input
                  value={campsiteRow}
                  onChange={(e) => setCampsiteRow(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-neutral-600 focus:border-orange-500/50 focus:outline-none"
                  placeholder="e.g. 4"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Tent / Spot</label>
                <input
                  value={tent}
                  onChange={(e) => setTent(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-neutral-600 focus:border-orange-500/50 focus:outline-none"
                  placeholder="e.g. 10 tents down"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Additional Landmark Notes</label>
              <textarea
                rows={2}
                value={campsiteNotes}
                onChange={(e) => setCampsiteNotes(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-neutral-600 focus:border-orange-500/50 focus:outline-none"
                placeholder="Blue tent near the oak tree, green van with flowers painted on it…"
              />
            </div>

            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">
                Campsite Photo <span className="normal-case tracking-normal text-neutral-600">(recommended)</span>
              </label>
              {campsitePhotoUrl ? (
                <div className="relative">
                  <img src={campsitePhotoUrl} alt="Campsite" className="w-full rounded-xl object-cover" style={{ maxHeight: 200 }} />
                  <button
                    onClick={() => setCampsitePhotoUrl("")}
                    className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-1 text-xs text-white"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/20 py-8 text-center transition hover:border-orange-500/40">
                  <span className="mb-2 text-2xl">📸</span>
                  <span className="text-sm text-neutral-400">
                    {uploadingPhoto ? "Uploading…" : "Snap a photo of your campsite or car"}
                  </span>
                  <span className="mt-1 text-xs text-neutral-600">Helps the runner find you fast</span>
                  <input type="file" accept={ACCEPT_WEB_IMAGES} capture="environment" className="hidden" onChange={onCampsitePhoto} disabled={uploadingPhoto} />
                </label>
              )}
            </div>

            {/* Pin campsite GPS */}
            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">
                Pin Campsite GPS <span className="normal-case tracking-normal text-neutral-600">(best way to be found)</span>
              </label>
              {customerLat != null && customerLng != null ? (
                <div className="flex items-center justify-between rounded-xl border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-300">
                  <span>📍 Pinned ({customerLat.toFixed(4)}, {customerLng.toFixed(4)})</span>
                  <button type="button" onClick={() => { setCustomerLat(null); setCustomerLng(null); }} className="text-xs text-neutral-400 hover:text-white">Clear</button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={pinCampsiteLocation}
                  disabled={locating}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 py-3 text-sm text-neutral-300 transition hover:border-orange-500/40 disabled:opacity-50"
                >
                  📍 {locating ? "Getting your location…" : "Pin my campsite location"}
                </button>
              )}
              {locError && <p className="mt-1 text-xs text-red-400">{locError}</p>}
              <p className="mt-1 text-xs text-neutral-600">Stand at your site and tap — your runner gets live distance to you.</p>
              {mapboxToken && (
                showMap || (customerLat != null && customerLng != null) ? (
                  <div className="mt-3">
                    <LiveMap
                      token={mapboxToken}
                      pick={customerLat != null && customerLng != null ? { lat: customerLat, lng: customerLng } : null}
                      onPick={(p) => { setCustomerLat(p.lat); setCustomerLng(p.lng); setLocError(""); }}
                      height={240}
                    />
                    <p className="mt-1 text-xs text-neutral-600">Tap your campsite on the map, or drag the pin to fine-tune it.</p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowMap(true)}
                    className="mt-2 text-xs text-neutral-400 underline-offset-2 hover:text-white hover:underline"
                  >
                    🗺️ Drop a pin on a map instead
                  </button>
                )
              )}
            </div>

            {/* Find-my-car */}
            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">License Plate</label>
              <input
                value={licensePlate}
                onChange={(e) => setLicensePlate(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm uppercase text-white placeholder-neutral-600 focus:border-orange-500/50 focus:outline-none"
                placeholder="e.g. ABC-1234"
              />
            </div>

            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">
                Car Photo <span className="normal-case tracking-normal text-neutral-600">(helps the runner spot you)</span>
              </label>
              {carPhotoUrl ? (
                <div className="relative">
                  <img src={carPhotoUrl} alt="Car" className="w-full rounded-xl object-cover" style={{ maxHeight: 200 }} />
                  <button
                    onClick={() => setCarPhotoUrl("")}
                    className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-1 text-xs text-white"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/20 py-8 text-center transition hover:border-orange-500/40">
                  <span className="mb-2 text-2xl">🚗</span>
                  <span className="text-sm text-neutral-400">
                    {uploadingCar ? "Uploading…" : "Snap a photo of your car + plate"}
                  </span>
                  <input type="file" accept={ACCEPT_WEB_IMAGES} capture="environment" className="hidden" onChange={onCarPhoto} disabled={uploadingCar} />
                </label>
              )}
            </div>

            <div>
              <label className="mb-1.5 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Delivery Window *</label>
              <select
                value={deliveryWindow}
                onChange={(e) => setDeliveryWindow(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-neutral-900 px-4 py-3 text-sm text-white focus:border-orange-500/50 focus:outline-none"
              >
                <option value="">When should we deliver?</option>
                {DELIVERY_WINDOWS.map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </div>
            </>)}

            {error && (
              <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>
            )}

            <button
              disabled={pickup ? (!customerPhone || !deliveryWindow) : (!eventName || !campground || !customerPhone || !deliveryWindow || (eventName === "Local Market / Other" && !customEvent))}
              onClick={() => setStep(4)}
              className="w-full rounded-2xl bg-orange-500 py-3.5 font-semibold text-white transition hover:bg-orange-400 disabled:opacity-40"
            >
              Review Order →
            </button>
          </div>
        </div>
      </main>
    );
  }

  // ── Step 4: Review + pay ────────────────────────────────────────
  return (
    <main className="min-h-screen px-6 py-16">
      <div className="mx-auto max-w-lg">
        <button onClick={() => setStep(3)} className="mb-6 font-dm-mono text-xs text-neutral-500 hover:text-white">
          ← Back
        </button>
        <h1 className="mb-2 font-bebas text-4xl tracking-wide text-white">Review <span className="text-orange-400">Order</span></h1>
        <p className="mb-8 text-neutral-500">Confirm everything looks right.</p>

        <div className="space-y-4">
          {/* Vendor */}
          <div className="rounded-2xl border border-white/8 bg-white/3 p-5">
            <p className="mb-1 font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Vendor</p>
            <p className="font-semibold text-white">{selectedVendor?.name}</p>
          </div>

          {/* Items */}
          <div className="rounded-2xl border border-white/8 bg-white/3 p-5">
            <p className="mb-3 font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Items</p>
            {cart.map((c) => (
              <div key={c.id} className="flex justify-between py-1.5">
                <span className="text-sm text-white">{c.qty}× {c.name}</span>
                <span className="text-sm text-neutral-400">{money(Math.round(c.price * c.qty * 100))}</span>
              </div>
            ))}
            <div className="mt-3 space-y-1.5 border-t border-white/10 pt-3">
              <div className="flex justify-between text-sm">
                <span className="text-neutral-400">Subtotal</span>
                <span className="text-neutral-300">{money(cartTotalCents)}</span>
              </div>

              {/* Promo / commission code */}
              {promo ? (
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 text-neutral-300">
                    Code <span className="font-dm-mono text-neutral-200">{promo.code}</span>
                    <span className="text-neutral-500">({promo.percentOff}% off)</span>
                    <button onClick={removePromo} className="text-neutral-500 hover:text-white" aria-label="Remove code">✕</button>
                  </span>
                  <span className="text-[#39FF14]">−{money(promoDiscountCents)}</span>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    placeholder="Promo code"
                    className="flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 font-dm-mono text-sm uppercase tracking-wider text-neutral-100 placeholder:normal-case placeholder:tracking-normal placeholder:text-neutral-600 outline-none focus:border-orange-500/50"
                  />
                  <button
                    onClick={applyPromo}
                    disabled={validatingPromo || !promoInput.trim()}
                    className="rounded-lg border border-white/10 px-4 py-2 text-sm text-neutral-300 transition hover:bg-white/5 disabled:opacity-40"
                  >
                    {validatingPromo ? "…" : "Apply"}
                  </button>
                </div>
              )}
              {promoError && <p className="text-xs text-[#FF5C3A]">{promoError}</p>}

              {/* Runner fee — all of it goes to the person who brings the order; none on a pickup */}
              {pickup ? (
                <div className="flex justify-between text-sm"><span className="text-neutral-400">Pickup at the shop</span><span className="text-neutral-300">no runner fee</span></div>
              ) : (
              <div className="pt-1">
                <div className="flex justify-between text-sm">
                  <span className="text-neutral-400">Runner fee <span className="text-neutral-600">(goes to your runner, 10% min)</span></span>
                  <span className="text-neutral-300">{money(runnerFeeCents)}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {RUNNER_FEE_CHOICES_BPS.map((bps) => (
                    <button key={bps} type="button" onClick={() => { setRunnerPctBps(bps); setRunnerCustom(""); }}
                      className={`rounded-lg border px-3 py-1 font-dm-mono text-xs transition ${!runnerCustom.trim() && runnerPctBps === bps ? "border-orange-500/60 bg-orange-500/10 text-white" : "border-white/10 text-neutral-400 hover:bg-white/5"}`}>
                      {bps / 100}%
                    </button>
                  ))}
                  <input inputMode="decimal" value={runnerCustom} onChange={(e) => setRunnerCustom(e.target.value)} placeholder="Custom"
                    className="w-24 rounded-lg border border-white/10 bg-black/30 px-2 py-1 font-dm-mono text-xs text-neutral-100 placeholder:text-neutral-600 outline-none focus:border-orange-500/50" />
                </div>
                {runnerCustom.trim() && Number.isFinite(runnerCustomCents) && runnerCustomCents < runnerMinCents && (
                  <p className="mt-1 text-xs text-neutral-500">The minimum runner fee is {money(runnerMinCents)}; that&apos;s what will be charged.</p>
                )}
              </div>
              )}

              {feeInfo && (
                <div className="flex justify-between gap-3 text-sm">
                  {feeInfo.passEnds ? (
                    <span className="text-neutral-400">Service fee <span className="text-emerald-400">waived — FestDash pass until {new Date(feeInfo.passEnds).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span></span>
                  ) : (
                    <span className="text-neutral-400">Service fee <span className="text-neutral-600">({feeInfo.bps / 100}%{currency === "USD" && feeInfo.min > 0 ? `, ${money(feeInfo.min)} min` : ""})</span> · <Link href="/festdash/pass" className="text-orange-400 underline-offset-2 hover:underline">skip it with a pass</Link></span>
                  )}
                  <span className="shrink-0 text-neutral-300">{money(serviceFee)}</span>
                </div>
              )}

              {remitFeeCents > 0 && (
                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-neutral-400">{payByCrypto ? "Crypto processing fee" : "Transfer fee"} <span className="text-neutral-600">({payByCrypto ? `${(localRules?.cryptoFeeBps ?? 200) / 100}%` : `${(localRules?.remitFeeBps ?? 300) / 100}%, sending the shop its share`})</span></span>
                  <span className="shrink-0 text-neutral-300">{money(remitFeeCents)}</span>
                </div>
              )}

              {processingFeeCents > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-neutral-400">Payment processing <span className="text-neutral-600">(Waychit, {(waychit?.fee_bps ?? 300) / 100}%)</span></span>
                  <span className="text-neutral-300">{money(processingFeeCents)}</span>
                </div>
              )}

              <div className="flex justify-between font-semibold">
                <span className="text-white">Total</span>
                <span className="text-orange-400">{money(payableCents)}</span>
              </div>
            </div>
          </div>

          {/* Delivery */}
          <div className="rounded-2xl border border-white/8 bg-white/3 p-5">
            <p className="mb-3 font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Delivery</p>
            <div className="space-y-1.5 text-sm">
              <div className="flex gap-2"><span className="text-neutral-500 w-28 shrink-0">Name</span><span className="text-white">{customerName}</span></div>
              <div className="flex gap-2"><span className="text-neutral-500 w-28 shrink-0">Phone</span><span className="text-white">{customerPhone}</span></div>
              <div className="flex gap-2"><span className="text-neutral-500 w-28 shrink-0">Event</span><span className="text-white">{eventName === "Local Market / Other" ? customEvent : eventName}</span></div>
              <div className="flex gap-2"><span className="text-neutral-500 w-28 shrink-0">Campsite</span><span className="text-white">{[campground, subCampground, campsiteRow && `row ${campsiteRow}`, tent && `tent ${tent}`].filter(Boolean).join(", ")}</span></div>
              {campsiteNotes && <div className="flex gap-2"><span className="text-neutral-500 w-28 shrink-0">Notes</span><span className="text-white">{campsiteNotes}</span></div>}
              {licensePlate && <div className="flex gap-2"><span className="text-neutral-500 w-28 shrink-0">Plate</span><span className="uppercase text-white">{licensePlate}</span></div>}
              <div className="flex gap-2"><span className="text-neutral-500 w-28 shrink-0">Window</span><span className="text-white">{deliveryWindow}</span></div>
              {(campsitePhotoUrl || carPhotoUrl) && (
                <div className="mt-2 flex gap-2">
                  {campsitePhotoUrl && <img src={campsitePhotoUrl} alt="Campsite" className="rounded-xl object-cover" style={{ maxHeight: 100 }} />}
                  {carPhotoUrl && <img src={carPhotoUrl} alt="Car" className="rounded-xl object-cover" style={{ maxHeight: 100 }} />}
                </div>
              )}
            </div>
          </div>

          {/* Payment */}
          {local ? (
            <>
              <div className="rounded-2xl border border-white/8 bg-white/3 p-5">
                <p className="mb-3 font-dm-mono text-xs uppercase tracking-widest text-neutral-500">How will you pay?</p>
                {walletsOff && <p className="mb-3 text-xs text-neutral-400">For now this shop takes <span className="text-white">{cryptoOn ? "card, Google Pay or crypto" : "card or Google Pay only"}</span>, with a fee added to the order.</p>}
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("card")}
                    className={`rounded-xl border px-4 py-3 text-left text-sm transition ${paymentMethod === "card" ? "border-orange-500/60 bg-orange-500/10 text-white" : "border-white/10 text-neutral-300 hover:bg-white/5"}`}
                  >
                    <span className="font-semibold">Card · Google Pay · Apple Pay</span>
                    <span className="block text-xs text-neutral-500">Any Visa / Mastercard, or Google Pay / Apple Pay with a card saved; charged in {selectedVendor?.currency ?? "the shop's currency"}, held until delivery</span>
                  </button>
                  {cryptoOn && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("crypto")}
                      className={`rounded-xl border px-4 py-3 text-left text-sm transition ${paymentMethod === "crypto" ? "border-orange-500/60 bg-orange-500/10 text-white" : "border-white/10 text-neutral-300 hover:bg-white/5"}`}
                    >
                      <span className="font-semibold">Crypto · dollar stablecoins (USDC)</span>
                      <span className="block text-xs text-neutral-500">Pay from your own crypto wallet on Stripe&apos;s secure page, in US dollars at today&apos;s rate. Adds {(localRules?.cryptoFeeBps ?? 200) / 100}% processing; your wallet pays the network fee.</span>
                    </button>
                  )}
                  {waychitOn && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("waychit")}
                      className={`rounded-xl border px-4 py-3 text-left text-sm transition ${paymentMethod === "waychit" ? "border-orange-500/60 bg-orange-500/10 text-white" : "border-white/10 text-neutral-300 hover:bg-white/5"}`}
                    >
                      <span className="font-semibold">Wave · QMoney · Afrimoney — instant</span>
                      <span className="block text-xs text-neutral-500">Pay on Waychit&apos;s secure page; confirmed automatically, no reference to type. Adds {(waychit?.fee_bps ?? 300) / 100}% processing.</span>
                    </button>
                  )}
                  {walletOptions.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={`rounded-xl border px-4 py-3 text-left text-sm transition ${paymentMethod === m ? "border-orange-500/60 bg-orange-500/10 text-white" : "border-white/10 text-neutral-300 hover:bg-white/5"}`}
                    >
                      <span className="font-semibold">{METHOD_LABEL[m]}</span>
                      <span className="block text-xs text-neutral-500">
                        {`Send to ${walletNumberFor(selectedVendor?.payments, m)}, then enter your transaction reference`}
                      </span>
                    </button>
                  ))}
                </div>
                {paymentMethod === "card" && (
                  <p className="mt-3 text-xs text-neutral-500">🔒 Secure checkout; your card is authorized now and only charged when your order is delivered.</p>
                )}
                {paymentMethod === "crypto" && (
                  <p className="mt-3 text-xs text-neutral-500">🔒 You&apos;ll go to Stripe to connect your wallet and pay. A crypto payment is charged right away, not held: if the shop can&apos;t take your order it is refunded to the same wallet. You&apos;ll see the exact dollar amount before you confirm.</p>
                )}
                {paymentMethod === "waychit" && (
                  <p className="mt-3 text-xs text-neutral-500">🔒 You&apos;ll go to Waychit to pay with Wave, QMoney or Afrimoney. The moment it goes through, the shop gets your order — no reference needed.</p>
                )}
                {paymentMethod && paymentMethod !== "cash" && paymentMethod !== "card" && paymentMethod !== "waychit" && paymentMethod !== "crypto" && (
                  <p className="mt-3 text-xs text-neutral-500">
                    After you place the order you&apos;ll get a short reference to put in the {METHOD_LABEL[paymentMethod]} transfer note.
                    The shop&apos;s purse keeper confirms it, then the shop starts on your order.
                  </p>
                )}
                <p className="mt-3 text-xs text-neutral-600">At handover, give the last 4 digits of your phone to confirm — to your runner, or at the counter if you're picking up.</p>
                {paymentMethod && paymentMethod !== "card" && paymentMethod !== "waychit" && paymentMethod !== "crypto" && <PaymentTimingNote method={paymentMethod} className="mt-2" />}
              </div>
              {whatsappTo && (
                <a
                  href={whatsappLink(whatsappTo, whatsappText())}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-2xl border border-[#25D366]/40 bg-[#25D366]/10 px-4 py-3 text-sm font-semibold text-[#25D366] hover:bg-[#25D366]/20"
                >
                  💬 Prefer WhatsApp? Send this order on WhatsApp instead
                </a>
              )}
            </>
          ) : (
            <div className="rounded-2xl border border-orange-500/20 bg-orange-950/20 p-4 text-sm text-orange-300">
              🔒 You&apos;ll be taken to secure checkout. Your card is <span className="font-semibold">authorized and held in escrow</span> — it&apos;s only charged when your order is delivered.
              On delivery, give your runner the <span className="font-semibold">last 4 digits of your phone</span> to confirm.
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>
          )}

          <button
            onClick={submitOrder}
            disabled={submitting}
            className="w-full rounded-2xl bg-orange-500 py-4 text-lg font-semibold text-white transition hover:bg-orange-400 disabled:opacity-50"
          >
            {submitting ? (local && paymentMethod !== "card" && paymentMethod !== "waychit" && paymentMethod !== "crypto" ? "Placing order…" : "Starting secure checkout…") : local && paymentMethod !== "card" && paymentMethod !== "waychit" && paymentMethod !== "crypto" ? "Place order" : "Continue to Payment 🔒"}
          </button>
          <IntlPaymentNote className="mt-1" />
        </div>
      </div>
    </main>
  );
}

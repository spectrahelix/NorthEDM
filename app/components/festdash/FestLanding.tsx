import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { currentShow, type VendorShow } from "@/utils/supabase/user-profiles";
import { isLocalRail, platformShareBps, RUNNER_FEE_MIN_BPS } from "@/utils/gambiaPay";
import { loadSplitSettings } from "@/utils/coordinator";
import { loadFeeSettings } from "@/utils/festdashPass";
import { festdashListingActive } from "@/utils/billing";
import { formatMoney } from "@/utils/money";
import { FEST_LINES, vendorIdsOnLine, type FestLine } from "@/utils/festLines";

// The landing page of both lines (utils/festLines.ts): /festdash is goods,
// /festeats is food. One page, so the walkthrough and its fee numbers can't
// drift apart; only the words below differ. The vendor, runner, pass and
// order-history pages are shared and live under /festdash.
const COPY: Record<FestLine, {
  tagline: string; blurb: string; chips: string[]; crossover: string;
  vendorHead: string; vendorLead: string; mock: [string, string];
}> = {
  festdash: {
    tagline: "Festival goods, straight to your campsite.",
    blurb: "Order crafts, clothing, gear and supplies from the vendors at your festival.",
    chips: ["Crafts", "Clothing", "Supplies", "Festivals & Campgrounds"],
    crossover: "Hungry? Food and drinks are on",
    vendorHead: "Sell your goods, deliver anywhere",
    vendorLead: "Crafts, clothing, gear, supplies. Whatever you make or stock,",
    mock: ["2× Everything Balm", "1× Camp Lantern"],
  },
  festeats: {
    tagline: "Festival food, straight to your campsite.",
    blurb: "Order food and drinks from the vendors at your festival.",
    chips: ["Hot food", "Drinks", "Snacks", "Festivals & Campgrounds"],
    crossover: "Need crafts, gear or supplies? Goods are on",
    vendorHead: "Cook it here, deliver it anywhere",
    vendorLead: "Hot food, drinks, snacks. Whatever is on your menu,",
    mock: ["2× Breakfast Burrito", "1× Iced Coffee"],
  },
};

export async function FestLanding({ line }: { line: FestLine }) {
  const L = FEST_LINES[line];
  const O = FEST_LINES[L.other];
  const C = COPY[line];
  // Every read here is independent of the others except the shows/profiles
  // lookup, which needs the vendor list. They used to run one after another —
  // six round trips for a visitor, eight signed in — which made this the
  // slowest page on the site. Now: two rounds.
  const supabase = await createClient();
  // Live network stats — service role so counts span all rows (past RLS)
  const admin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const viewer = (async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { user: null, vendorId: null as number | null };
    const { data: profile } = await supabase
      .from("user_profiles").select("vendor_id").eq("id", user.id).maybeSingle();
    return { user, vendorId: (profile?.vendor_id as number | null) ?? null };
  })();

  const [{ user, vendorId: myVendorId }, allFd, runnersRes, deliveriesRes, splits, fees] = await Promise.all([
    viewer,
    // One read of festdash_vendors serves the count, the "am I a FestDash
    // vendor" check and the who's-on-FestDash list.
    admin.from("festdash_vendors").select("vendor_id, user_id, is_active"),
    admin.from("festdash_drivers").select("*", { count: "exact", head: true }).eq("is_active", true),
    admin.from("festdash_orders").select("*", { count: "exact", head: true }).eq("status", "delivered").eq("line", line),
    loadSplitSettings(admin),
    loadFeeSettings(admin),
  ]);
  const fdRows = (allFd.data ?? []) as { vendor_id: number; user_id: string; is_active: boolean }[];
  const runnerCount = runnersRes.count ?? 0;
  const deliveredCount = deliveriesRes.count ?? 0;
  const isFestDashVendor = !!myVendorId && fdRows.some((r) => r.vendor_id === myVendorId);

  // Active FestDash vendors + their current/next show (for the "who's on FestDash" list).
  const fdVendors = fdRows.filter((r) => r.is_active);
  const vIds = fdVendors.map((v) => v.vendor_id).filter(Boolean);
  const uIds = fdVendors.map((v) => v.user_id).filter(Boolean);
  const [onLine, vRows, showRows, profRows] = await Promise.all([
    // Which enlisted shops belong on this line (food → FestEats, goods → FestDash).
    vendorIdsOnLine(admin, fdRows.map((r) => r.vendor_id).filter(Boolean), line),
    vIds.length ? admin.from("vendors").select("id, name, status, is_public, suspended_at, coordinator_user_id, currency").in("id", vIds) : Promise.resolve({ data: [] as { id: number; name: string | null; status: string | null; is_public: boolean | null; suspended_at: string | null; coordinator_user_id: string | null; currency: string | null }[] }),
    uIds.length ? admin.from("vendor_shows").select("*").in("user_id", uIds) : Promise.resolve({ data: [] as VendorShow[] }),
    uIds.length ? admin.from("user_profiles").select("id, hide_shows").in("id", uIds) : Promise.resolve({ data: [] as { id: string; hide_shows: boolean }[] }),
  ]);
  const vendorCount = onLine.size;
  const nameById = new Map((vRows.data ?? []).map((v) => [v.id, v.name]));
  const hideById = new Map((profRows.data ?? []).map((p) => [p.id, p.hide_shows]));
  const showsByUser = new Map<string, VendorShow[]>();
  for (const s of (showRows.data ?? []) as VendorShow[]) {
    if (!showsByUser.has(s.user_id)) showsByUser.set(s.user_id, []);
    showsByUser.get(s.user_id)!.push(s);
  }
  // This list is read with the service role, which skips every visibility
  // rule, so suspension has to be applied by hand. Without it a suspended
  // vendor — hidden from the marketplace, their store and the FestDash menu —
  // was still named here on the public FestDash page.
  // Same rule as the order page's list (which goes through RLS): approved,
  // listed, and not suspended. "Approved — not listed" vendors used to be
  // named here while hidden everywhere else.
  const visible = new Set(
    (vRows.data ?? []).filter((v) => v.status === "approved" && v.is_public && !v.suspended_at).map((v) => v.id)
  );
  // This is the US page: it lists card-rail shops only. Local-rail shops
  // (coordinator + non-USD currency) are reached from /festdash/africa and
  // still appear on the order page through /api/festdash/vendors.
  for (const v of vRows.data ?? []) if (isLocalRail(v)) visible.delete(v.id);
  // Card-rail vendors need an active monthly FestDash listing (Stripe subscription).
  const cardIds = (vRows.data ?? []).filter((v) => !isLocalRail(v)).map((v) => v.id);
  if (cardIds.length) {
    const listed = await festdashListingActive(admin, cardIds);
    for (const vid of cardIds) if (!listed.has(vid)) visible.delete(vid);
  }
  const activeVendors = (fdVendors ?? []).filter((v) => visible.has(v.vendor_id) && onLine.has(v.vendor_id)).map((v) => {
    const shows = hideById.get(v.user_id) ? [] : (showsByUser.get(v.user_id) ?? []);
    return { vendorId: v.vendor_id as number, name: (nameById.get(v.vendor_id) as string) || "Vendor", cur: currentShow(shows) };
  });

  // Numbers shown in the walkthrough come from the same settings the order
  // route charges with, so the page can't drift from what checkout does.
  const pickupKeepPct = 100 - platformShareBps(splits, false) / 100;
  const deliveredKeepPct = 100 - platformShareBps(splits, true) / 100;
  const listingFee = formatMoney(splits.subscription_fee_cents, "USD");
  const serviceFeePct = fees.service_fee_bps / 100;
  const serviceFeeMin = formatMoney(fees.service_fee_min_cents, "USD");
  const runnerFeeMinPct = RUNNER_FEE_MIN_BPS / 100;
  const cheapestPass = [...fees.festdash_passes].sort((a, b) => a.price_cents - b.price_cents)[0];

  const tracks = [
    {
      who: "Customers",
      icon: "🛒",
      cta: { href: `${L.path}/order`, label: "Order now" },
      steps: [
        { t: "Create your account", d: "Sign up with your email or Google and confirm your email address." },
        { t: "Pick a vendor and your items", d: "Open the order page, choose a vendor at your festival, and add what you want." },
        { t: "Tell the runner where you are", d: "Give your camp or zone, a landmark, and drop a pin. You can share your live location while the runner is on the way." },
        { t: "Pay by card", d: `Your card is held when you order and charged when the order is handed to you. On top of the items: a runner fee (${runnerFeeMinPct}% minimum, all of it goes to the runner) and a ${serviceFeePct}% service fee (${serviceFeeMin} minimum).` },
        { t: "Give your 4-digit code", d: "The code is the last four digits of your phone number. The runner enters it at handoff and the order is complete." },
      ],
    },
    {
      who: "Vendors",
      icon: "🎪",
      cta: { href: "/festdash/vendor-signup", label: "Apply as a vendor" },
      steps: [
        { t: "Create your account", d: "Sign up and confirm your email. Applications are open to verified accounts only." },
        { t: "Apply", d: "Send the vendor application. One application covers FestDash and FestEats. NorthEDM reviews it and tells you when you're approved." },
        { t: "Start your listing", d: `On your vendor dashboard, start your listing: ${listingFee} a month by card. One listing covers FestDash and FestEats, and your shop is orderable while it is active.` },
        { t: "Connect your bank account", d: "On the same dashboard, press Set up payouts. Stripe asks for your business details and the bank account your earnings go to. NorthEDM never sees your bank login." },
        { t: "Add your items", d: "Add items, photos and prices from your dashboard. Leave stock blank for no limit. On Sync inventory, tick Food on anything people eat or drink: food sells on FestEats, everything else on FestDash." },
        { t: "Take orders", d: `New orders appear live on your phone or tablet. Accept or decline in one tap. You keep ${pickupKeepPct}% of a pickup order and ${deliveredKeepPct}% of a delivered order, paid to your bank through Stripe.` },
      ],
    },
    {
      who: "Runners",
      icon: "🏃",
      cta: { href: "/festdash/driver", label: "Register as a runner" },
      steps: [
        { t: "Create your account", d: "Sign up and confirm your email." },
        { t: "Register", d: "Fill in the runner form. NorthEDM switches each runner on by hand before they can see any orders." },
        { t: "Connect your bank account", d: "On the runner page, connect Stripe so your fees can be paid to your bank." },
        { t: "Deliver", d: "Claim an accepted order, follow the map to the customer, and enter their 4-digit code at handoff." },
        { t: "Get paid", d: `You receive the whole runner fee on every delivery: at least ${runnerFeeMinPct}% of the order, more when the customer chooses.` },
      ],
    },
  ];

  return (
    <main className="min-h-screen">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-white/10 bg-gradient-to-b from-orange-950/40 to-neutral-950 px-6 py-24 text-center">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-orange-500/10 via-transparent to-transparent" />
        <div className="relative mx-auto max-w-3xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-orange-500/30 bg-orange-500/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-orange-400">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-orange-400" />
            Now Live · Built for Festivals
          </div>
          <h1 className="font-bebas text-6xl tracking-wide text-white md:text-8xl">
            Fest<span className="text-orange-400">{L.tail}</span>
          </h1>
          <p className="mt-4 text-xl text-neutral-300">
            {C.tagline}
          </p>
          <p className="mx-auto mt-3 max-w-xl text-neutral-500">
            {C.blurb}{" "}
            A runner brings it to your camp, so you don&apos;t have to leave it.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2 font-dm-mono text-[11px] uppercase tracking-widest">
            {C.chips.map((chip) => (
              <span
                key={chip}
                className="rounded-full border border-orange-500/30 bg-orange-500/5 px-3 py-1 text-orange-300"
              >
                {chip}
              </span>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              href={`${L.path}/order`}
              className="rounded-2xl bg-orange-500 px-6 py-3 font-semibold text-white transition hover:bg-orange-400"
            >
              Order Now
            </Link>
            {user && (
              <Link
                href="/festdash/orders"
                className="rounded-2xl border border-white/15 px-6 py-3 font-semibold text-neutral-300 transition hover:bg-white/5"
              >
                My Orders
              </Link>
            )}
            {isFestDashVendor ? (
              <Link
                href="/festdash/vendor-dashboard"
                className="rounded-2xl border border-orange-500/40 px-6 py-3 font-semibold text-orange-400 transition hover:bg-orange-500/10"
              >
                Vendor Dashboard
              </Link>
            ) : (
              <Link
                href="/festdash/vendor-signup"
                className="rounded-2xl border border-orange-500/40 px-6 py-3 font-semibold text-orange-300 transition hover:bg-orange-500/10"
              >
                Join as Vendor
              </Link>
            )}
            <a
              href="#get-set-up"
              className="rounded-2xl border border-white/15 px-6 py-3 font-semibold text-neutral-300 transition hover:bg-white/5"
            >
              How to get set up ↓
            </a>
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-y-3">
            <Link
              href="/rescue"
              className="inline-flex items-center gap-2 rounded-full border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm font-semibold text-red-200 transition hover:bg-red-500/20"
            >
              <span aria-hidden>🆘</span> Rescue
            </Link>
          </div>
          {/* The other line: food is FestEats, goods are FestDash. */}
          <p className="mt-5 text-sm text-neutral-400">
            {C.crossover}{" "}
            <Link href={O.path} className="font-semibold text-orange-300 underline underline-offset-4 hover:text-orange-200">{O.name} →</Link>
          </p>
          {/* This is the US page. Other countries are one quiet link away (owner, 2026-12-10). */}
          {line === "festdash" && (
            <p className="mt-3 text-xs text-neutral-500">
              Outside the US?{" "}
              <Link href="/festdash/africa" className="underline underline-offset-4 hover:text-neutral-300">FestDash in other countries →</Link>
            </p>
          )}
        </div>
      </section>

      {/* Why it works at a festival */}
      <section className="border-b border-white/10 px-6 py-20">
        <div className="mx-auto max-w-5xl">
          <div className="text-center">
            <p className="font-dm-mono text-xs uppercase tracking-[0.3em] text-orange-400">
              Made for festival grounds
            </p>
            <h2 className="mt-3 font-bebas text-5xl tracking-wide text-white">
              No street address? No problem.
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-neutral-400">
              A campsite has no mailing address, so ordinary delivery apps
              can&apos;t find it. {L.name} finds you by <span className="text-neutral-200">landmark</span>,
              a <span className="text-neutral-200">map pin</span>, and a
              <span className="text-neutral-200"> live GPS ping</span>, then confirms
              handoff with a 4-digit code.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {[
              {
                icon: "🏕️",
                title: "To your campsite",
                desc: "Camp name, zone, a flag, a tent colour. If you can describe it, a runner can reach it, with a live map to guide them.",
              },
              {
                icon: "💳",
                title: "Paid safely",
                desc: "Your card is held when you order and charged only when the order is in your hands. Vendors and runners are paid through Stripe.",
              },
              {
                icon: "🔢",
                title: "Confirmed by code",
                desc: "Every handoff is confirmed with your 4-digit code, so an order can't be marked delivered without you.",
              },
            ].map((c) => (
              <div
                key={c.title}
                className="rounded-2xl border border-orange-500/15 bg-orange-950/10 p-6 text-center"
              >
                <div className="mb-3 text-4xl">{c.icon}</div>
                <h3 className="mb-2 font-bebas text-2xl tracking-wide text-white">{c.title}</h3>
                <p className="text-sm leading-relaxed text-neutral-400">{c.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works — customers */}
      <section className="mx-auto max-w-5xl px-6 py-20">
        <h2 className="mb-2 text-center font-bebas text-4xl tracking-wide text-white">
          How It Works
        </h2>
        <p className="mb-12 text-center text-neutral-500">For customers at a festival or campground</p>
        <div className="grid gap-6 md:grid-cols-4">
          {[
            {
              step: "01",
              icon: "🎪",
              title: "Pick your place",
              desc: "Choose a vendor set up at your festival or campground.",
            },
            {
              step: "02",
              icon: "📍",
              title: "Share your spot",
              desc: "Give a landmark, drop a pin, and share a live location ping. No street address required.",
            },
            {
              step: "03",
              icon: "🛒",
              title: "Place your order",
              desc: "Browse vendor menus, add items, set a delivery window, and prepay securely.",
            },
            {
              step: "04",
              icon: "🏕️",
              title: "Receive delivery",
              desc: "A runner brings it straight to you during your window, confirmed with your 4-digit code.",
            },
          ].map((s) => (
            <div
              key={s.step}
              className="rounded-2xl border border-white/8 bg-white/3 p-6 text-center"
            >
              <div className="mb-3 text-3xl">{s.icon}</div>
              <div className="mb-1 font-dm-mono text-xs text-orange-400">{s.step}</div>
              <h3 className="mb-2 font-semibold text-white">{s.title}</h3>
              <p className="text-sm text-neutral-500">{s.desc}</p>
            </div>
          ))}
        </div>
        {cheapestPass && (
          <p className="mx-auto mt-10 max-w-2xl text-center text-sm text-neutral-500">
            Ordering all weekend? A <Link href="/festdash/pass" className="text-orange-300 underline underline-offset-4">FestDash pass</Link>{" "}
            {line === "festeats" ? "covers FestEats orders too. It removes" : "removes"}{" "}
            the service fee for its whole length, from {formatMoney(cheapestPass.price_cents, "USD")}.
          </p>
        )}
      </section>

      {/* Step-by-step setup for each kind of user */}
      <section id="get-set-up" className="scroll-mt-24 border-y border-white/10 bg-white/[0.02] px-6 py-20">
        <div className="mx-auto max-w-5xl">
          <h2 className="mb-2 text-center font-bebas text-4xl tracking-wide text-white">Get Set Up</h2>
          <p className="mb-12 text-center text-neutral-500">New here? Follow the steps for what you want to do.</p>
          <div className="grid gap-6 lg:grid-cols-3">
            {tracks.map((tr) => (
              <div key={tr.who} className="flex flex-col rounded-2xl border border-white/10 bg-neutral-950/60 p-6">
                <div className="mb-4 flex items-center gap-3">
                  <span className="text-3xl" aria-hidden>{tr.icon}</span>
                  <h3 className="font-bebas text-3xl tracking-wide text-white">{tr.who}</h3>
                </div>
                <ol className="flex-1 space-y-4">
                  {tr.steps.map((s, i) => (
                    <li key={s.t} className="flex gap-3">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-500/15 font-dm-mono text-xs text-orange-300">{i + 1}</span>
                      <div>
                        <p className="font-semibold text-white">{s.t}</p>
                        <p className="mt-0.5 text-sm leading-relaxed text-neutral-400">{s.d}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                <Link
                  href={tr.cta.href}
                  className="mt-6 inline-flex justify-center rounded-2xl border border-orange-500/40 px-5 py-2.5 font-semibold text-orange-300 transition hover:bg-orange-500/10"
                >
                  {tr.cta.label} →
                </Link>
              </div>
            ))}
          </div>
          {!user && (
            <p className="mt-8 text-center text-sm text-neutral-500">
              Every path starts with an account. <Link href={`/signup?next=${L.path}`} className="text-orange-300 underline underline-offset-4">Create one here</Link>.
            </p>
          )}
        </div>
      </section>

      {/* Vendors active on this line. The section and its button stay even when
          nobody is delivering right now (e.g. every vendor is lights out), so
          there is always a way to the vendor list. */}
      <section className="mx-auto max-w-5xl px-6 py-16">
          <h2 className="text-center font-bebas text-4xl tracking-wide">On {L.name} Now</h2>
          <p className="mt-2 text-center text-neutral-400">Vendors delivering through {L.name}, and where to find them.</p>
        {activeVendors.length > 0 ? (
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {activeVendors.map((v) => (
                <Link key={v.vendorId} href={`/marketplace/${v.vendorId}`}
                  className="group rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition hover:border-[#FB923C]/40 hover:bg-white/[0.05]">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate font-bebas text-2xl tracking-wide group-hover:text-[#FB923C]">{v.name}</h3>
                    {v.cur?.live && (
                      <span className="shrink-0 rounded-full px-2 py-0.5 font-dm-mono text-[10px] uppercase tracking-widest" style={{ color: "#39FF14", background: "#39FF1414" }}>🟢 Live</span>
                    )}
                  </div>
                  {v.cur ? (
                    <p className="mt-1.5 text-sm text-neutral-400">
                      {v.cur.live ? "At" : "Next"}: <span className="text-neutral-200">{v.cur.show.festival_name}</span>
                      {v.cur.show.location ? ` — ${v.cur.show.location}` : ""}
                    </p>
                  ) : (
                    <p className="mt-1.5 font-dm-mono text-xs text-neutral-600">Delivering on {L.name}</p>
                  )}
                  <p className="mt-3 font-dm-mono text-[11px] uppercase tracking-widest text-[#FB923C]">View market →</p>
                </Link>
              ))}
            </div>
        ) : (
          <p className="mx-auto mt-8 max-w-md rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-8 text-center text-sm text-neutral-500">
            No vendors are delivering right now. Check back soon.
          </p>
        )}
        <div className="mt-8 flex justify-center">
          <Link
            href={`${L.path}/order`}
            className="rounded-2xl border border-orange-500/40 px-6 py-3 font-semibold text-orange-400 transition hover:bg-orange-500/10"
          >
            Browse {L.name} vendors →
          </Link>
        </div>
      </section>

      {/* Vendor CTA */}
      <section className="border-y border-white/10 bg-orange-950/20 px-6 py-20">
        <div className="mx-auto max-w-4xl">
          <div className="flex flex-col items-center gap-10 md:flex-row md:items-start">
            <div className="flex-1">
              <div className="mb-3 font-dm-mono text-xs uppercase tracking-widest text-orange-400">
                For Vendors
              </div>
              <h2 className="mb-4 font-bebas text-4xl tracking-wide text-white">
                {C.vendorHead}
              </h2>
              <p className="mb-4 text-neutral-400">
                {C.vendorLead} {L.name} adds
                delivery on top of your existing setup. When an order comes in, it
                pops up right on your tablet. Accept or decline in one tap. Your
                assigned runner handles the rest.
              </p>
              <ul className="space-y-2 text-sm text-neutral-400">
                {[
                  "Works alongside any existing POS, no new hardware",
                  "Orders appear live on your tablet as they come in",
                  "One-tap accept / decline per order",
                  "Your runner is pre-assigned, so you don't manage logistics",
                  `Take ${L.name} to every event you attend`,
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="mt-0.5 text-orange-400">✓</span>
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <Link
                  href="/festdash/vendor-signup"
                  className="inline-flex rounded-2xl bg-orange-500 px-6 py-3 font-semibold text-white transition hover:bg-orange-400"
                >
                  Join the {L.name} Network
                </Link>
                <Link
                  href="/promote"
                  className="inline-flex rounded-2xl border border-orange-500/40 px-6 py-3 font-semibold text-orange-300 transition hover:bg-orange-500/10"
                >
                  Become a Promoter →
                </Link>
                <Link
                  href="/promote/dashboard"
                  className="inline-flex items-center font-dm-mono text-xs text-neutral-500 transition hover:text-neutral-300"
                >
                  Promoter dashboard →
                </Link>
              </div>
            </div>
            {/* Tablet mockup */}
            <div className="w-full max-w-xs shrink-0">
              <div className="rounded-3xl border-4 border-neutral-700 bg-neutral-900 p-4 shadow-2xl">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-dm-mono text-xs text-neutral-500">
                    {L.name} Orders
                  </span>
                  <span className="flex items-center gap-1 rounded-full bg-green-500/20 px-2 py-0.5 font-dm-mono text-[10px] text-green-400">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-green-400" />
                    Live
                  </span>
                </div>
                <div className="space-y-3">
                  {[
                    { name: "Alex M.", zone: "Camp B · Site 14", items: C.mock[0], time: "4:00–4:30 PM", status: "new" },
                    { name: "Jordan K.", zone: "Camp A · Site 7", items: C.mock[1], time: "5:00–5:30 PM", status: "accepted" },
                  ].map((order) => (
                    <div
                      key={order.name}
                      className="rounded-xl border border-white/8 bg-white/5 p-3"
                    >
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">{order.name}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-dm-mono text-[10px] ${
                            order.status === "new"
                              ? "bg-orange-500/20 text-orange-400"
                              : "bg-green-500/20 text-green-400"
                          }`}
                        >
                          {order.status === "new" ? "New Order" : "Accepted"}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-400">{order.zone}</p>
                      <p className="text-xs text-neutral-300">{order.items}</p>
                      <p className="text-xs text-neutral-500">Window: {order.time}</p>
                      {order.status === "new" && (
                        <div className="mt-2 flex gap-2">
                          <div className="flex-1 rounded-lg bg-orange-500 py-1.5 text-xs font-semibold text-white text-center opacity-50 cursor-not-allowed">
                            Accept
                          </div>
                          <div className="flex-1 rounded-lg border border-white/10 py-1.5 text-xs text-neutral-400 text-center opacity-50 cursor-not-allowed">
                            Decline
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live network stats */}
      <section className="mx-auto max-w-4xl px-6 py-20 text-center">
        <h2 className="mb-10 font-bebas text-4xl tracking-wide text-white">
          The {L.name} Network
        </h2>
        <div className="grid grid-cols-3 gap-4 sm:gap-6">
          {[
            { stat: vendorCount, label: "Vendors Enlisted" },
            { stat: runnerCount, label: "Runners Enlisted" },
            { stat: deliveredCount, label: "Deliveries Made" },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl border border-white/8 bg-white/3 p-6">
              <div className="font-bebas text-4xl text-orange-400 sm:text-5xl">{s.stat}</div>
              <div className="mt-1 text-xs text-neutral-500 sm:text-sm">{s.label}</div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
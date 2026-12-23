import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { SocialAuth } from "@/app/components/SocialAuth";
import type { Metadata } from "next";
import { publicVendorIds } from "@/utils/vendorVisibility";
import { NAV_LINKS } from "@/app/components/navLinks";
import { FestCheckIn } from "@/app/components/FestCheckIn";
import { serviceClient } from "@/utils/coordinator";
import { loadAppTesting } from "@/utils/appTesting";

export const metadata: Metadata = {
  title: "NorthEDM — Unite the Northeast",
  description:
    "Appalachian festival culture, Northeast EDM community, mushroom foraging tours, and a vendor marketplace. Your regional home base.",
  openGraph: {
    title: "NorthEDM — Unite the Northeast",
    description:
      "Appalachian festival culture, Northeast EDM community, mushroom foraging tours, and vendor marketplace.",
    url: "https://northedm.com",
  },
};

type Vendor = {
  id: number;
  name: string | null;
  category: string | null;
  description: string | null;
  vendor_type: string | null;
  is_founder: boolean | null;
};

const FEATURES = [
  {
    icon: "🎶",
    title: "Music + Events",
    body: "A regional hub for festival culture, local artists, promotion, and community energy across the Northeast.",
    href: "/feed",
    cta: "See the Feed",
  },
  {
    icon: "🍄",
    title: "Marketplace + Vendors",
    body: "A vendor platform for mushrooms, art, holistic goods, services, and festival culture across the region.",
    href: "/marketplace",
    cta: "Browse Marketplace",
  },
  {
    icon: "🌿",
    title: "Foraging + Culture",
    body: "Guided mushroom foraging tours, culinary fungi, educational experiences, and Appalachian woodland knowledge.",
    href: "/foraging",
    cta: "Book a Tour",
  },
];

export default async function HomePage() {
  const supabase = await createClient();
  // Android tester call-out: shown only when there is a group to join or the
  // Play tester link works (utils/appTesting.ts).
  const testing = await (async () => loadAppTesting(serviceClient()))().catch(() => ({ show: false }));
  // Hand-written vendor cards below are typed in, not read from the database,
  // so suspension can't hide them on its own — each is gated here.
  const publicVendors = await publicVendorIds([5, 6, 8]);
  const frankPublic = publicVendors.has(5);
  const homesteadPublic = publicVendors.has(6);
  const carlyPublic = publicVendors.has(8);
  const [
    { data: { user } },
    { data },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("vendors")
      .select("id, name, category, description, vendor_type, is_founder")
      .eq("status", "approved")
      .eq("is_public", true)
      .order("created_at", { ascending: false }),
  ]);

  // Vendors that already have a bespoke, hand-written card in the grid below.
  // They must not ALSO render from this generic list or they appear twice —
  // which is exactly what happened to Frank's after its curated card was added.
  //
  // Keyed by id, not name: this filter used to match on name, and renaming a
  // vendor (e.g. "Find it at Franks..." → "Find It @ Franks...") silently breaks
  // name matching. Ids survive renames.
  const CURATED_VENDOR_IDS = new Set([
    5, // Find it at Frank's General Store — FestDash card
    6, // Homestead Life — founder card
    8, // CarlyIsFunny — created-by-NorthEDM card
  ]);
  const vendors = ((data ?? []) as Vendor[])
    .filter((v) => !CURATED_VENDOR_IDS.has(Number(v.id)))
    .slice(0, 1);

  return (
    <main className="min-h-screen text-neutral-100">

      {/* ── Beta tester call-out ─────────────────────────────── */}
      {testing.show && <Link
        href="/android"
        className="group block border-b border-white/10"
        style={{
          background:
            "linear-gradient(90deg, rgba(57,255,20,0.10) 0%, rgba(0,212,255,0.10) 50%, rgba(204,0,255,0.10) 100%)",
        }}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-center gap-2 px-6 py-2.5 text-center">
          <span className="text-sm">📱</span>
          <span className="font-dm-mono text-[11px] uppercase tracking-[0.2em] text-neutral-200 sm:text-xs">
            NorthEDM is on Android — help us launch.
          </span>
          <span
            className="rounded-full px-3 py-1 font-dm-mono text-[11px] font-semibold uppercase tracking-[0.15em] text-black transition group-hover:opacity-90 group-active:scale-95"
            style={{ background: "linear-gradient(90deg, #39FF14 0%, #00D4FF 100%)" }}
          >
            Become a Tester →
          </span>
        </div>
      </Link>}

      {/* ── Hero ──────────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        {/* Brand color radial glows */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse at 60% 0%, rgba(57,255,20,0.06) 0%, transparent 60%), radial-gradient(ellipse at 10% 80%, rgba(0,212,255,0.04) 0%, transparent 50%)",
          }}
        />
        <div className="relative mx-auto max-w-6xl px-6 py-14 sm:py-20">
          <p className="mb-3 font-dm-mono text-xs uppercase tracking-[0.3em] text-[#39FF14]">
            NorthEDM
          </p>
          <h1 className="font-bebas text-[clamp(3rem,12vw,6rem)] leading-none tracking-wide">
            Unite the<br className="sm:hidden" /> Northeast
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-neutral-300 sm:text-lg">
            Appalachian-rooted festival culture, vendor community, mushroom
            foraging, holistic goods, and a growing regional ecosystem.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:gap-4">
            <Link
              href={user ? "/forum" : "/signup"}
              className="flex items-center justify-center rounded-2xl bg-[#39FF14] px-6 py-4 text-base font-semibold text-black transition hover:opacity-90 active:scale-[0.98]"
            >
              {user ? "Go to Forum" : "Join the Community"}
            </Link>
            <Link
              href="/foraging"
              className="flex items-center justify-center rounded-2xl border border-white/15 px-6 py-4 text-base font-medium text-white transition hover:bg-white/5 active:scale-[0.98]"
            >
              Book a Foraging Tour
            </Link>
          </div>

          {/* Section buttons — the same tabs, colours and order as the menu */}
          <nav aria-label="Sections" className="mt-10 flex flex-wrap gap-2">
            {NAV_LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                aria-current={l.href === "/" ? "page" : undefined}
                className={`rounded-full px-4 py-2 font-dm-mono text-xs uppercase tracking-widest transition hover:brightness-125 active:scale-[0.97] ${l.bold ? "font-semibold" : ""}`}
                style={{ color: l.color, background: l.bg, border: `1px solid ${l.border}` }}
              >
                {l.label}
              </Link>
            ))}
          </nav>
        </div>
      </section>

      {/* ── Rescue: what it is and how to use it (owner, 2026-12-08) ── */}
      <section className="mx-auto max-w-6xl px-6 pb-6">
        <div className="relative overflow-hidden rounded-[2rem] border border-red-500/30 bg-red-500/[0.06] p-6 sm:p-8">
          <p className="font-dm-mono text-xs uppercase tracking-[0.3em] text-red-300">Rescue · Free</p>
          <h2 className="mt-2 font-bebas text-3xl tracking-wide sm:text-4xl">Need help at a festival? One tap sends your location.</h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-300 sm:text-base">
            Rescue sends your GPS position to the event&apos;s own medical and security team, and shows you when someone is on the way.
            It costs nothing. In a life-threatening emergency, always call 911 first.
          </p>
          <ol className="mt-5 grid gap-3 sm:grid-cols-3">
            {[
              { t: "Before you go", d: "Create a free account and save Rescue to your phone's home screen." },
              { t: "When you arrive", d: "Check in to the festival, so your request reaches its response team." },
              { t: "If you need help", d: "Open Rescue, choose what's wrong and press the button. Keep it open until help arrives." },
            ].map((s, i) => (
              <li key={s.t} className="rounded-2xl border border-white/10 bg-neutral-950/50 p-4">
                <span className="font-dm-mono text-xs text-red-300">0{i + 1}</span>
                <p className="mt-1 font-semibold text-white">{s.t}</p>
                <p className="mt-1 text-sm leading-relaxed text-neutral-400">{s.d}</p>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link href="/rescue" className="flex items-center justify-center rounded-2xl bg-red-600 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-red-500 active:scale-[0.98]">🆘 Open Rescue</Link>
            <Link href="/rescue#install" className="flex items-center justify-center rounded-2xl border border-white/15 px-6 py-3.5 text-sm font-medium text-white transition hover:bg-white/5 active:scale-[0.98]">Save it to your phone</Link>
            <Link href="/rescue/respond" className="flex items-center justify-center rounded-2xl border border-white/15 px-6 py-3.5 text-sm font-medium text-neutral-300 transition hover:bg-white/5 active:scale-[0.98]">Festival staff: become a first responder</Link>
          </div>
        </div>
      </section>

      {/* ── Check in to the event you're at ───────────────────── */}
      <FestCheckIn />

      {/* ── Guest sign-in panel (hidden for logged-in users) ─── */}
      {!user && (
        <section className="mx-auto max-w-6xl px-6 pb-6">
          <div className="relative overflow-hidden rounded-[2rem] border border-[#39FF14]/20 bg-[#39FF14]/[0.03] p-8 sm:p-10">
            {/* Glow */}
            <div
              className="pointer-events-none absolute -top-16 left-1/2 h-48 w-96 -translate-x-1/2 opacity-20"
              style={{ background: "radial-gradient(ellipse, #39FF14 0%, transparent 70%)" }}
            />
            <div className="relative lg:flex lg:items-center lg:gap-12">
              {/* Left copy */}
              <div className="mb-8 lg:mb-0 lg:flex-1">
                <p className="font-dm-mono text-xs uppercase tracking-[0.3em] text-[#39FF14]">
                  Join NorthEDM
                </p>
                <h2 className="mt-3 font-bebas text-3xl tracking-wide sm:text-4xl">
                  Your festival community starts here
                </h2>
                <p className="mt-3 max-w-md text-sm leading-6 text-neutral-400">
                  Post to the forum, follow festivals, connect with vendors,
                  book foraging tours, and connect with the full NorthEDM
                  ecosystem. One account for everything.
                </p>
                <ul className="mt-5 space-y-2">
                  {[
                    "Forum, replies & community groups",
                    "Vendor marketplace & direct messaging",
                    "Festival tracker & carpool boards",
                  ].map((benefit) => (
                    <li key={benefit} className="flex items-center gap-2 text-sm text-neutral-300">
                      <span className="text-[#39FF14]">✦</span>
                      {benefit}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Right: auth buttons */}
              <div className="w-full lg:w-80 lg:shrink-0">
                <SocialAuth next="/feed" />
                <div className="my-4 flex items-center gap-3">
                  <div className="h-px flex-1 bg-white/10" />
                  <span className="font-dm-mono text-[10px] uppercase tracking-widest text-neutral-600">or</span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>
                <Link
                  href="/signup"
                  className="flex w-full items-center justify-center rounded-xl border border-white/15 py-3 text-sm font-medium text-neutral-300 transition hover:bg-white/5 hover:text-white"
                >
                  Sign up with email
                </Link>
                <p className="mt-4 text-center font-dm-mono text-xs text-neutral-600">
                  Already a member?{" "}
                  <Link href="/login" className="text-[#3AFFD4] transition hover:opacity-80">
                    Log in
                  </Link>
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Feature cards ─────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-14">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <Link
              key={f.href}
              href={f.href}
              className="group flex flex-col rounded-3xl border border-white/[0.08] bg-white/[0.02] p-6 backdrop-blur-sm transition hover:border-white/20 hover:bg-white/[0.05] active:scale-[0.99]"
            >
              <span className="mb-3 text-3xl">{f.icon}</span>
              <h2 className="font-bebas text-2xl tracking-wide">{f.title}</h2>
              <p className="mt-2 flex-1 text-sm leading-6 text-neutral-400">{f.body}</p>
              <p className="mt-5 font-dm-mono text-xs uppercase tracking-widest text-[#3AFFD4] transition group-hover:text-white">
                {f.cta} →
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* ── Community / Forum CTA ─────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 pb-14">
        <div className="relative overflow-hidden rounded-[2rem] border border-[#3AFFD4]/20 bg-[#3AFFD4]/[0.04] p-8 sm:p-10">
          <div
            className="pointer-events-none absolute right-0 top-0 h-64 w-64 opacity-20"
            style={{
              background: "radial-gradient(circle, #3AFFD4 0%, transparent 70%)",
            }}
          />
          <p className="font-dm-mono text-xs uppercase tracking-[0.3em] text-[#3AFFD4]">
            CrowdWave Community
          </p>
          <h2 className="mt-3 font-bebas text-3xl tracking-wide sm:text-4xl">
            Connect with your people
          </h2>
          <p className="mt-3 max-w-lg text-sm leading-6 text-neutral-300 sm:text-base">
            The NorthEDM forum is where the community lives — lineups, carpool
            rides, foraging reports, vendor talk, and everything in between.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/forum"
              className="flex items-center justify-center rounded-2xl bg-[#3AFFD4] px-6 py-3.5 text-sm font-semibold text-black transition hover:opacity-90 active:scale-[0.98]"
            >
              Browse the Forum
            </Link>
            <Link
              href="/crowdwave"
              className="flex items-center justify-center rounded-2xl border border-white/15 px-6 py-3.5 text-sm font-medium text-white transition hover:bg-white/5 active:scale-[0.98]"
            >
              CrowdWave Hub
            </Link>
          </div>
        </div>
      </section>

      {/* ── FestDash connectivity CTA ─────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 pb-14">
        <div className="relative overflow-hidden rounded-[2rem] border border-orange-500/25 bg-orange-950/20 p-8 sm:p-10">
          <div
            className="pointer-events-none absolute right-0 top-0 h-64 w-64 opacity-20"
            style={{ background: "radial-gradient(circle, #FB923C 0%, transparent 70%)" }}
          />
          <p className="font-dm-mono text-xs uppercase tracking-[0.3em] text-orange-400">
            FestDash · FestEats
          </p>
          <h2 className="mt-3 font-bebas text-3xl tracking-wide sm:text-4xl">
            Local delivery for anywhere on Earth
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-neutral-300 sm:text-base">
            No street address needed. From a backwoods campground to a village with
            no postal code, FestDash delivers crafts, supplies and services and FestEats
            delivers food and drinks, guided by landmarks and a live GPS ping. If it&apos;s
            local, it&apos;s deliverable.
          </p>
          <div className="mt-5 flex flex-wrap gap-2 font-dm-mono text-[11px] uppercase tracking-widest">
            {["Food", "Crafts", "Services", "Anywhere"].map((c) => (
              <span
                key={c}
                className="rounded-full border border-orange-500/30 bg-orange-500/5 px-3 py-1 text-orange-300"
              >
                {c}
              </span>
            ))}
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/festdash"
              className="flex items-center justify-center rounded-2xl bg-orange-500 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-orange-400 active:scale-[0.98]"
            >
              FestDash: goods
            </Link>
            <Link
              href="/festeats"
              className="flex items-center justify-center rounded-2xl border border-orange-500/40 px-6 py-3.5 text-sm font-semibold text-orange-300 transition hover:bg-orange-500/10 active:scale-[0.98]"
            >
              FestEats: food
            </Link>
          </div>
        </div>
      </section>

      {/* ── Featured Vendors ──────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 pb-14">
        <div className="mb-6 flex items-end justify-between">
          <div>
            <p className="font-dm-mono text-xs uppercase tracking-[0.3em] text-[#39FF14]">
              Featured Vendors
            </p>
            <h2 className="mt-1 font-bebas text-3xl tracking-wide">
              The NorthEDM ecosystem
            </h2>
          </div>
          <Link
            href="/marketplace"
            className="shrink-0 font-dm-mono text-xs uppercase tracking-widest text-neutral-500 transition hover:text-neutral-300"
          >
            View all →
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Homestead Life — permanent founder vendor */}
          {homesteadPublic && (
          <div className="group flex flex-col rounded-3xl border border-[#3AFFD4]/30 bg-[#3AFFD4]/[0.04] p-6 transition hover:border-[#3AFFD4]/60 hover:bg-[#3AFFD4]/[0.07]">
            <div className="mb-3 flex items-start justify-between gap-2">
              <h3 className="font-bebas text-xl leading-snug tracking-wide">
                Homestead Life
              </h3>
              <span className="shrink-0 rounded-full bg-[#CC00FF]/15 px-2.5 py-0.5 font-dm-mono text-[10px] uppercase tracking-wide text-[#CC00FF]">
                Founder
              </span>
            </div>
            <p className="font-dm-mono text-xs uppercase tracking-widest text-neutral-600">
              Holistic Goods
            </p>
            <p className="mt-3 flex-1 text-sm leading-6 text-neutral-400">
              All-natural handmade products from a family farm in Millville, PA.
              Healing balms, essential oils, and nature-rooted wellness goods
              crafted with therapeutic-grade ingredients.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <a
                href="https://homestead-life.com/shop/ols/categories/everything-balm"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-[#3AFFD4]/15 px-3 py-1 font-dm-mono text-xs text-[#3AFFD4] transition hover:bg-[#3AFFD4]/25"
              >
                Buy Everything Balm →
              </a>
              <a
                href="https://homestead-life.com"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-white/5 px-3 py-1 font-dm-mono text-xs text-neutral-300 transition hover:bg-white/10"
              >
                Visit site
              </a>
              <span className="rounded-full bg-[#CC00FF]/10 px-3 py-1 font-dm-mono text-xs text-[#CC00FF]">
                Founder
              </span>
            </div>
          </div>
          )}

          {/* Find it at Frank's — on FestDash. Hidden while he's lights out. */}
          {frankPublic && (
          <div className="group flex flex-col rounded-3xl border border-orange-500/30 bg-orange-950/15 p-6 transition hover:border-orange-500/60 hover:bg-orange-950/25">
            <div className="mb-3 flex items-start justify-between gap-2">
              <h3 className="font-bebas text-xl leading-snug tracking-wide">
                Find it at Frank&apos;s General Store
              </h3>
              <span className="shrink-0 rounded-full bg-orange-500/15 px-2.5 py-0.5 font-dm-mono text-[10px] uppercase tracking-wide text-orange-400">
                FestDash
              </span>
            </div>
            <p className="font-dm-mono text-xs uppercase tracking-widest text-neutral-600">
              General Store
            </p>
            <p className="mt-3 flex-1 text-sm leading-6 text-neutral-400">
              A little of everything — gear, goods, and community staples. Order on
              FestDash and a runner brings it straight to you, wherever you are.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link
                href="/festdash/order?vendor=5"
                className="rounded-full bg-orange-500 px-3 py-1 font-dm-mono text-xs font-semibold text-white transition hover:bg-orange-400"
              >
                Order on FestDash →
              </Link>
              <Link
                href="/marketplace/5"
                className="rounded-full bg-white/5 px-3 py-1 font-dm-mono text-xs text-neutral-300 transition hover:bg-white/10"
              >
                View market
              </Link>
            </div>
          </div>
          )}

          {/* CJ's Foraging Tours — permanent founder vendor */}
          <Link
            href="/foraging"
            className="group flex flex-col rounded-3xl border border-[#FFB347]/30 bg-[#FFB347]/[0.04] p-6 transition hover:border-[#FFB347]/60 hover:bg-[#FFB347]/[0.07] active:scale-[0.99]"
          >
            <div className="mb-3 flex items-start justify-between gap-2">
              <h3 className="font-bebas text-xl leading-snug tracking-wide">
                CJ&apos;s Foraging Tours
              </h3>
              <span className="shrink-0 rounded-full bg-[#CC00FF]/15 px-2.5 py-0.5 font-dm-mono text-[10px] uppercase tracking-wide text-[#CC00FF]">
                Founder
              </span>
            </div>
            <p className="font-dm-mono text-xs uppercase tracking-widest text-neutral-600">
              Foraging &amp; Guided Tours
            </p>
            <p className="mt-3 flex-1 text-sm leading-6 text-neutral-400">
              Guided mushroom foraging experiences deep in the Appalachian
              woodlands. Learn to identify wild edibles, chanterelles, hen of
              the woods, and more with an experienced local guide.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <span className="rounded-full bg-[#FFB347]/10 px-3 py-1 font-dm-mono text-xs text-[#FFB347]">
                book a tour
              </span>
              <span className="rounded-full bg-[#CC00FF]/10 px-3 py-1 font-dm-mono text-xs text-[#CC00FF]">
                Founder
              </span>
            </div>
          </Link>

          {/* CarlyIsFunny — created by NorthEDM */}
          {carlyPublic && (
          <div className="group flex flex-col rounded-3xl border border-[#FF5C3A]/30 bg-[#FF5C3A]/[0.04] p-6 transition hover:border-[#FF5C3A]/60 hover:bg-[#FF5C3A]/[0.07]">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="font-dm-mono text-[10px] uppercase tracking-[0.25em] text-[#FF5C3A]">
                Created by NorthEDM
              </p>
              <span className="shrink-0 rounded-full bg-[#CC00FF]/15 px-2.5 py-0.5 font-dm-mono text-[10px] uppercase tracking-wide text-[#CC00FF]">
                Featured
              </span>
            </div>
            <h3 className="font-bebas text-xl leading-snug tracking-wide">CarlyIsFunny</h3>
            <p className="font-dm-mono text-xs uppercase tracking-widest text-neutral-600">
              Comedy · Stand-up
            </p>
            <p className="mt-3 flex-1 text-sm leading-6 text-neutral-400">
              Raw. Real. Relentless. — stand-up comedian Carly Dreizen brings edgy
              live comedy and hosting to stages across the Northeast and beyond.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <a
                href="https://carlyisfunny.com"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-[#FF5C3A]/10 px-3 py-1 font-dm-mono text-xs text-[#FF5C3A] transition hover:bg-[#FF5C3A]/20"
              >
                Visit site →
              </a>
              <a
                href="https://carlyisfunny.com/#booking"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-[#39FF14]/10 px-3 py-1 font-dm-mono text-xs text-[#39FF14] transition hover:bg-[#39FF14]/20"
              >
                Book an appearance
              </a>
            </div>
          </div>
          )}

          {vendors.map((vendor) => (
            <Link
              key={vendor.id}
              href={`/marketplace/${vendor.id}`}
              className="group flex flex-col rounded-3xl border border-[#39FF14]/20 bg-[#39FF14]/[0.03] p-6 transition hover:border-[#39FF14]/40 hover:bg-[#39FF14]/[0.06] active:scale-[0.99]"
            >
              <div className="mb-3 flex items-start justify-between gap-2">
                <h3 className="font-bebas text-xl leading-snug tracking-wide">
                  {vendor.name || "Unnamed Vendor"}
                </h3>
                {vendor.vendor_type === "featured" && (
                  <span className="shrink-0 rounded-full bg-purple-500/20 px-2.5 py-0.5 font-dm-mono text-[10px] uppercase tracking-wide text-purple-300">
                    Featured
                  </span>
                )}
              </div>
              <p className="font-dm-mono text-xs uppercase tracking-widest text-neutral-600">
                {vendor.category || "uncategorized"}
              </p>
              <p className="mt-3 flex-1 text-sm leading-6 text-neutral-400">
                {vendor.description || "No description available."}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <span className="rounded-full bg-[#39FF14]/10 px-3 py-1 font-dm-mono text-xs text-[#39FF14]">
                  {vendor.vendor_type || "listed"}
                </span>
                {vendor.is_founder && (
                  <span className="rounded-full bg-[#CC00FF]/10 px-3 py-1 font-dm-mono text-xs text-[#CC00FF]">
                    Founder
                  </span>
                )}
              </div>
            </Link>
          ))}

          {/* Sponsored — Kepner, Kepner & Corba (condensed bulletin) */}
          <div className="flex flex-col self-start rounded-2xl border border-[#00D4FF]/20 bg-[#00D4FF]/[0.04] p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="font-dm-mono text-[10px] uppercase tracking-[0.25em] text-[#00D4FF]">
                Sponsored · Est. 1950
              </p>
              <span className="rounded-full bg-white/5 px-2 py-0.5 font-dm-mono text-[9px] uppercase tracking-wide text-neutral-500">
                Ad
              </span>
            </div>

            <h3 className="font-bebas text-lg leading-snug tracking-wide">
              Kepner, Kepner &amp; Corba, P.C.
            </h3>
            <p className="mt-0.5 font-dm-mono text-[10px] uppercase tracking-widest text-neutral-500">
              Aggressive. Dedicated. Experienced.
            </p>

            {/* Contact */}
            <p className="mt-3 font-dm-mono text-[9px] uppercase tracking-widest text-neutral-600">
              Contact
            </p>
            <ul className="mt-1 space-y-1 text-xs text-neutral-400">
              <li>
                <a
                  href="https://maps.google.com/?q=123+West+Front+Street+Berwick+PA+18603"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-1.5 transition hover:text-[#00D4FF]"
                >
                  <span className="mt-0.5 shrink-0">📍</span>
                  <span>123 West Front St, Berwick, PA 18603</span>
                </a>
              </li>
              <li>
                <a
                  href="tel:+15702317418"
                  className="flex items-center gap-1.5 transition hover:text-[#00D4FF]"
                >
                  <span>📞</span>
                  <span>(570) 231-7418</span>
                </a>
              </li>
              <li>
                <a
                  href="https://www.kkclaw.com/contact-us/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 transition hover:text-[#00D4FF]"
                >
                  <span>✉️</span>
                  <span>Send a Message</span>
                </a>
              </li>
            </ul>

            {/* Attorneys */}
            <p className="mt-3 font-dm-mono text-[9px] uppercase tracking-widest text-neutral-600">
              Attorneys · 78 Yrs Combined
            </p>
            <ul className="mt-1 space-y-1 text-xs text-neutral-400">
              {[
                "Franklin E. Kepner, Jr.",
                "Alice T. K. Corba",
                "Franklin E. Kepner, III",
              ].map((name) => (
                <li key={name} className="flex items-center gap-1.5">
                  <span className="text-[#00D4FF]/50">⚖️</span>
                  <a
                    href="https://www.kkclaw.com/attorneys/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition hover:text-[#00D4FF]"
                  >
                    {name}
                  </a>
                </li>
              ))}
            </ul>

            {/* Practice areas */}
            <p className="mt-3 font-dm-mono text-[9px] uppercase tracking-widest text-neutral-600">
              Practice Areas
            </p>
            <div className="mt-1 flex flex-wrap gap-1">
              {[
                { label: "Personal Injury",  href: "https://www.kkclaw.com/practice-areas/" },
                { label: "Employment Law",   href: "https://www.kkclaw.com/practice-areas/employment-law/" },
                { label: "Family Law",       href: "https://www.kkclaw.com/practice-areas/" },
                { label: "Criminal Defense", href: "https://www.kkclaw.com/practice-areas/" },
                { label: "Real Estate",      href: "https://www.kkclaw.com/practice-areas/" },
                { label: "Civil Litigation", href: "https://www.kkclaw.com/practice-areas/" },
                { label: "Probate & Estate", href: "https://www.kkclaw.com/practice-areas/" },
              ].map((area) => (
                <a
                  key={area.label}
                  href={area.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-[#00D4FF]/15 bg-[#00D4FF]/5 px-2 py-0.5 font-dm-mono text-[10px] text-[#00D4FF]/70 transition hover:border-[#00D4FF]/40 hover:bg-[#00D4FF]/10 hover:text-[#00D4FF]"
                >
                  {area.label}
                </a>
              ))}
            </div>

            {/* CTAs */}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 font-dm-mono text-[11px] uppercase tracking-widest">
              <a
                href="https://www.kkclaw.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#00D4FF] transition hover:text-white"
              >
                Visit kkclaw.com →
              </a>
              <a
                href="tel:+15702317418"
                className="text-neutral-400 transition hover:text-white"
              >
                Call
              </a>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

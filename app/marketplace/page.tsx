import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import type { Metadata } from "next";
import { brandsForVendors, viewerWantsShopFonts } from "@/utils/shopBrand";
import { ShopFontToggle } from "@/app/components/ShopFontToggle";
import { publicVendorIds } from "@/utils/vendorVisibility";
import { CountryCards } from "@/app/components/CountryCards";
import { hasRank } from "@/utils/ranks";

export const metadata: Metadata = {
  title: "Marketplace",
  description:
    "Browse the NorthEDM Marketplace — mushrooms, holistic goods, art, festival gear, workshops, and founder vendors across the Northeast.",
  openGraph: {
    title: "NorthEDM Marketplace",
    description:
      "Mushrooms, holistic goods, art, festival gear, workshops, and founder vendors across the Northeast.",
    url: "https://northedm.com/marketplace",
  },
};

type Vendor = {
  id: number;
  name: string | null;
  category: string | null;
  description: string | null;
  vendor_type: string | null;
  is_founder: boolean | null;
  website: string | null;
  accent_color: string | null;
  user_id: string | null;
  suspended_at: string | null;
  country?: string | null;
};

function normalizeUrl(url: string) {
  return /^https?:\/\//.test(url) ? url : `https://${url}`;
}

const categories = [
  {
    title: "Mushrooms",
    description:
      "Foraged, culinary, dried, powdered, and specialty mushroom offerings.",
  },
  {
    title: "Holistic Goods",
    description:
      "Nature-rooted wellness goods, body products, and handcrafted items.",
  },
  {
    title: "Art & Crafts",
    description:
      "Creative work, handmade art, trinkets, festival expression, and decor.",
  },
  {
    title: "Festival Gear",
    description:
      "Useful and expressive gear for music, travel, events, and lifestyle.",
  },
  {
    title: "Animal & Homestead",
    description:
      "Feeders, isopods, colony-related offerings, and practical small-scale goods.",
  },
  {
    title: "Workshops & Experiences",
    description:
      "Foraging tours, educational sessions, skill-sharing, and immersive experiences.",
  },
];

export default async function MarketplacePage() {
  const supabase = await createClient();

  const { data } = await supabase
    .from("vendors")
    .select("id, name, category, description, vendor_type, is_founder, website, accent_color, user_id, suspended_at, country")
    .eq("status", "approved")
    .eq("is_public", true)
    .order("created_at", { ascending: false });

  const allVendors = (data ?? []) as Vendor[];
  // This is the US marketplace (owner, 2026-12-10): the page lists US shops.
  // A shop in another country is reached from the "Shops in other countries"
  // strip under the list, which links to its country page.
  const vendors = allVendors.filter((v) => String(v.country || "US").toUpperCase() === "US");
  const byCountry = new Map<string, number>();
  for (const v of allVendors) {
    const c = String(v.country || "US").toUpperCase();
    if (c !== "US" && !v.suspended_at) byCountry.set(c, (byCountry.get(c) ?? 0) + 1);
  }
  const countryCounts = [...byCountry.entries()].sort((a, b) => b[1] - a[1]).map(([code, shops]) => ({ code, shops }));

  // The marketplace keeps the NorthEDM look; each shop's name shows in its own
  // font (unless its operator or this visitor has shop fonts switched off).
  const [brands, viewerFonts] = await Promise.all([brandsForVendors(vendors), viewerWantsShopFonts()]);
  const anyShopFont = [...brands.values()].some((b) => b.hasFont);

  // Which vendors are active on FestDash → show an "Order on FestDash" button
  // on their card. Read via service role (festdash_vendors isn't anon-readable).
  const admin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
  const { data: fdRows } = await admin
    .from("festdash_vendors")
    .select("vendor_id")
    .eq("is_active", true);
  const festdashIds = new Set<number>((fdRows ?? []).map((r) => r.vendor_id as number));
  // A vendor with a LIVE store (active + paid) gets their card pointed at it;
  // their own store wins over a shared one they also sell in. Everyone else
  // keeps the marketplace vendor page. Owner's decision, 2026-11-03.
  const { data: svRows } = await admin
    .from("store_vendors")
    .select("vendor_id, stores(slug, active, billing_status, owner_user_id)")
    .in("vendor_id", vendors.map((v) => v.id))
    .eq("status", "approved");
  type SvRow = { vendor_id: number; stores: { slug: string; active: boolean; billing_status: string; owner_user_id: string } | { slug: string; active: boolean; billing_status: string; owner_user_id: string }[] | null };
  const storeFor = new Map<number, string>();
  for (const r of (svRows ?? []) as SvRow[]) {
    const list = (Array.isArray(r.stores) ? r.stores : r.stores ? [r.stores] : []).filter((s) => s.active && s.billing_status === "active");
    if (!list.length) continue;
    const v = vendors.find((x) => x.id === r.vendor_id);
    const own = list.find((s) => v?.user_id && s.owner_user_id === v.user_id);
    const pick = own ?? list[0];
    if (own || !storeFor.has(r.vendor_id)) storeFor.set(r.vendor_id, pick.slug);
  }
  const publicVendors = await publicVendorIds([5, 6]);
  const frankPublic = publicVendors.has(5);
  const homesteadPublic = publicVendors.has(6);

  // Show the "get your own Marketplace" CTA to anyone who doesn't already have access.
  const { data: { user } } = await supabase.auth.getUser();
  let hasMarketplace = false;
  if (user) {
    const { data: me } = await supabase
      .from("user_profiles")
      .select("is_marketplace, role, extra_ranks")
      .eq("id", user.id)
      .single();
    hasMarketplace = !!me?.is_marketplace || hasRank(me, "merchant");
  }

  return (
    <main className="min-h-screen text-neutral-100">
      {!hasMarketplace && (
        <Link
          href="/marketplace/apply"
          className="group block border-b border-white/10"
          style={{ background: "linear-gradient(90deg, rgba(0,212,255,0.10) 0%, rgba(57,255,20,0.08) 100%)" }}
        >
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-1.5 px-6 py-4 text-center">
            <span className="font-dm-mono text-xs uppercase tracking-[0.25em] text-neutral-200 sm:text-sm">
              Want to have your own NorthEDM Marketplace?
            </span>
            <span
              className="rounded-full px-5 py-1.5 font-dm-mono text-sm font-bold uppercase tracking-[0.15em] text-black transition group-hover:opacity-90 group-active:scale-95"
              style={{ background: "linear-gradient(90deg, #00D4FF 0%, #39FF14 100%)" }}
            >
              &gt;&gt;CLICK HERE&lt;&lt;
            </span>
          </div>
        </Link>
      )}
      <section className="border-b border-white/10">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <p className="mb-4 text-sm uppercase tracking-[0.3em] text-green-300">
            Marketplace
          </p>

          <h1 className="max-w-4xl text-5xl font-semibold leading-tight md:text-7xl">
            A growing ecosystem of goods, culture, and local value.
          </h1>

          <p className="mt-6 max-w-3xl text-lg leading-8 text-neutral-300">
            NorthEDM Marketplace is a hub for vendors, creators, suppliers, and
            founder-led offerings across the Northeast.
          </p>

          <div className="mt-8 flex flex-wrap gap-4">
            <Link
              href="/vendors/apply"
              className="rounded-2xl bg-green-400 px-6 py-3 font-medium text-black transition hover:scale-[1.02]"
            >
              Apply as a Vendor
            </Link>

            <Link
              href="/requests"
              className="rounded-2xl border border-white/15 px-6 py-3 font-medium text-white transition hover:bg-white/5"
            >
              Submit a Request
            </Link>
          </div>
        </div>
      </section>

      {/* ── Homestead Life Founder Spotlight (+ Frank). Each hidden while lights out. */}
      {(homesteadPublic || frankPublic) && (
      <section className="mx-auto max-w-6xl px-6 pt-16 pb-4">
        {homesteadPublic && (
        <div className="relative overflow-hidden rounded-[2rem] border border-[#3AFFD4]/25 bg-[#3AFFD4]/[0.04] p-8 sm:p-10">
          <div
            className="pointer-events-none absolute right-0 top-0 h-72 w-72 opacity-15"
            style={{ background: "radial-gradient(circle, #3AFFD4 0%, transparent 70%)" }}
          />
          <div className="relative flex flex-col gap-8 md:flex-row md:items-start">
            {/* Left — vendor info */}
            <div className="flex-1">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#E8FF47]/15 px-3 py-0.5 font-dm-mono text-xs uppercase tracking-widest text-[#E8FF47]">
                  Founder Vendor
                </span>
                <span className="rounded-full bg-[#3AFFD4]/15 px-3 py-0.5 font-dm-mono text-xs uppercase tracking-widest text-[#3AFFD4]">
                  Featured
                </span>
              </div>
              <h2 className="font-bebas text-4xl tracking-wide sm:text-5xl">
                Homestead Life
              </h2>
              <p className="mt-1 font-dm-mono text-xs uppercase tracking-widest text-neutral-500">
                Millville, PA · Holistic Goods
              </p>
              <p className="mt-4 max-w-xl text-sm leading-7 text-neutral-300">
                A family farm in Pennsylvania making all-natural, handcrafted
                wellness products using 100% pure therapeutic-grade essential
                oils and ingredients straight from the land. Healing balms,
                skincare, and homestead goods for people and animals alike.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a
                  href="https://homestead-life.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-[#3AFFD4] px-5 py-2.5 text-sm font-semibold text-black transition hover:opacity-90"
                >
                  Visit Shop
                </a>
                <a
                  href="https://www.facebook.com/share/1EMFAF2yrh/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border border-white/15 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-white/5"
                >
                  Follow on Facebook
                </a>
              </div>
            </div>

            {/* Right — Everything Balm spotlight */}
            <div className="w-full rounded-2xl border border-white/10 bg-neutral-900/60 p-6 md:w-72 md:shrink-0">
              <p className="mb-2 font-dm-mono text-[10px] uppercase tracking-widest text-neutral-500">
                Featured Product
              </p>
              <h3 className="font-bebas text-2xl tracking-wide">
                Everything Balm
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-neutral-400">
                All-natural intensive healing balm made with Raw Shea Butter,
                Beeswax, Coconut Oil, Sweet Almond Oil, Local Honey, and a
                unique essential oil blend.
              </p>
              <ul className="mt-3 space-y-1">
                {[
                  "Eczema & Psoriasis",
                  "Dry, cracked skin & hands",
                  "Cuts, burns & bug bites",
                  "Poison Ivy / Oak",
                  "Pets — horses, dogs, cats",
                ].map((use) => (
                  <li key={use} className="flex items-center gap-2 text-xs text-neutral-500">
                    <span className="text-[#3AFFD4]">✓</span> {use}
                  </li>
                ))}
              </ul>
              <p className="mt-3 font-dm-mono text-[10px] text-neutral-600">
                Available in 4 oz tin · 1 oz tube · .75 oz travel tin
              </p>
              <a
                href="https://homestead-life.com/shop/ols/products/everything-balm"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 block rounded-xl border border-[#3AFFD4]/30 px-4 py-2 text-center font-dm-mono text-xs uppercase tracking-widest text-[#3AFFD4] transition hover:bg-[#3AFFD4]/10"
              >
                Shop Everything Balm
              </a>
            </div>
          </div>
        </div>
        )}

        {/* Find it at Frank's — featured, delivered on FestDash. Hidden while he's lights out. */}
        {frankPublic && (
        <div className="relative mt-4 overflow-hidden rounded-[2rem] border border-orange-500/25 bg-orange-950/15 p-8 sm:p-10">
          <div
            className="pointer-events-none absolute right-0 top-0 h-72 w-72 opacity-15"
            style={{ background: "radial-gradient(circle, #FB923C 0%, transparent 70%)" }}
          />
          <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="flex-1">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-orange-500/15 px-3 py-0.5 font-dm-mono text-xs uppercase tracking-widest text-orange-400">
                  On FestDash
                </span>
                <span className="rounded-full bg-[#3AFFD4]/15 px-3 py-0.5 font-dm-mono text-xs uppercase tracking-widest text-[#3AFFD4]">
                  Featured
                </span>
              </div>
              <h2 className="font-bebas text-4xl tracking-wide sm:text-5xl">
                Find it at Frank&apos;s General Store
              </h2>
              <p className="mt-1 font-dm-mono text-xs uppercase tracking-widest text-neutral-500">
                General Store · Delivered on FestDash
              </p>
              <p className="mt-4 max-w-xl text-sm leading-7 text-neutral-300">
                A general store with a little of everything — gear, goods, and
                community staples. Order it on FestDash and a runner brings it
                straight to you, wherever you are.
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-3 sm:flex-row md:flex-col">
              <Link
                href="/festdash/order?vendor=5"
                className="rounded-xl bg-orange-500 px-6 py-3 text-center text-sm font-semibold text-white transition hover:bg-orange-400"
              >
                Order on FestDash
              </Link>
              <Link
                href="/marketplace/5"
                className="rounded-xl border border-white/15 px-6 py-3 text-center text-sm font-medium text-white transition hover:bg-white/5"
              >
                View market
              </Link>
            </div>
          </div>
        </div>
        )}
      </section>
      )}

      {vendors.length > 0 ? (
        <section className="mx-auto max-w-6xl px-6 py-16">
          <div className="mb-8">
            <p className="text-sm uppercase tracking-[0.3em] text-green-300">
              Vendors
            </p>
            <h2 className="mt-3 text-3xl font-semibold">
              Active vendors in the NorthEDM ecosystem
            </h2>
            {anyShopFont && <ShopFontToggle enabled={viewerFonts} className="mt-4" />}
          </div>

          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {vendors.map((vendor) => (
              <div
                key={vendor.id}
                className="group relative rounded-3xl border border-white/10 bg-white/[0.03] p-6 transition hover:bg-white/[0.05]"
              >
                {/* Whole-card link to the vendor's page. The content layers above it are
                    pointer-events-none so a tap anywhere on the card reaches this link;
                    only the real buttons opt back in. Before 2026-11-03 the text blocks
                    swallowed every tap and the card went nowhere on a phone. */}
                <Link
                  href={storeFor.has(vendor.id) ? `/${storeFor.get(vendor.id)}` : `/marketplace/${vendor.id}`}
                  aria-label={`View ${vendor.name || "vendor"}`}
                  className="absolute inset-0 z-0 rounded-3xl"
                />
                <div className="pointer-events-none relative z-10 flex items-center justify-between gap-3">
                  <h3 className="text-2xl font-semibold"
                    style={brands.get(vendor.id)?.font ? { fontFamily: brands.get(vendor.id)!.font!, fontWeight: 400 } : undefined}>
                    {vendor.name || "Unnamed Vendor"}
                  </h3>

                  {/* Only admins and the vendor themself can read a lights-out vendor (RLS), so this
                      tag only ever appears to them — it says why they still see it. */}
                  {vendor.suspended_at ? (
                    <span className="rounded-full bg-[#FFC93C]/15 px-3 py-1 font-dm-mono text-[10px] uppercase tracking-widest text-[#FFC93C]">
                      Lights out · hidden from the public
                    </span>
                  ) : null}
                  {vendor.vendor_type === "featured" ? (
                    <span className="rounded-full bg-purple-500/20 px-3 py-1 text-xs text-purple-300">
                      Featured
                    </span>
                  ) : null}
                </div>

                {/* A vendor who picked an accent gets their tags in it; others stay grey. */}
                <p className="pointer-events-none relative z-10 mt-3 text-sm text-neutral-400"
                  style={vendor.accent_color ? { color: vendor.accent_color } : undefined}>
                  {vendor.category || "uncategorized"}
                </p>

                <p className="pointer-events-none relative z-10 mt-4 text-neutral-300">
                  {vendor.description || "No description available."}
                </p>

                <div className="pointer-events-none relative z-10 mt-5 flex flex-wrap items-center gap-2 text-sm">
                  <span className="rounded-full bg-white/10 px-3 py-1">
                    {vendor.vendor_type || "listed"}
                  </span>
                  {vendor.is_founder ? (
                    <span className="rounded-full bg-green-500/20 px-3 py-1 text-green-300">
                      Founder Vendor
                    </span>
                  ) : null}
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    {festdashIds.has(vendor.id) ? (
                      <Link
                        href={`/festdash/order?vendor=${vendor.id}`}
                        className="pointer-events-auto rounded-full bg-orange-500 px-3 py-1 text-xs font-semibold text-white transition hover:bg-orange-400"
                      >
                        Order on FestDash
                      </Link>
                    ) : null}
                    {festdashIds.has(vendor.id) ? (
                      <Link
                        href={storeFor.has(vendor.id) ? `/${storeFor.get(vendor.id)}` : `/marketplace/${vendor.id}`}
                        className="pointer-events-auto rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/10"
                      >
                        {storeFor.has(vendor.id) ? "Open store" : "View market"}
                      </Link>
                    ) : null}
                    {vendor.website ? (
                      <a
                        href={normalizeUrl(vendor.website)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="pointer-events-auto rounded-full bg-[#3AFFD4] px-3 py-1 text-xs font-semibold text-black transition hover:opacity-90"
                      >
                        Visit Site →
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mx-auto max-w-6xl px-6 py-16">
        <div className="mb-8">
          <p className="text-sm uppercase tracking-[0.3em] text-neutral-400">
            Categories
          </p>
          <h2 className="mt-3 text-3xl font-semibold">Marketplace lanes</h2>
          <p className="mt-3 max-w-2xl text-neutral-300">
            These categories define the structure of the platform as we expand
            vendor intake and product visibility.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {categories.map((category) => (
            <div
              key={category.title}
              className="rounded-3xl border border-white/10 bg-white/[0.03] p-6"
            >
              <h3 className="text-2xl font-semibold">{category.title}</h3>
              <p className="mt-3 leading-7 text-neutral-300">
                {category.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      <CountryCards countries={countryCounts} />

      <section className="mx-auto max-w-6xl px-6 pb-16">
        <div className="rounded-[2rem] border border-white/10 bg-white/[0.03] p-8">
          <p className="text-sm uppercase tracking-[0.3em] text-green-300">
            Vendor Network
          </p>
          <h2 className="mt-3 text-3xl font-semibold">
            Public vendors, private suppliers, and featured partners
          </h2>
          <p className="mt-4 max-w-3xl leading-8 text-neutral-300">
            NorthEDM supports multiple vendor paths: private supplier
            relationships, public marketplace listings, and featured vendor
            placement for standout contributors.
          </p>

          <div className="mt-8 flex flex-wrap gap-4">
            <Link
              href="/vendors/apply"
              className="rounded-2xl bg-green-400 px-6 py-3 font-medium text-black transition hover:scale-[1.02]"
            >
              Become a Vendor
            </Link>

            <Link
              href="/admin"
              className="rounded-2xl border border-white/15 px-6 py-3 font-medium text-white transition hover:bg-white/5"
            >
              Admin Hub
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}

import Link from "next/link";
import { countryName, flagEmoji } from "@/utils/currencies";

/**
 * "Shops in other countries" on /marketplace — a quiet strip under the US
 * vendor list, one link per country outside the US that has a public shop
 * (owner, 2026-12-10: NorthEDM is a US site that can link other countries).
 * New countries appear on their own once a shop there is approved
 * (vendors.country).
 */
export function CountryCards({ countries }: { countries: { code: string; shops: number }[] }) {
  if (!countries.length) return null;
  return (
    <section className="mx-auto max-w-6xl px-6 pb-12">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/10 pt-6">
        <p className="font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Shops in other countries</p>
        {countries.map((c) => (
          <Link key={c.code} href={`/marketplace/country/${c.code.toLowerCase()}`}
            className="rounded-full border border-white/15 px-3 py-1 text-sm text-neutral-300 transition hover:border-white/40 hover:text-white">
            <span aria-hidden>{flagEmoji(c.code)}</span> {countryName(c.code)} <span className="text-neutral-500">· {c.shops}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

import Link from "next/link";
import { IntlPaymentNote } from "@/app/components/IntlPaymentNote";

export const metadata = {
  title: "FestDash Africa — Local Delivery Without Street Addresses",
  description:
    "FestDash Africa: order from local shops and have a runner bring it to you, guided by landmark directions and a live GPS ping. No street address or postal code needed. Starting in The Gambia.",
};

// FestDash for shops and customers in Africa (owner, 2026-12-08). The main
// /festdash page is the US festival page; everything specific to the
// coordinator regions lives here and is linked from there. How people pay
// (card today; wallets or other rails later) is still being decided, so this
// page states only what checkout does now: utils/localRules.ts.
export default function FestDashAfricaPage() {
  return (
    <main className="min-h-screen">
      <section className="relative overflow-hidden border-b border-white/10 bg-gradient-to-b from-orange-950/40 to-neutral-950 px-6 py-24 text-center">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-orange-500/10 via-transparent to-transparent" />
        <div className="relative mx-auto max-w-3xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-orange-500/30 bg-orange-500/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-orange-400">
            <span aria-hidden>🌍</span> Starting in The Gambia
          </div>
          <h1 className="font-bebas text-6xl tracking-wide text-white md:text-8xl">
            Fest<span className="text-orange-400">Dash</span> Africa
          </h1>
          <p className="mt-4 text-xl text-neutral-300">Local delivery where the street addresses stop.</p>
          <p className="mx-auto mt-3 max-w-xl text-neutral-500">
            Order from a shop near you and a runner brings it to your home,
            your compound or your village square. If someone can point to it,
            FestDash can deliver to it.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/festdash/order" className="rounded-2xl bg-orange-500 px-6 py-3 font-semibold text-white transition hover:bg-orange-400">
              Order Now
            </Link>
            <Link href="/marketplace/country/GM" className="rounded-2xl border border-white/15 px-6 py-3 font-semibold text-neutral-300 transition hover:bg-white/5">
              Shops in The Gambia
            </Link>
            <Link href="/festdash/shop-setup" className="rounded-2xl border border-orange-500/40 px-6 py-3 font-semibold text-orange-300 transition hover:bg-orange-500/10">
              Set up your shop →
            </Link>
          </div>
          <div className="mt-4 flex justify-center"><IntlPaymentNote /></div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-6 py-20">
        <h2 className="mb-2 text-center font-bebas text-4xl tracking-wide text-white">How It Works</h2>
        <p className="mb-12 text-center text-neutral-500">No street signs or postal code needed</p>
        <div className="grid gap-6 md:grid-cols-4">
          {[
            { step: "01", icon: "🏪", title: "Pick a shop", desc: "Choose a local shop on the order page and add what you want." },
            { step: "02", icon: "📍", title: "Say where you are", desc: "Give a landmark and drop a pin. Or choose to pick up at the shop." },
            { step: "03", icon: "💳", title: "Pay", desc: "Pay by Visa, Mastercard, debit card or Google Pay. A transfer fee is added to orders from shops outside the US." },
            { step: "04", icon: "🔢", title: "Receive it", desc: "The runner hands it over and you confirm with your 4-digit code." },
          ].map((s) => (
            <div key={s.step} className="rounded-2xl border border-white/8 bg-white/3 p-6 text-center">
              <div className="mb-3 text-3xl">{s.icon}</div>
              <div className="mb-1 font-dm-mono text-xs text-orange-400">{s.step}</div>
              <h3 className="mb-2 font-semibold text-white">{s.title}</h3>
              <p className="text-sm text-neutral-500">{s.desc}</p>
            </div>
          ))}
        </div>
        <p className="mx-auto mt-10 max-w-2xl rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-4 text-center text-sm text-neutral-400">
          More ways to pay in Africa are being worked out. This page will be updated when they are ready.
        </p>
      </section>

      <section className="mx-auto max-w-5xl px-6 pb-20">
        <div className="rounded-3xl border border-orange-500/25 bg-gradient-to-br from-orange-950/30 to-transparent p-8 md:flex md:items-center md:justify-between md:gap-8">
          <div className="max-w-xl">
            <p className="font-dm-mono text-xs uppercase tracking-widest text-orange-400">Own a shop?</p>
            <h2 className="mt-1 font-bebas text-4xl tracking-wide text-white">Put your shop on FestDash</h2>
            <p className="mt-2 text-neutral-400">
              Create your account, tell us what you sell, and your local coordinator takes it from there.
              The walkthrough shows your fee and your share of each sale before you apply.
            </p>
          </div>
          <Link href="/festdash/shop-setup" className="mt-6 inline-flex shrink-0 rounded-2xl bg-orange-500 px-6 py-3 font-semibold text-white transition hover:bg-orange-400 md:mt-0">
            Start the walkthrough →
          </Link>
        </div>
        <p className="mt-8 text-center text-sm text-neutral-500">
          Looking for festival delivery in the US? <Link href="/festdash" className="text-orange-300 underline underline-offset-4">Go to FestDash</Link>.
        </p>
      </section>
    </main>
  );
}

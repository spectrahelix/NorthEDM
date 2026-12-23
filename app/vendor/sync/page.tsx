"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BackBar } from "@/app/components/BackBar";

/**
 * Sync inventory — one item list, two places it can sell. The seller ticks,
 * per item, the Marketplace (market page + store) and Festival delivery, and
 * marks food: food sells on FestEats, everything else on FestDash
 * (utils/festLines.ts).
 */
type Item = {
  id: number; name: string | null; variant_label: string | null; price: number | null; image_url: string | null;
  is_public: boolean; status: string; on_marketplace: boolean; on_festdash: boolean; is_food: boolean;
};

export default function SyncInventoryPage() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [saved, setSaved] = useState<Record<number, string>>({});
  const [festdash, setFestdash] = useState(false);
  const [state, setState] = useState<"loading" | "none" | "ok">("loading");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const keyOf = (i: Item) => `${i.on_marketplace ? 1 : 0}${i.on_festdash ? 1 : 0}${i.is_food ? 1 : 0}`;

  useEffect(() => {
    (async () => {
      const r = await fetch("/api/vendor/products/channels");
      if (r.status === 401) { router.push("/login?next=/vendor/sync"); return; }
      if (!r.ok) { setState("none"); return; }
      const j = (await r.json()) as { festdash: boolean; items: Item[] };
      setItems(j.items); setFestdash(j.festdash);
      setSaved(Object.fromEntries(j.items.map((i) => [i.id, keyOf(i)])));
      setState("ok");
    })();
  }, [router]);

  const changed = items.filter((i) => saved[i.id] !== keyOf(i));
  const set = (id: number, patch: Partial<Item>) => { setMsg(""); setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i))); };
  const syncAll = () => { setMsg(""); setItems((list) => list.map((i) => ({ ...i, on_marketplace: true, on_festdash: true }))); };

  async function save() {
    setBusy(true); setMsg("");
    const r = await fetch("/api/vendor/products/channels", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: changed.map((i) => ({ id: i.id, on_marketplace: i.on_marketplace, on_festdash: i.on_festdash, is_food: i.is_food })) }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok || j.saved !== changed.length) { setMsg(j.error ?? "Not everything saved — reload and try again."); return; }
    setSaved(Object.fromEntries(items.map((i) => [i.id, keyOf(i)])));
    setMsg(`Saved ${j.saved} item${j.saved === 1 ? "" : "s"}.`);
  }

  if (state === "loading") return <main className="flex min-h-screen items-center justify-center font-dm-mono text-sm text-neutral-500">Loading your items…</main>;
  if (state === "none") {
    return (
      <main className="flex min-h-screen items-center justify-center px-6 text-center text-neutral-100">
        <div>
          <h1 className="font-bebas text-3xl tracking-wide">No shop on this account</h1>
          <Link href="/marketplace" className="mt-4 inline-block text-sm text-[#00D4FF] hover:underline">Go to the Marketplace →</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen px-6 py-14 text-neutral-100">
      <div className="mx-auto max-w-3xl">
        <BackBar crumbs={[{ label: "My Shop", href: "/vendor" }]} fallback="/vendor" />
        <p className="font-dm-mono text-xs uppercase tracking-[0.3em] text-[#00D4FF]">My Shop</p>
        <h1 className="mt-2 font-bebas text-5xl tracking-wide">Sync Inventory</h1>
        <p className="mt-3 text-sm text-neutral-400">
          You have one item list. Tick where each item sells: the <span className="text-[#39FF14]">Marketplace</span> (your market page and store),{" "}
          <span className="text-orange-400">Festival delivery</span>, or both. Price, stock and photos are shared, so a sale in one place takes stock down in the other.
        </p>
        <p className="mt-2 text-sm text-neutral-400">
          Festival delivery has two apps. Tick <span className="text-[#FFC93C]">Food</span> on anything people eat or drink and it sells on{" "}
          <Link href="/festeats" className="text-[#FFC93C] hover:underline">FestEats</Link>. Everything else sells on{" "}
          <Link href="/festdash" className="text-orange-400 hover:underline">FestDash</Link>.
        </p>
        {!festdash && (
          <p className="mt-3 rounded-xl border border-orange-400/30 bg-orange-400/5 p-3 text-sm text-neutral-300">
            Your shop isn&apos;t on festival delivery yet, so the Festival and Food ticks have no effect until it is.{" "}
            <Link href="/festdash/vendor-signup" className="text-orange-400 hover:underline">Join FestDash and FestEats →</Link>
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button type="button" onClick={syncAll} className="rounded-xl bg-[#00D4FF] px-5 py-2.5 text-sm font-semibold text-black transition hover:opacity-90">🔄 Sync all — sell everything in both</button>
          <Link href="/vendor/dashboard" className="text-sm text-neutral-400 hover:text-white">Add / edit items →</Link>
        </div>

        {items.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-sm text-neutral-500">No items yet. Add your first in your inventory.</p>
        ) : (
          <div className="mt-6 overflow-hidden rounded-2xl border border-white/10">
            <div className="flex items-center gap-3 bg-white/[0.04] px-4 py-2 font-dm-mono text-[10px] uppercase tracking-widest text-neutral-500">
              <span className="flex-1">Item</span>
              <span className="w-24 text-center text-[#39FF14]">Marketplace</span>
              <span className="w-20 text-center text-orange-400">Festival</span>
              <span className="w-14 text-center text-[#FFC93C]">Food</span>
            </div>
            {items.map((i) => (
              <div key={i.id} className="flex items-center gap-3 border-t border-white/5 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">{i.name}{i.variant_label ? ` · ${i.variant_label}` : ""}</p>
                  <p className="font-dm-mono text-[11px] text-neutral-500">
                    {Number(i.price ?? 0).toFixed(2)}
                    {!(i.is_public && i.status === "published") && <span className="text-[#FFC93C]"> · Draft — not on sale anywhere until published</span>}
                    {!i.on_marketplace && !i.on_festdash && <span className="text-[#FF5C3A]"> · Not selling anywhere</span>}
                    {i.on_festdash && <span className={i.is_food ? "text-[#FFC93C]" : "text-orange-400"}> · {i.is_food ? "FestEats" : "FestDash"}</span>}
                  </p>
                </div>
                <label className="flex w-24 justify-center"><input type="checkbox" aria-label={`${i.name} on the Marketplace`} className="h-5 w-5 accent-[#39FF14]" checked={i.on_marketplace} onChange={(e) => set(i.id, { on_marketplace: e.target.checked })} /></label>
                <label className="flex w-20 justify-center"><input type="checkbox" aria-label={`${i.name} on festival delivery`} className="h-5 w-5 accent-orange-400" checked={i.on_festdash} onChange={(e) => set(i.id, { on_festdash: e.target.checked })} /></label>
                <label className="flex w-14 justify-center"><input type="checkbox" aria-label={`${i.name} is food`} className="h-5 w-5 accent-[#FFC93C]" checked={i.is_food} onChange={(e) => set(i.id, { is_food: e.target.checked })} /></label>
              </div>
            ))}
          </div>
        )}

        <div className="sticky bottom-0 mt-4 flex items-center gap-3 border-t border-white/10 bg-black/80 py-3 backdrop-blur">
          <button type="button" onClick={save} disabled={busy || changed.length === 0} className="rounded-xl bg-[#39FF14] px-6 py-2.5 text-sm font-semibold text-black transition hover:opacity-90 disabled:opacity-40">
            {busy ? "Saving…" : changed.length ? `Save ${changed.length} change${changed.length === 1 ? "" : "s"}` : "Saved"}
          </button>
          {msg && <p className="text-sm text-neutral-300">{msg}</p>}
        </div>
      </div>
    </main>
  );
}

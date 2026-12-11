"use client";

import { useEffect, useState } from "react";
import { isUndisplayableImage } from "@/utils/webImage";
import { GalleryManager } from "@/app/components/vendor/GalleryManager";
import { ProductThumb } from "@/app/components/ProductThumb";
import { PhotoLibrary } from "@/app/components/vendor/PhotoLibrary";
import { PayoutsCard } from "@/app/components/PayoutsCard";
import { useUnsavedDraft } from "@/utils/useUnsavedDraft";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import { BackBar } from "@/app/components/BackBar";
import { SpecsEditor, EMPTY_SPECS_FORM, specsFormFrom, specsPayload } from "@/app/components/SpecsEditor";
import type { SpecsColumns } from "@/utils/specs";
import { GuidedTour, tourPending, type TourStep } from "@/app/components/GuidedTour";
import { PriceField } from "@/app/components/PriceField";
import { canSell } from "@/utils/ranks";

// First-visit walkthrough for a new shop owner: each step spotlights a part of
// the add-product form (data-tour attributes below). Shown once per device when
// the shop has no items yet; "Show me how" replays it.
const TOUR_STEPS: TourStep[] = [
  { target: "name", title: "Name your item", body: "Type what you're selling the way a customer would search for it, e.g. \"Attaya tea set\" or \"Phone charger, USB-C\"." },
  { target: "price", title: "Set the price", body: "Numbers only, e.g. 12.50. If your shop sells in dalasi you can switch the box to USD and type dollars: the ≈ line shows the dalasi price your customers will pay, at today's rate." },
  { target: "stock", title: "How many you have", body: "Each sale counts down from this number. When it reaches zero the item shows as out of stock." },
  { target: "description", title: "Describe it", body: "A sentence or two: what it is, what's included, anything a buyer should know." },
  { target: "specs", title: "Weight and specifications", body: "Weight sets the shipping price for posted orders. Add specs like Brand, Material or Size and they appear as a table on the item page." },
  { target: "photos", title: "Add photos", body: "Tap + Add photos and pick from your camera roll. The first photo is the cover. Photos save as soon as they're added." },
  { target: "publish", title: "Publish", body: "Leave \"Publish to my market\" ticked and press Add product. Untick it to keep the item hidden while you work on it." },
  { target: "view", title: "See it live", body: "Open your market page to check how the item looks. You can come back here to edit it any time." },
];

type Product = Partial<SpecsColumns> & {
  id: number;
  name: string;
  category: string | null;
  description: string | null;
  price: number;
  inventory_count: number | null;
  image_url: string | null;
  is_public: boolean;
  status: string;
  source?: string;
};

type SquareStatus = {
  connected: boolean;
  environment?: string;
  location_id?: string;
  last_synced_at?: string | null;
  last_sync_status?: string | null;
};

const EMPTY = {
  name: "", category: "", description: "", price: "", inventoryCount: "", isPublic: true, specs: EMPTY_SPECS_FORM,
};

export default function VendorDashboard() {
  const [access, setAccess] = useState<"loading" | "no-vendor" | "no-access" | "ok">("loading");
  const [vendorId, setVendorId] = useState<number | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState({ ...EMPTY });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [photoVersion, setPhotoVersion] = useState(0);
  const [tourOpen, setTourOpen] = useState(false);
  const [currency, setCurrency] = useState("USD");
  const [tourChecked, setTourChecked] = useState(false);

  const formDirty = JSON.stringify(form) !== JSON.stringify(EMPTY);
  const draftRestored = useUnsavedDraft(
    vendorId ? `product-draft:${vendorId}` : null,
    { form, editingId },
    formDirty,
    (d) => { setForm({ ...EMPTY, ...d.form }); setEditingId(d.editingId ?? null); },
  );

  // Square sync
  const [square, setSquare] = useState<SquareStatus | null>(null);
  const [sqToken, setSqToken] = useState("");
  const [sqLocation, setSqLocation] = useState("");
  const [sqEnv, setSqEnv] = useState<"sandbox" | "production">("sandbox");
  const [sqBusy, setSqBusy] = useState(false);
  const [sqMsg, setSqMsg] = useState("");
  const [showSquare, setShowSquare] = useState(false);


  async function loadProducts() {
    const res = await fetch("/api/vendor/products");
    const j = await res.json().catch(() => ({}));
    if (res.ok) setProducts(j.products ?? []);
    setPhotoVersion((v) => v + 1);
    // First visit to an empty shop: open the walkthrough (once per device).
    if (res.ok && !tourChecked) {
      setTourChecked(true);
      if ((j.products ?? []).length === 0 && tourPending("vendor_dashboard")) setTourOpen(true);
    }
  }

  async function loadSquareStatus() {
    const res = await fetch("/api/vendor/square/status");
    const j = await res.json().catch(() => ({}));
    if (res.ok) setSquare(j);
  }

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setAccess("no-vendor"); return; }
      const [{ data: prof }, { data: me }] = await Promise.all([
        supabase.from("user_profiles").select("vendor_id").eq("id", user.id).single(),
        supabase.from("user_profiles").select("is_marketplace, is_festdash_vendor, role, extra_ranks").eq("id", user.id).single(),
      ]);
      if (!prof?.vendor_id) { setAccess("no-vendor"); return; }
      setVendorId(prof.vendor_id);
      const isAdmin = me?.role === "archon" || me?.role === "warden" || user.email === "cjblue27@gmail.com";
      if (!canSell(me) && !isAdmin) { setAccess("no-access"); return; }
      setAccess("ok");
      loadProducts();
      loadSquareStatus();
      // The shop's currency decides how the price box reads (GMD shops get a USD helper).
      fetch("/api/vendor/me").then((r) => (r.ok ? r.json() : null)).then((j) => j?.vendor?.currency && setCurrency(String(j.vendor.currency))).catch(() => {});
    })();
  }, []);

  async function connectSquare(e: React.FormEvent) {
    e.preventDefault();
    if (!sqToken.trim()) { setSqMsg("Paste your Square access token."); return; }
    setSqBusy(true); setSqMsg("");
    const res = await fetch("/api/vendor/square/connect", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: sqToken, locationId: sqLocation, environment: sqEnv }),
    });
    const j = await res.json().catch(() => ({}));
    setSqBusy(false);
    if (!res.ok) { setSqMsg(j.error || "Connect failed."); return; }
    setSqToken(""); setSqLocation("");
    setSqMsg(j.sync ? `Connected — synced ${j.sync.created} new, ${j.sync.updated} updated.` : (j.syncError || "Connected."));
    loadSquareStatus(); loadProducts();
  }

  async function syncSquare() {
    setSqBusy(true); setSqMsg("");
    const res = await fetch("/api/vendor/square/sync", { method: "POST" });
    const j = await res.json().catch(() => ({}));
    setSqBusy(false);
    if (!res.ok) { setSqMsg(j.error || "Sync failed."); return; }
    setSqMsg(`Synced ${j.sync.created} new, ${j.sync.updated} updated, ${j.sync.unpublished} hidden.`);
    loadSquareStatus(); loadProducts();
  }

  async function disconnectSquare() {
    if (!window.confirm("Disconnect Square? Synced products will be hidden (not deleted).")) return;
    setSqBusy(true); setSqMsg("");
    await fetch("/api/vendor/square/disconnect", { method: "POST" });
    setSqBusy(false);
    loadSquareStatus(); loadProducts();
  }

  // Opening the photo picker is when phones throw the page away (2026-10-10,
  // twice: the typed details were lost both times). So whatever has been typed
  // is saved to the SERVER first, in the same tap, before the picker opens —
  // a new item as a hidden draft, an existing one as an edit. keepalive lets
  // that request finish even if the page dies a moment later. After this the
  // text no longer depends on the page, the browser or its storage surviving.
  //
  // The picker must open synchronously inside the tap (Safari refuses it after
  // an await), so the save runs alongside it and the upload waits for it.
  // Called by GalleryManager in the tap that opens the photo picker, for an
  // item that isn't saved yet: the typed details go to the server first.
  function ensureSaved(): Promise<number | null> | null {
    setError("");
    if (!form.name.trim()) {
      setError("Type the item's name first — it's saved before your photos open, so nothing you've typed can be lost.");
      return null;
    }
    return saveTextNow();
  }

  async function saveTextNow(): Promise<number | null> {
    const text = {
      name: form.name, category: form.category, description: form.description,
      price: form.price, inventoryCount: form.inventoryCount,
    };
    try {
      if (editingId) {
        await fetch(`/api/vendor/products/${editingId}`, {
          method: "PATCH", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(text),
        });
        return editingId;
      }
      const res = await fetch("/api/vendor/products", {
        method: "POST", keepalive: true, headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...text, isPublic: false, status: "draft" }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.product?.id) return null;
      setEditingId(j.product.id as number);
      setNotice("Saved as a hidden draft so nothing gets lost. Press “Update product” when it's ready.");
      loadProducts();
      return j.product.id as number;
    } catch {
      return editingId;
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) { setError("Product name is required."); return; }
    setSaving(true); setError("");
    const payload = {
      name: form.name, category: form.category, description: form.description,
      price: form.price, inventoryCount: form.inventoryCount,
      isPublic: form.isPublic, status: form.isPublic ? "published" : "draft",
      ...specsPayload(form.specs),
    };
    const res = editingId
      ? await fetch(`/api/vendor/products/${editingId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) })
      : await fetch("/api/vendor/products", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const j = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) { setError(j.error || "Save failed."); return; }
    setForm({ ...EMPTY }); setEditingId(null); setNotice("");
    loadProducts();
  }

  function edit(p: Product) {
    setEditingId(p.id);
    setForm({
      name: p.name, category: p.category || "", description: p.description || "",
      price: String(p.price ?? ""), inventoryCount: String(p.inventory_count ?? ""),
      isPublic: p.is_public, specs: specsFormFrom(p),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function del(id: number) {
    if (!window.confirm("Delete this product?")) return;
    const res = await fetch(`/api/vendor/products/${id}`, { method: "DELETE" });
    if (res.ok) loadProducts();
  }

  if (access === "loading") {
    return <main className="flex min-h-screen items-center justify-center"><p className="font-dm-mono text-sm text-neutral-500">Loading…</p></main>;
  }
  if (access === "no-vendor") {
    return <Gate title="Become a Vendor first" body="You need an approved NorthEDM vendor account to manage a marketplace." href="/vendors/apply" cta="Apply to be a Vendor" />;
  }
  if (access === "no-access") {
    return <Gate title="Marketplace access needed" body="Uploading inventory is a granted feature. Apply for your own NorthEDM Marketplace and we'll set you up." href="/marketplace/apply" cta="Apply for Marketplace" />;
  }

  return (
    <main className="min-h-screen px-6 py-14 text-neutral-100">
      <div className="mx-auto max-w-3xl">
        <BackBar crumbs={[{ label: "My Shop", href: "/vendor" }]} fallback="/vendor" />
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="font-dm-mono text-xs uppercase tracking-[0.3em] text-[#00D4FF]">Vendor Dashboard</p>
            <h1 className="mt-2 font-bebas text-5xl tracking-wide">Your Inventory</h1>
            <div className="mt-6"><PayoutsCard returnTo="/vendor/dashboard" /></div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            {vendorId && (
              <Link data-tour="view" href={`/marketplace/${vendorId}`} className="rounded-xl border border-white/15 px-4 py-2 text-sm text-neutral-300 transition hover:bg-white/5">
                View my market →
              </Link>
            )}
            <Link href="/vendor/sync" className="rounded-xl bg-[#00D4FF] px-4 py-2 text-sm font-semibold text-black transition hover:opacity-90">
              🔄 Sync inventory
            </Link>
            <button type="button" onClick={() => setTourOpen(true)} className="text-xs text-[#00D4FF] underline-offset-2 hover:underline">Show me how to add an item</button>
          </div>
        </div>
        <GuidedTour id="vendor_dashboard" steps={TOUR_STEPS} open={tourOpen} onClose={() => setTourOpen(false)} />

        {/* Square sync */}
        <div className="mt-8 rounded-2xl border border-[#00D4FF]/20 bg-[#00D4FF]/[0.03] p-5">
          {square?.connected ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-dm-mono text-xs uppercase tracking-widest text-[#00D4FF]">
                  🟦 Square Connected <span className="text-neutral-500">({square.environment})</span>
                </p>
                <p className="mt-1 text-xs text-neutral-500">
                  {square.last_synced_at
                    ? `Last synced ${new Date(square.last_synced_at).toLocaleString()}`
                    : "Not synced yet"}
                  {square.last_sync_status ? ` · ${square.last_sync_status}` : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <button onClick={syncSquare} disabled={sqBusy}
                  className="rounded-xl bg-[#00D4FF] px-4 py-2 text-sm font-semibold text-black transition hover:opacity-90 disabled:opacity-50">
                  {sqBusy ? "Syncing…" : "↻ Sync now"}
                </button>
                <button onClick={disconnectSquare} disabled={sqBusy}
                  className="rounded-xl border border-white/15 px-4 py-2 text-sm text-neutral-400 transition hover:bg-white/5 disabled:opacity-50">
                  Disconnect
                </button>
              </div>
            </div>
          ) : (
            <>
              <button onClick={() => setShowSquare((s) => !s)}
                className="flex w-full items-center justify-between text-left">
                <span className="font-dm-mono text-xs uppercase tracking-widest text-[#00D4FF]">
                  🟦 Sync inventory from Square
                </span>
                <span className="text-neutral-500">{showSquare ? "−" : "+"}</span>
              </button>
              {showSquare && (
                <form onSubmit={connectSquare} className="mt-4 space-y-3">
                  <p className="text-xs text-neutral-500">
                    Paste a Square access token to mirror your Square catalog + stock into your menu.
                    Synced items are managed in Square (read-only here).
                  </p>
                  <input value={sqToken} onChange={(e) => setSqToken(e.target.value)} placeholder="Square access token"
                    className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none" />
                  <div className="flex flex-wrap gap-3">
                    <input value={sqLocation} onChange={(e) => setSqLocation(e.target.value)} placeholder="Location ID (optional if only one)"
                      className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none" />
                    <select value={sqEnv} onChange={(e) => setSqEnv(e.target.value as "sandbox" | "production")}
                      className="rounded-xl border border-white/10 bg-neutral-900 px-4 py-2.5 text-sm text-neutral-100 focus:outline-none">
                      <option value="sandbox">Sandbox</option>
                      <option value="production">Production</option>
                    </select>
                  </div>
                  <button type="submit" disabled={sqBusy}
                    className="rounded-xl bg-[#00D4FF] px-6 py-2.5 text-sm font-semibold text-black transition hover:opacity-90 disabled:opacity-50">
                    {sqBusy ? "Connecting…" : "Connect & sync"}
                  </button>
                </form>
              )}
            </>
          )}
          {sqMsg && <p className="mt-3 text-sm text-neutral-300">{sqMsg}</p>}
        </div>

        {draftRestored && formDirty && (
          <p className="mt-6 rounded-xl border border-[#39FF14]/30 bg-[#39FF14]/[0.06] px-4 py-3 text-sm text-neutral-200">
            We brought back the product you were working on before the page reloaded. Check it over and save.
          </p>
        )}
        {/* Add / edit form */}
        <form onSubmit={save} className="mt-6 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <p className="mb-4 font-dm-mono text-xs uppercase tracking-widest text-neutral-500">
            {editingId ? "Edit product" : "Add a product"}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <input data-tour="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Product name *"
              className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none" />
            <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Category"
              className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none" />
            <div data-tour="price"><PriceField value={form.price} onChange={(price) => setForm({ ...form, price })} currency={currency} /></div>
            <input data-tour="stock" value={form.inventoryCount} onChange={(e) => setForm({ ...form, inventoryCount: e.target.value })} placeholder="Stock (blank = no limit)" inputMode="numeric"
              className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none" />
          </div>
          <textarea data-tour="description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} placeholder="Description"
            className="mt-4 w-full resize-none rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none" />
          <div className="mt-4" data-tour="specs"><SpecsEditor value={form.specs} onChange={(specs) => setForm({ ...form, specs })} /></div>
          <div className="mt-5 rounded-xl border border-white/10 bg-black/20 p-4" data-tour="photos">
            {/* Photos are saved the moment they're added — they don't wait for the button below. */}
            <GalleryManager productId={editingId} ensureProductId={ensureSaved} onChanged={() => loadProducts()} />
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm text-neutral-300" data-tour="publish">
            <input type="checkbox" checked={form.isPublic} onChange={(e) => setForm({ ...form, isPublic: e.target.checked })} />
            Publish to my market
          </label>
          {notice && <p className="mt-3 text-sm text-[#39FF14]">{notice}</p>}
          {error && <p className="mt-3 text-sm text-[#FF5C3A]">{error}</p>}
          <div className="mt-4 flex gap-3">
            <button type="submit" disabled={saving}
              className="rounded-xl bg-[#00D4FF] px-6 py-2.5 text-sm font-semibold text-black transition hover:opacity-90 disabled:opacity-50">
              {saving ? "Saving…" : editingId ? "Update product" : "Add product"}
            </button>
            {editingId && (
              <button type="button" onClick={() => { setEditingId(null); setForm({ ...EMPTY }); setNotice(""); }}
                className="rounded-xl border border-white/10 px-5 py-2.5 text-sm text-neutral-400 transition hover:text-white">
                Cancel edit
              </button>
            )}
          </div>
        </form>

        {/* Product list */}
        <h2 className="mt-10 mb-3 font-dm-mono text-xs uppercase tracking-widest text-neutral-500">
          Products ({products.length})
        </h2>
        {products.length === 0 ? (
          <p className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-sm text-neutral-500">No products yet — add your first above.</p>
        ) : (
          <div className="space-y-3">
            {products.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-white/10 bg-white/[0.02] p-4">
                <div className="w-14 shrink-0 overflow-hidden rounded-lg"><ProductThumb src={p.image_url} /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-white">
                    {p.name}
                    {p.source === "square" && (
                      <span className="ml-2 rounded-md bg-[#00D4FF]/15 px-1.5 py-0.5 align-middle font-dm-mono text-[10px] text-[#00D4FF]">🟦 Square</span>
                    )}
                  </p>
                  <p className="font-dm-mono text-xs text-neutral-500">
                    ${Number(p.price).toFixed(2)} · {p.inventory_count == null ? "no stock limit" : `${p.inventory_count} in stock`} ·{" "}
                    <span className={p.is_public ? "text-[#39FF14]" : "text-neutral-600"}>{p.is_public ? "Published" : "Draft"}</span>
                  </p>
                  {!p.image_url ? (
                    <p className="font-dm-mono text-[11px] text-[#FFC93C]">No photo yet</p>
                  ) : isUndisplayableImage(p.image_url, "") ? (
                    <p className="font-dm-mono text-[11px] text-orange-300">Main photo is iPhone format — most phones can&apos;t show it. Edit &amp; photos to replace it.</p>
                  ) : null}
                </div>
                {p.source === "square" ? (
                  <span className="font-dm-mono text-[10px] uppercase tracking-widest text-neutral-600">Managed in Square</span>
                ) : (
                  <div className="flex flex-wrap items-start justify-end gap-2">
                    <button onClick={() => edit(p)} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-300 transition hover:bg-white/5">Edit &amp; photos</button>
                    <button onClick={() => del(p.id)} className="rounded-lg border border-[#FF5C3A]/30 px-3 py-1.5 text-xs text-[#FF5C3A] transition hover:bg-[#FF5C3A]/10">Delete</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <PhotoLibrary products={products} onChanged={loadProducts} version={photoVersion} />
      </div>
    </main>
  );
}

function Gate({ title, body, href, cta }: { title: string; body: string; href: string; cta: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-6 text-neutral-100">
      <div className="max-w-sm rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
        <div className="text-4xl">🏪</div>
        <h1 className="mt-3 font-bebas text-3xl tracking-wide">{title}</h1>
        <p className="mt-2 text-sm text-neutral-400">{body}</p>
        <Link href={href} className="mt-6 inline-block rounded-xl bg-[#00D4FF] px-6 py-2.5 text-sm font-semibold text-black transition hover:opacity-90">{cta}</Link>
      </div>
    </main>
  );
}

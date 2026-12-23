-- Where each item sells (owner, 2026-12-10). A shop has ONE inventory
-- (`products`); the marketplace/store pages and the FestDash menu both read
-- it. These two switches let a seller keep an item on one and off the other.
-- Both default true, so every existing item keeps selling in both places.
alter table public.products
  add column if not exists on_marketplace boolean not null default true,
  add column if not exists on_festdash boolean not null default true;

-- A FestDash-only seller could not add or edit items: these policies asked for
-- `is_marketplace`, while the app (canManageInventory, 2026-11-03) also admits
-- `is_festdash_vendor`. Verified 2026-12-10: the insert was refused by RLS.
-- Both flags are service-role only (protect_role_flags), so nobody can give
-- themselves either.
drop policy if exists "products owner insert" on public.products;
drop policy if exists "products owner update" on public.products;
drop policy if exists "products owner delete" on public.products;

create policy "products owner insert" on public.products for insert to authenticated
with check (
  ((auth.jwt() ->> 'email') = 'cjblue27@gmail.com')
  or exists (select 1 from public.user_profiles up where up.id = auth.uid() and up.role in ('archon', 'warden'))
  or (vendor_id = (select up.vendor_id from public.user_profiles up where up.id = auth.uid())
      and exists (select 1 from public.user_profiles up where up.id = auth.uid() and (up.is_marketplace = true or up.is_festdash_vendor = true)))
);

create policy "products owner update" on public.products for update to authenticated
using (
  ((auth.jwt() ->> 'email') = 'cjblue27@gmail.com')
  or exists (select 1 from public.user_profiles up where up.id = auth.uid() and up.role in ('archon', 'warden'))
  or (vendor_id = (select up.vendor_id from public.user_profiles up where up.id = auth.uid())
      and exists (select 1 from public.user_profiles up where up.id = auth.uid() and (up.is_marketplace = true or up.is_festdash_vendor = true)))
)
with check (
  ((auth.jwt() ->> 'email') = 'cjblue27@gmail.com')
  or exists (select 1 from public.user_profiles up where up.id = auth.uid() and up.role in ('archon', 'warden'))
  or (vendor_id = (select up.vendor_id from public.user_profiles up where up.id = auth.uid())
      and exists (select 1 from public.user_profiles up where up.id = auth.uid() and (up.is_marketplace = true or up.is_festdash_vendor = true)))
);

create policy "products owner delete" on public.products for delete to authenticated
using (
  ((auth.jwt() ->> 'email') = 'cjblue27@gmail.com')
  or exists (select 1 from public.user_profiles up where up.id = auth.uid() and up.role in ('archon', 'warden'))
  or (vendor_id = (select up.vendor_id from public.user_profiles up where up.id = auth.uid())
      and exists (select 1 from public.user_profiles up where up.id = auth.uid() and (up.is_marketplace = true or up.is_festdash_vendor = true)))
);

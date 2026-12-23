-- FestEats / FestDash split (owner, 2026-12-20). One engine, two lines:
-- FestEats sells food, FestDash sells goods. An item is one or the other.
alter table public.products
  add column if not exists is_food boolean not null default false;
comment on column public.products.is_food is
  'true = food or drink: sells on FestEats. false = goods: sells on FestDash. Only matters while on_festdash (festival delivery) is on.';

-- Which line an order was placed on. Every order before the split is FestDash.
alter table public.festdash_orders
  add column if not exists line text not null default 'festdash';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'festdash_orders_line_check') then
    alter table public.festdash_orders
      add constraint festdash_orders_line_check check (line in ('festdash', 'festeats'));
  end if;
end $$;

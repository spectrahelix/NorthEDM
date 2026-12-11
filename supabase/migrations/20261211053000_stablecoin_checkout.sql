-- Dollar stablecoins for Gambian shops (owner, 2026-12-11). Customers pay from
-- their own crypto wallet on Stripe's page; Stripe settles US dollars to
-- NorthEDM, so NorthEDM never receives or forwards coins itself.
--   crypto_enabled  the owner's switch (off until Stripe approves the account)
--   crypto_fee_bps  the processing fee added to the customer's total
-- A stablecoin order is charged in USD; what was charged is kept on the order.
alter table public.coordinator_program_settings
  add column if not exists crypto_enabled boolean not null default false,
  add column if not exists crypto_fee_bps integer not null default 200;
alter table public.festdash_orders
  add column if not exists charged_currency text,
  add column if not exists charged_cents integer;

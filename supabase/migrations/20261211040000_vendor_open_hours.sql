-- Shop hours for FestDash (owner, 2026-12-10). `accepting_orders` is the
-- shop's open/closed switch; `open_hours` null = open any time, else
-- { tz, days: [Sun..Sat of {open:"HH:MM", close:"HH:MM"} | null] }.
-- utils/shopHours.ts is the one rule. Public columns, so they need the grant.
alter table public.vendors
  add column if not exists accepting_orders boolean not null default true,
  add column if not exists open_hours jsonb;
grant select (accepting_orders, open_hours) on public.vendors to anon, authenticated;

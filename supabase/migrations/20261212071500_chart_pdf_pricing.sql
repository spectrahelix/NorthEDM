-- Birth chart PDF pricing (owner, 2026-12-12): the calculator and the chart on
-- screen are always free. A member's first PDF is free, each later PDF costs
-- chart_pdf_price_cents, and promoters, wardens and archons never pay.
-- Switched off by default; the owner turns it on in /admin/festdash/coordinators.
alter table public.coordinator_program_settings
  add column if not exists chart_pdf_enabled boolean not null default false,
  add column if not exists chart_pdf_price_cents integer not null default 99;

-- One row per PDF a member is entitled to: their single free one, and one per
-- paid checkout (used_at is set when that PDF is made). Nothing about the
-- chart itself is stored.
create table if not exists public.chart_pdf_uses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source in ('free', 'paid')),
  stripe_session_id text unique,
  price_cents integer,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create unique index if not exists chart_pdf_one_free on public.chart_pdf_uses (user_id) where source = 'free';
create index if not exists chart_pdf_uses_user on public.chart_pdf_uses (user_id);

-- Service role only: the API route is the access rule.
alter table public.chart_pdf_uses enable row level security;
revoke all on public.chart_pdf_uses from anon, authenticated;

-- Rescue button (owner, 2026-12-08): a festival-goer sends a help request with
-- their location; people holding the First Responder tag see it on a dispatch
-- console and respond. Both tables are service-role only: every read and write
-- goes through /api/rescue/*, which decides who may see what.

-- The First Responder tag (admin-granted, like every other tag).
alter table public.user_profiles
  add column if not exists is_first_responder boolean not null default false;
-- Column-level grants: a new column is invisible to ordinary sessions without this.
grant select (is_first_responder) on public.user_profiles to anon, authenticated;

-- Keep every existing guard and add the new flag (service role only).
create or replace function public.protect_role_flags()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    new.is_artisan           := old.is_artisan;
    new.is_vendor            := old.is_vendor;
    new.is_festdash_vendor   := old.is_festdash_vendor;
    new.is_promoter          := old.is_promoter;
    new.is_founder           := old.is_founder;
    new.is_marketplace       := old.is_marketplace;
    new.is_driver            := old.is_driver;
    new.is_forager           := old.is_forager;
    new.is_verified          := old.is_verified;
    new.is_first_responder   := old.is_first_responder;
    new.is_site_moderator    := old.is_site_moderator;
    new.extra_ranks          := old.extra_ranks;
    new.pending_email        := old.pending_email;
    new.email_change_token   := old.email_change_token;
    new.email_change_expires := old.email_change_expires;
  end if;
  return new;
end $$;

create table if not exists public.rescue_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('medical', 'safety', 'lost', 'other')),
  note text,
  callback_phone text,
  -- Location is optional: a request must still go through when GPS is blocked
  -- or has no fix, as long as the person says where they are.
  lat double precision,
  lng double precision,
  accuracy_m real,
  location_updated_at timestamptz,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved', 'cancelled')),
  responder_id uuid references auth.users(id) on delete set null,
  acknowledged_at timestamptz,
  resolved_at timestamptz,
  resolved_note text,
  created_at timestamptz not null default now(),
  constraint rescue_has_a_place check (lat is not null or coalesce(btrim(note), '') <> '')
);
-- One live request per person: a second tap returns the first.
create unique index if not exists rescue_one_live_per_user
  on public.rescue_requests (user_id) where status in ('open', 'acknowledged');
create index if not exists rescue_requests_status_created on public.rescue_requests (status, created_at desc);

-- Who is on duty right now: a responder's dispatch console renews this while
-- it is open. The rescue page offers the button only when someone is on duty.
create table if not exists public.rescue_responders (
  user_id uuid primary key references auth.users(id) on delete cascade,
  on_duty_until timestamptz,
  lat double precision,
  lng double precision,
  location_updated_at timestamptz
);

alter table public.rescue_requests enable row level security;
alter table public.rescue_responders enable row level security;
revoke all on public.rescue_requests from anon, authenticated;
revoke all on public.rescue_responders from anon, authenticated;

-- Festival check-in, first-responder applications and per-festival Rescue
-- routing (owner, 2026-12-08). A "festival" is a local_events row, so any
-- event the pipeline or the owner adds can be checked into. Every table here
-- is service-role only: the /api/checkin and /api/rescue/* routes are the
-- access rule.

-- Who is at which event. `role` leaves room for vendors, artists and staff
-- checking in differently later; today everyone is an attendee.
create table if not exists public.event_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.local_events(id) on delete cascade,
  role text not null default 'attendee' check (role in ('attendee', 'vendor', 'artist', 'staff', 'responder')),
  checked_in_at timestamptz not null default now(),
  checked_out_at timestamptz
);
-- One live check-in per person: checking in somewhere else ends the last one.
create unique index if not exists event_checkins_one_live on public.event_checkins (user_id) where checked_out_at is null;
create index if not exists event_checkins_event_live on public.event_checkins (event_id) where checked_out_at is null;

-- Applications for the First Responder tag. event_id is the festival they
-- work; event_text is for a festival that isn't listed yet.
create table if not exists public.first_responder_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid references public.local_events(id) on delete set null,
  event_text text,
  role text not null check (role in ('medical', 'security', 'harm_reduction', 'other')),
  organization text,
  phone text,
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists first_responder_applications_status on public.first_responder_applications (status, created_at desc);
-- One pending application per person per festival.
create unique index if not exists first_responder_applications_one_pending
  on public.first_responder_applications (user_id, coalesce(event_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where status = 'pending';

-- Which festivals a responder is registered to. A responder with no rows here
-- is "general": they see every request (the owner's own team).
create table if not exists public.rescue_responder_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.local_events(id) on delete cascade,
  role text,
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

-- The festival a request belongs to: the sender's check-in at the time.
alter table public.rescue_requests
  add column if not exists event_id uuid references public.local_events(id) on delete set null;
create index if not exists rescue_requests_event on public.rescue_requests (event_id) where status in ('open', 'acknowledged');

-- The Rescue Coordinator tag: people the owner trusts to approve responders.
alter table public.user_profiles
  add column if not exists is_rescue_coordinator boolean not null default false;
grant select (is_rescue_coordinator) on public.user_profiles to anon, authenticated;

create or replace function public.protect_role_flags()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    new.is_artisan            := old.is_artisan;
    new.is_vendor             := old.is_vendor;
    new.is_festdash_vendor    := old.is_festdash_vendor;
    new.is_promoter           := old.is_promoter;
    new.is_founder            := old.is_founder;
    new.is_marketplace        := old.is_marketplace;
    new.is_driver             := old.is_driver;
    new.is_forager            := old.is_forager;
    new.is_verified           := old.is_verified;
    new.is_first_responder    := old.is_first_responder;
    new.is_rescue_coordinator := old.is_rescue_coordinator;
    new.is_site_moderator     := old.is_site_moderator;
    new.extra_ranks           := old.extra_ranks;
    new.pending_email         := old.pending_email;
    new.email_change_token    := old.email_change_token;
    new.email_change_expires  := old.email_change_expires;
  end if;
  return new;
end $$;

alter table public.event_checkins enable row level security;
alter table public.first_responder_applications enable row level security;
alter table public.rescue_responder_events enable row level security;
revoke all on public.event_checkins from anon, authenticated;
revoke all on public.first_responder_applications from anon, authenticated;
revoke all on public.rescue_responder_events from anon, authenticated;

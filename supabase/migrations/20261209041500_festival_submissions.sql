-- "Add your festival" (owner, 2026-12-08). An organiser submits their festival;
-- the owner and site admins approve it, which publishes it as a local_events
-- row and records the organiser as that festival's contact. Both tables are
-- service-role only: /api/fest/* is the access rule.

create table if not exists public.festival_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  venue text,
  city text,
  region text,
  start_date date not null,
  end_date date,
  website text,
  description text,
  organization text,
  organizer_title text,
  contact_phone text,
  expected_attendance integer,
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  -- The published festival, once approved.
  event_id uuid references public.local_events(id) on delete set null,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint festival_submission_dates check (end_date is null or end_date >= start_date)
);
create index if not exists festival_submissions_status on public.festival_submissions (status, created_at desc);
-- The same person can't queue the same festival twice.
create unique index if not exists festival_submissions_one_pending
  on public.festival_submissions (user_id, lower(name), start_date) where status = 'pending';

-- Who runs a festival on NorthEDM: its point of contact. Room for more than
-- one person per festival, and for what an organiser may do later.
create table if not exists public.event_organizers (
  event_id uuid not null references public.local_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text,
  organization text,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

alter table public.festival_submissions enable row level security;
alter table public.event_organizers enable row level security;
revoke all on public.festival_submissions from anon, authenticated;
revoke all on public.event_organizers from anon, authenticated;

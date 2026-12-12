-- Android app testers (owner, 2026-12-12). The Google Group new testers join
-- themselves (Play's tester list is that group), and a switch for whether the
-- Play tester link works yet. Both blank/off = nothing is shown on the site.
alter table public.coordinator_program_settings
  add column if not exists app_tester_group text,
  add column if not exists app_testing_live boolean not null default false;

-- When the member agreed to the Terms of Service at signup (2026-12-10).
-- Private: no grant to anon/authenticated, written by the signup route
-- (service role) only.
alter table public.user_profiles add column if not exists terms_accepted_at timestamptz;

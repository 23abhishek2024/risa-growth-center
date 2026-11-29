-- Run once in Supabase → SQL Editor → New query → Run
create table if not exists public.app_state (
  id text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_state enable row level security;
-- Demo app: anyone with the link can read and save the shared campaign state.
drop policy if exists "public read" on public.app_state;
drop policy if exists "public write" on public.app_state;
drop policy if exists "public update" on public.app_state;
create policy "public read" on public.app_state for select using (true);
create policy "public write" on public.app_state for insert with check (true);
create policy "public update" on public.app_state for update using (true) with check (true);

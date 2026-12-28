-- Sudoku Master cloud progress. Run once in Supabase SQL Editor.
-- Each authenticated user can access only their own row.
create table if not exists public.player_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  progress jsonb not null default '{}'::jsonb check (octet_length(progress::text) <= 262144),
  updated_at timestamptz not null default now()
);

alter table public.player_progress enable row level security;

revoke all on table public.player_progress from anon;
grant select, insert, update, delete on table public.player_progress to authenticated;

drop policy if exists "Players can read their own progress" on public.player_progress;
create policy "Players can read their own progress"
  on public.player_progress for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Players can create their own progress" on public.player_progress;
create policy "Players can create their own progress"
  on public.player_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Players can update their own progress" on public.player_progress;
create policy "Players can update their own progress"
  on public.player_progress for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Players can delete their own progress" on public.player_progress;
create policy "Players can delete their own progress"
  on public.player_progress for delete to authenticated
  using ((select auth.uid()) = user_id);

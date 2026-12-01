-- Programs & Program Exercises tables for Zenth
create table if not exists public.programs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  name text not null,
  description text,
  days_per_week integer not null default 3,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.program_exercises (
  id uuid primary key default gen_random_uuid(),
  program_id uuid references public.programs(id) on delete cascade not null,
  exercise_id uuid references public.exercises(id) on delete cascade not null,
  day_label text not null default 'Day 1',
  order_index integer not null default 0,
  target_sets integer not null default 3,
  target_reps text not null default '8-12',
  created_at timestamptz not null default now()
);

alter table public.programs enable row level security;
alter table public.program_exercises enable row level security;

create policy "Users can view own programs"
  on public.programs for select
  using (auth.uid() = user_id);

create policy "Users can insert own programs"
  on public.programs for insert
  with check (auth.uid() = user_id);

create policy "Users can update own programs"
  on public.programs for update
  using (auth.uid() = user_id);

create policy "Users can delete own programs"
  on public.programs for delete
  using (auth.uid() = user_id);

create policy "Users can view own program exercises"
  on public.program_exercises for select
  using (
    exists (
      select 1 from public.programs p
      where p.id = program_id and p.user_id = auth.uid()
    )
  );

create policy "Users can insert own program exercises"
  on public.program_exercises for insert
  with check (
    exists (
      select 1 from public.programs p
      where p.id = program_id and p.user_id = auth.uid()
    )
  );

create policy "Users can update own program exercises"
  on public.program_exercises for update
  using (
    exists (
      select 1 from public.programs p
      where p.id = program_id and p.user_id = auth.uid()
    )
  );

create policy "Users can delete own program exercises"
  on public.program_exercises for delete
  using (
    exists (
      select 1 from public.programs p
      where p.id = program_id and p.user_id = auth.uid()
    )
  );

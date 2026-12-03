create table public.settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  discoverable boolean not null default true,
  min_age int not null default 18 check (min_age >= 18),
  max_age int not null default 99 check (max_age <= 99 and max_age >= min_age),
  max_distance_km int null check (max_distance_km is null or max_distance_km >= 0),
  intention text null check (
    intention is null
    or intention in ('long_term', 'short_term', 'friends', 'figuring_out')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.settings enable row level security;

create policy "settings_select_own" on public.settings
  for select to authenticated using (auth.uid() = user_id);

create policy "settings_insert_own" on public.settings
  for insert to authenticated with check (auth.uid() = user_id);

create policy "settings_update_own" on public.settings
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table public.likes (
  liker_id uuid not null references public.profiles (id) on delete cascade,
  target_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('like', 'pass')),
  created_at timestamptz not null default now(),
  primary key (liker_id, target_id),
  check (liker_id <> target_id)
);

create index likes_target_id_idx on public.likes (target_id);

alter table public.likes enable row level security;

create policy "likes_select_own" on public.likes
  for select to authenticated using (auth.uid() = liker_id);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (user_a < user_b),
  unique (user_a, user_b)
);

create index matches_user_b_idx on public.matches (user_b);

alter table public.matches enable row level security;

create policy "matches_select_member" on public.matches
  for select to authenticated
  using (auth.uid() = user_a or auth.uid() = user_b);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null unique references public.matches (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.conversations enable row level security;

create policy "conversations_select_member" on public.conversations
  for select to authenticated
  using (
    exists (
      select 1
        from public.matches m
       where m.id = match_id
         and (m.user_a = auth.uid() or m.user_b = auth.uid())
    )
  );

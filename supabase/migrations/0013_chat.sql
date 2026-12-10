alter table public.conversations
  add column last_message_at timestamptz not null default now();

insert into public.conversations (match_id)
select m.id from public.matches m
on conflict (match_id) do nothing;

create table public.messages (
  id uuid primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null
    check (char_length(btrim(body, E' \t\n\r')) between 1 and 2000),
  moderation_state text not null default 'visible'
    check (moderation_state in ('visible', 'hidden', 'removed')),
  created_at timestamptz not null default now()
);

create index messages_conversation_created_idx
  on public.messages (conversation_id, created_at desc, id desc);

alter table public.messages enable row level security;

create policy "messages_select_member" on public.messages
  for select to authenticated
  using (
    messages.moderation_state = 'visible'
    and exists (
      select 1
        from public.conversations c
        join public.matches m on m.id = c.match_id
       where c.id = messages.conversation_id
         and (m.user_a = auth.uid() or m.user_b = auth.uid())
    )
  );

revoke all on public.messages from anon, authenticated;
grant select on public.messages to authenticated;

create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

alter table public.conversation_reads enable row level security;

create policy "conversation_reads_select_own" on public.conversation_reads
  for select to authenticated using (auth.uid() = user_id);

revoke all on public.conversation_reads from anon, authenticated;
grant select on public.conversation_reads to authenticated;

alter publication supabase_realtime add table public.messages;

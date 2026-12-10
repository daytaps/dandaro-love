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

create or replace function public.send_message(
  p_conversation_id uuid,
  p_body text,
  p_id uuid
)
returns table (
  id uuid,
  conversation_id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_body text;
  v_recent int;
  v_existing public.messages%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_conversation_id is null or p_id is null then
    raise exception 'Message not sent.' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 2));

  select * into v_existing from public.messages where messages.id = p_id;
  if found then
    if v_existing.sender_id = v_uid
       and v_existing.conversation_id = p_conversation_id then
      return query
      select v_existing.id, v_existing.conversation_id, v_existing.sender_id,
             v_existing.body, v_existing.created_at;
      return;
    end if;
    raise exception 'Message not sent.' using errcode = 'P0001';
  end if;

  v_body := btrim(p_body, E' \t\n\r');
  if v_body is null or v_body = '' then
    raise exception 'Enter a message.' using errcode = 'P0001';
  end if;

  if char_length(v_body) > 2000 then
    raise exception 'Messages can be up to 2000 characters.' using errcode = 'P0001';
  end if;

  if not exists (
    select 1
      from public.conversations c
      join public.matches m on m.id = c.match_id
     where c.id = p_conversation_id
       and (m.user_a = v_uid or m.user_b = v_uid)
  ) then
    raise exception 'You are not part of this conversation.' using errcode = 'P0001';
  end if;

  select count(*)::int
    into v_recent
    from public.messages
   where messages.sender_id = v_uid
     and messages.created_at > now() - interval '60 seconds';

  if v_recent >= 30 then
    raise exception 'You are sending messages too quickly. Try again in a moment.'
      using errcode = 'P0001';
  end if;

  insert into public.messages (id, conversation_id, sender_id, body)
  values (p_id, p_conversation_id, v_uid, v_body)
  returning messages.id, messages.conversation_id, messages.sender_id,
            messages.body, messages.created_at
  into id, conversation_id, sender_id, body, created_at;

  update public.conversations
     set last_message_at = now()
   where conversations.id = p_conversation_id;

  insert into public.conversation_reads (conversation_id, user_id, last_read_at)
  values (p_conversation_id, v_uid, now())
  on conflict on constraint conversation_reads_pkey
  do update set last_read_at = now();

  return next;
end;
$$;

revoke all on function public.send_message(uuid, text, uuid) from public, anon;
grant execute on function public.send_message(uuid, text, uuid) to authenticated;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if not exists (
    select 1
      from public.conversations c
      join public.matches m on m.id = c.match_id
     where c.id = p_conversation_id
       and (m.user_a = v_uid or m.user_b = v_uid)
  ) then
    raise exception 'You are not part of this conversation.' using errcode = 'P0001';
  end if;

  insert into public.conversation_reads (conversation_id, user_id, last_read_at)
  values (p_conversation_id, v_uid, now())
  on conflict (conversation_id, user_id) do update set last_read_at = now();
end;
$$;

create or replace function public.get_conversation_for_match(p_match_id uuid)
returns table (
  conversation_id uuid,
  other_profile_id uuid,
  display_name text,
  photo_path text
)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  return query
  select c.id,
         other.id,
         p.display_name,
         photo.storage_path
    from public.matches m
    join public.conversations c on c.match_id = m.id
    cross join lateral (
      select case when m.user_a = v_uid then m.user_b else m.user_a end as id
    ) other
    join public.profiles p on p.id = other.id
    left join lateral (
      select ph.storage_path
        from public.photos ph
       where ph.profile_id = other.id
       order by ph.is_main desc, ph.position, ph.created_at
       limit 1
    ) photo on true
   where m.id = p_match_id
     and (m.user_a = v_uid or m.user_b = v_uid);
end;
$$;

drop function public.get_my_matches();

create function public.get_my_matches()
returns table (
  match_id uuid,
  conversation_id uuid,
  profile_id uuid,
  display_name text,
  photo_path text,
  created_at timestamptz,
  last_message_body text,
  last_message_at timestamptz,
  unread_count int
)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  return query
  select m.id,
         c.id,
         other.id,
         p.display_name,
         photo.storage_path,
         m.created_at,
         last_msg.body,
         c.last_message_at,
         coalesce(unread.count, 0)
    from public.matches m
    left join public.conversations c on c.match_id = m.id
    cross join lateral (
      select case when m.user_a = v_uid then m.user_b else m.user_a end as id
    ) other
    join public.profiles p on p.id = other.id
    left join lateral (
      select ph.storage_path
        from public.photos ph
       where ph.profile_id = other.id
       order by ph.is_main desc, ph.position, ph.created_at
       limit 1
    ) photo on true
    left join lateral (
      select msg.body
        from public.messages msg
       where msg.conversation_id = c.id
         and msg.moderation_state = 'visible'
       order by msg.created_at desc, msg.id desc
       limit 1
    ) last_msg on true
    left join lateral (
      select count(*)::int as count
        from public.messages msg
       where msg.conversation_id = c.id
         and msg.sender_id <> v_uid
         and msg.moderation_state = 'visible'
         and msg.created_at > coalesce(
           (select r.last_read_at
              from public.conversation_reads r
             where r.conversation_id = c.id
               and r.user_id = v_uid),
           '-infinity'::timestamptz
         )
    ) unread on true
   where m.user_a = v_uid
      or m.user_b = v_uid
   order by c.last_message_at desc, m.id;
end;
$$;

revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

revoke all on function public.get_conversation_for_match(uuid) from public, anon;
grant execute on function public.get_conversation_for_match(uuid) to authenticated;

revoke all on function public.get_my_matches() from public, anon;
grant execute on function public.get_my_matches() to authenticated;

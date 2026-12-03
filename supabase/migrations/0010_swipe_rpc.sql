create or replace function public.record_swipe(
  p_target uuid,
  p_type text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_match_id uuid;
  v_today_likes int;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_type is null or p_type not in ('like', 'pass') then
    raise exception 'Invalid swipe type.' using errcode = 'P0001';
  end if;

  if p_target is null then
    raise exception 'Invalid target.' using errcode = 'P0001';
  end if;

  if p_target = v_uid then
    raise exception 'Cannot swipe on yourself.' using errcode = 'P0001';
  end if;

  -- Serialize per pair first, then per viewer, to keep lock order deadlock-free.
  perform pg_advisory_xact_lock(
    hashtextextended(
      least(v_uid, p_target)::text || greatest(v_uid, p_target)::text,
      0
    )
  );

  if exists (
    select 1
      from public.likes
     where liker_id = v_uid
       and target_id = p_target
  ) then
    raise exception 'Already decided on this profile.' using errcode = 'P0001';
  end if;

  if not public.is_eligible_candidate(v_uid, p_target) then
    return jsonb_build_object('matched', false, 'match_id', null, 'stale', true);
  end if;

  if p_type = 'like' then
    -- Serialize the cap check and insert for this viewer.
    perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 1));

    select count(*)::int
      into v_today_likes
      from public.likes
     where liker_id = v_uid
       and type = 'like'
       and (created_at at time zone 'utc')
           >= date_trunc('day', now() at time zone 'utc');

    if v_today_likes >= 200 then
      raise exception 'Daily like limit reached.' using errcode = 'P0001';
    end if;
  end if;

  insert into public.likes (liker_id, target_id, type)
  values (v_uid, p_target, p_type);

  if p_type = 'like' and exists (
    select 1
      from public.likes
     where liker_id = p_target
       and target_id = v_uid
       and type = 'like'
  ) then
    insert into public.matches (user_a, user_b)
    values (least(v_uid, p_target), greatest(v_uid, p_target))
    on conflict (user_a, user_b) do nothing
    returning id into v_match_id;

    if v_match_id is null then
      select id
        into v_match_id
        from public.matches
       where user_a = least(v_uid, p_target)
         and user_b = greatest(v_uid, p_target);
    end if;

    insert into public.conversations (match_id)
    values (v_match_id)
    on conflict (match_id) do nothing;

    return jsonb_build_object(
      'matched', true,
      'match_id', v_match_id,
      'stale', false
    );
  end if;

  return jsonb_build_object('matched', false, 'match_id', null, 'stale', false);
end;
$$;

revoke execute on function public.is_eligible_candidate(uuid, uuid) from authenticated;
revoke all on function public.record_swipe(uuid, text) from public, anon;
grant execute on function public.record_swipe(uuid, text) to authenticated;

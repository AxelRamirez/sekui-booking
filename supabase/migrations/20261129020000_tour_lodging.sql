-- Tour packages include lodging, so a tour booking now takes cabins for its
-- nights exactly like a stay does. Cabins are chosen by the app and passed in
-- as `cabin_ids`; these functions guard them against double booking.

/* True when everything a booking needs (its cabins, its spots on the departure) is free of other bookings. */
create function public.booking_inventory_free(b public.bookings) returns boolean
language plpgsql stable as $$
declare
  v_cabins uuid[];
  v_left integer;
begin
  select array_agg(cabin_id) into v_cabins from public.booking_cabins where booking_id = b.id;
  if v_cabins is not null and coalesce(array_length(public.cabins_unavailable(v_cabins, b.start_date, b.end_date, b.id), 1), 0) > 0 then
    return false;
  end if;
  if b.kind = 'tour' then
    select d.capacity - d.blocked_spots - public.departure_spots_taken(d.id, b.id) into v_left
      from public.departures d where d.id = b.departure_id and d.status = 'scheduled';
    if v_left is null or v_left < b.guests then
      return false;
    end if;
  end if;
  return true;
end;
$$;

create or replace function public.create_booking(p jsonb) returns jsonb
language plpgsql as $$
declare
  v_kind text := p->>'kind';
  v_guests integer := (p->>'guests')::integer;
  v_start date := (p->>'start_date')::date;
  v_end date := (p->>'end_date')::date;
  v_force boolean := coalesce((p->>'force')::boolean, false);
  v_departure public.departures;
  v_tour uuid;
  v_left integer;
  v_cabins uuid[];
  v_busy uuid[];
  v_code text;
  v_id uuid;
begin
  perform pg_advisory_xact_lock(727001);
  perform public.expire_stale_holds();

  select array_agg(value::uuid) into v_cabins from jsonb_array_elements_text(coalesce(p->'cabin_ids', '[]'::jsonb));

  if v_kind = 'tour' then
    select * into v_departure from public.departures where id = (p->>'departure_id')::uuid for update;
    if not found or v_departure.status <> 'scheduled' then
      return jsonb_build_object('ok', false, 'reason', 'unavailable');
    end if;
    v_left := v_departure.capacity - v_departure.blocked_spots - public.departure_spots_taken(v_departure.id);
    if v_left < v_guests and not v_force then
      return jsonb_build_object(
        'ok', false,
        'reason', case when v_left <= 0 then 'unavailable' else 'not_enough_spots' end,
        'spots_left', greatest(v_left, 0));
    end if;
    v_tour := v_departure.tour_id;
    v_start := v_departure.start_date;
    v_end := v_departure.end_date;
  elsif v_cabins is null or v_start is null or v_end is null or v_end <= v_start then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;

  -- Stays always have cabins; tours have them when the package includes lodging.
  if v_cabins is not null then
    v_busy := public.cabins_unavailable(v_cabins, v_start, v_end);
    if coalesce(array_length(v_busy, 1), 0) > 0 and not v_force then
      return jsonb_build_object('ok', false, 'reason', case when v_kind = 'tour' then 'no_lodging' else 'unavailable' end, 'cabin_ids', to_jsonb(v_busy));
    end if;
  end if;

  loop
    select 'SEK-' || string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::integer, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from public.bookings where code = v_code);
  end loop;

  insert into public.bookings (
    code, access_token, kind, status, locale, source, tour_id, departure_id, start_date, end_date, guests,
    first_name, last_name, email, phone, country, travelers, notes, internal_notes,
    payment_plan, payment_method, quote, total, hold_expires_at, confirmed_at
  ) values (
    v_code, p->>'access_token', v_kind, p->>'status', coalesce(p->>'locale', 'es'), coalesce(p->>'source', 'web'),
    v_tour, v_departure.id, v_start, v_end, v_guests,
    p->>'first_name', coalesce(p->>'last_name', ''), lower(coalesce(p->>'email', '')), coalesce(p->>'phone', ''), coalesce(p->>'country', ''),
    coalesce(p->'travelers', '[]'::jsonb), coalesce(p->>'notes', ''), coalesce(p->>'internal_notes', ''),
    coalesce(p->>'payment_plan', 'deposit'), coalesce(p->>'payment_method', 'transfer'),
    p->'quote', (p->>'total')::integer, (p->>'hold_expires_at')::timestamptz,
    case when p->>'status' = 'confirmed' then now() end
  ) returning id into v_id;

  if v_cabins is not null then
    insert into public.booking_cabins (booking_id, cabin_id) select v_id, unnest(v_cabins);
  end if;

  insert into public.booking_events (booking_id, type, actor) values (v_id, 'created', coalesce(p->>'actor', 'guest'));
  if p->>'status' = 'confirmed' then
    insert into public.booking_events (booking_id, type, actor) values (v_id, 'confirmed', coalesce(p->>'actor', 'guest'));
  end if;

  if jsonb_typeof(p->'payment') = 'object' then
    insert into public.payments (booking_id, purpose, amount, provider)
    values (v_id, coalesce(p->'payment'->>'purpose', 'initial'), (p->'payment'->>'amount')::integer, coalesce(p->'payment'->>'provider', 'simulated'));
  end if;

  return jsonb_build_object('ok', true, 'id', v_id, 'code', v_code);
end;
$$;

/*
 * Moves a booking to another departure (tours) or other dates (stays) and/or
 * other cabins, re-checking inventory without counting the booking itself.
 */
create or replace function public.change_booking(p_booking uuid, p jsonb) returns jsonb
language plpgsql as $$
declare
  v_booking public.bookings;
  v_departure public.departures;
  v_start date;
  v_end date;
  v_guests integer;
  v_left integer;
  v_cabins uuid[];
  v_busy uuid[];
  v_force boolean := coalesce((p->>'force')::boolean, false);
begin
  perform pg_advisory_xact_lock(727001);
  perform public.expire_stale_holds();

  select * into v_booking from public.bookings where id = p_booking for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  v_guests := coalesce((p->>'guests')::integer, v_booking.guests);

  if v_booking.kind = 'tour' then
    select * into v_departure from public.departures where id = coalesce((p->>'departure_id')::uuid, v_booking.departure_id) for update;
    if not found or v_departure.status <> 'scheduled' or v_departure.tour_id <> v_booking.tour_id then
      return jsonb_build_object('ok', false, 'reason', 'unavailable');
    end if;
    v_left := v_departure.capacity - v_departure.blocked_spots - public.departure_spots_taken(v_departure.id, v_booking.id);
    if v_left < v_guests and not v_force then
      return jsonb_build_object('ok', false, 'reason', 'unavailable', 'spots_left', greatest(v_left, 0));
    end if;
    v_start := v_departure.start_date;
    v_end := v_departure.end_date;
  else
    v_start := coalesce((p->>'start_date')::date, v_booking.start_date);
    v_end := coalesce((p->>'end_date')::date, v_booking.end_date);
  end if;

  if p ? 'cabin_ids' then
    select array_agg(value::uuid) into v_cabins from jsonb_array_elements_text(p->'cabin_ids');
  else
    select array_agg(cabin_id) into v_cabins from public.booking_cabins where booking_id = v_booking.id;
  end if;
  if v_booking.kind = 'stay' and (v_cabins is null or v_end <= v_start) then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;
  if v_cabins is not null then
    v_busy := public.cabins_unavailable(v_cabins, v_start, v_end, v_booking.id);
    if coalesce(array_length(v_busy, 1), 0) > 0 and not v_force then
      return jsonb_build_object('ok', false, 'reason', 'unavailable', 'cabin_ids', to_jsonb(v_busy));
    end if;
  end if;
  if p ? 'cabin_ids' then
    delete from public.booking_cabins where booking_id = v_booking.id;
    if v_cabins is not null then
      insert into public.booking_cabins (booking_id, cabin_id) select v_booking.id, unnest(v_cabins);
    end if;
  end if;

  update public.bookings
     set departure_id = case when kind = 'tour' then v_departure.id else departure_id end,
         start_date = v_start,
         end_date = v_end,
         guests = v_guests,
         quote = coalesce(p->'quote', quote),
         total = coalesce((p->>'total')::integer, total),
         extra_fees = coalesce((p->>'extra_fees')::integer, extra_fees),
         reschedule_count = reschedule_count + coalesce((p->>'count_reschedule')::integer, 0)
   where id = v_booking.id;

  if v_start <> v_booking.start_date or v_end <> v_booking.end_date then
    insert into public.booking_events (booking_id, type, data, actor)
    values (v_booking.id, 'rescheduled', jsonb_build_object('from', v_booking.start_date, 'to', v_start), coalesce(p->>'actor', 'guest'));
  else
    insert into public.booking_events (booking_id, type, actor) values (v_booking.id, 'cabins_changed', coalesce(p->>'actor', 'guest'));
  end if;

  return jsonb_build_object('ok', true, 'id', v_booking.id);
end;
$$;

create or replace function public.reopen_booking(p_booking uuid, p_hold timestamptz, p_actor text default 'guest') returns jsonb
language plpgsql as $$
declare
  v_booking public.bookings;
begin
  perform pg_advisory_xact_lock(727001);
  perform public.expire_stale_holds();

  select * into v_booking from public.bookings where id = p_booking for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_booking.status = 'pending_payment' then
    update public.bookings set hold_expires_at = greatest(hold_expires_at, p_hold) where id = v_booking.id;
    return jsonb_build_object('ok', true);
  end if;
  if v_booking.status <> 'expired' then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  if not public.booking_inventory_free(v_booking) then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;

  update public.bookings set status = 'pending_payment', hold_expires_at = p_hold where id = v_booking.id;
  insert into public.booking_events (booking_id, type, actor) values (v_booking.id, 'reopened', p_actor);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.approve_booking(p_booking uuid, p_hold timestamptz, p_actor text) returns jsonb
language plpgsql as $$
declare
  v_booking public.bookings;
begin
  perform pg_advisory_xact_lock(727001);
  perform public.expire_stale_holds();

  select * into v_booking from public.bookings where id = p_booking for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_booking.status <> 'requested' then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  -- A request whose hold ran out must still find its cabins and spots free.
  if not public.booking_is_active(v_booking) and not public.booking_inventory_free(v_booking) then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;

  update public.bookings set status = 'pending_payment', hold_expires_at = p_hold where id = v_booking.id;
  insert into public.booking_events (booking_id, type, actor) values (v_booking.id, 'approved', p_actor);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.settle_payment(p_payment text, p_intent text default null, p_actor text default 'system') returns jsonb
language plpgsql as $$
declare
  v_payment public.payments;
  v_booking public.bookings;
  v_confirmed boolean := false;
  v_conflict boolean := false;
begin
  select * into v_payment from public.payments where id = p_payment for update;
  if not found then
    return jsonb_build_object('found', false);
  end if;
  if v_payment.status = 'succeeded' then
    return jsonb_build_object('found', true, 'already_processed', true, 'newly_confirmed', false, 'booking_id', v_payment.booking_id);
  end if;

  perform pg_advisory_xact_lock(727001);

  update public.payments
     set status = 'succeeded', paid_at = now(), payment_intent_id = coalesce(p_intent, payment_intent_id)
   where id = v_payment.id;
  insert into public.booking_events (booking_id, type, data, actor)
  values (v_payment.booking_id, 'payment_succeeded',
          jsonb_build_object('amount', v_payment.amount, 'provider', v_payment.provider), p_actor);

  select * into v_booking from public.bookings where id = v_payment.booking_id for update;
  if v_booking.status in ('pending_payment', 'expired', 'requested') then
    -- A hold that ran out may have been resold in the meantime: confirm anyway, but flag it.
    if v_booking.status = 'expired' or not public.booking_is_active(v_booking) then
      v_conflict := not public.booking_inventory_free(v_booking);
    end if;
    update public.bookings set status = 'confirmed', confirmed_at = now(), hold_expires_at = null where id = v_booking.id;
    insert into public.booking_events (booking_id, type, data, actor)
    values (v_booking.id, 'confirmed', case when v_conflict then jsonb_build_object('conflict', true) else '{}'::jsonb end, p_actor);
    v_confirmed := true;
  end if;

  return jsonb_build_object('found', true, 'already_processed', false, 'newly_confirmed', v_confirmed,
                            'conflict', v_conflict, 'booking_id', v_payment.booking_id);
end;
$$;

revoke execute on function public.booking_inventory_free(public.bookings) from public, anon, authenticated;
grant execute on function public.booking_inventory_free(public.bookings) to service_role;

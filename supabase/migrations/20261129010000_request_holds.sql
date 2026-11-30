-- Requests no longer hold their dates forever: like unpaid bookings, they hold
-- inventory until `hold_expires_at`. An unanswered request stays visible to
-- staff, but stops blocking the calendar, and approving it re-checks availability.

create or replace function public.booking_is_active(b public.bookings) returns boolean
language sql stable as $$
  select b.status = 'confirmed'
      or (b.status in ('requested', 'pending_payment') and (b.hold_expires_at is null or b.hold_expires_at > now()));
$$;

/* Request → awaiting payment, with a fresh hold. Fails if the dates were taken after the request's hold ran out. */
create function public.approve_booking(p_booking uuid, p_hold timestamptz, p_actor text) returns jsonb
language plpgsql as $$
declare
  v_booking public.bookings;
  v_cabins uuid[];
  v_left integer;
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

  if not public.booking_is_active(v_booking) then
    if v_booking.kind = 'stay' then
      select array_agg(cabin_id) into v_cabins from public.booking_cabins where booking_id = v_booking.id;
      if coalesce(array_length(public.cabins_unavailable(v_cabins, v_booking.start_date, v_booking.end_date, v_booking.id), 1), 0) > 0 then
        return jsonb_build_object('ok', false, 'reason', 'unavailable');
      end if;
    else
      select d.capacity - d.blocked_spots - public.departure_spots_taken(d.id, v_booking.id) into v_left
        from public.departures d where d.id = v_booking.departure_id and d.status = 'scheduled' for update;
      if v_left is null or v_left < v_booking.guests then
        return jsonb_build_object('ok', false, 'reason', 'unavailable');
      end if;
    end if;
  end if;

  update public.bookings set status = 'pending_payment', hold_expires_at = p_hold where id = v_booking.id;
  insert into public.booking_events (booking_id, type, actor) values (v_booking.id, 'approved', p_actor);
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.approve_booking(uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.approve_booking(uuid, timestamptz, text) to service_role;

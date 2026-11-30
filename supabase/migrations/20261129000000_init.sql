-- Sekui booking engine: catalog, inventory, bookings, payments and back office.
-- All access goes through the Next.js server with the secret key, so every
-- table has RLS enabled and no policies (anon/authenticated can read nothing).

-- ─── Settings & media ───────────────────────────────────────────────────────

create table public.settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.media (
  id uuid primary key default gen_random_uuid(),
  path text not null unique,
  url text not null,
  kind text not null default 'image' check (kind in ('image', 'video')),
  alt text not null default '',
  size_bytes bigint,
  created_at timestamptz not null default now()
);

-- ─── Catalog ────────────────────────────────────────────────────────────────

create table public.tours (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  location text not null default 'agua-verde',
  name jsonb not null,
  summary jsonb not null default '{}',
  description jsonb not null default '{}',
  highlights jsonb not null default '{}',
  -- Activity days between arrival and departure: [{ title: {en,es,fr}, description: {en,es,fr} }]
  itinerary jsonb not null default '[]',
  category text not null default 'sea',
  difficulty text not null default 'easy',
  days integer not null default 1 check (days >= 1),
  nights integer not null default 0 check (nights >= 0),
  base_price integer not null default 0 check (base_price >= 0),
  max_guests integer not null default 10 check (max_guests >= 1),
  season_months integer[] not null default '{1,2,3,4,5,6,7,8,9,10,11,12}',
  departure_weekdays integer[] not null default '{}',
  min_age integer not null default 0,
  image text not null default '',
  gallery text[] not null default '{}',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.departures (
  id uuid primary key default gen_random_uuid(),
  tour_id uuid not null references public.tours (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  capacity integer not null check (capacity >= 0),
  -- Spots sold through other channels (WhatsApp, agencies…)
  blocked_spots integer not null default 0 check (blocked_spots >= 0),
  price_per_person integer not null check (price_per_person >= 0),
  is_peak boolean not null default false,
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (tour_id, start_date)
);
create index departures_start_date_idx on public.departures (start_date);

create table public.cabins (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  location text not null default 'agua-verde',
  name jsonb not null,
  description jsonb not null default '{}',
  features jsonb not null default '{}',
  bed_type text not null default 'queen',
  capacity integer not null default 2 check (capacity >= 1),
  has_bathroom boolean not null default true,
  -- MXN per night: Sunday–Thursday nights / Friday & Saturday nights
  rate_weekday integer not null default 0 check (rate_weekday >= 0),
  rate_weekend integer not null default 0 check (rate_weekend >= 0),
  image text not null default '',
  gallery text[] not null default '{}',
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Per-day overrides for a cabin: closed for sale and/or a special price.
create table public.cabin_days (
  cabin_id uuid not null references public.cabins (id) on delete cascade,
  date date not null,
  is_blocked boolean not null default false,
  price integer check (price is null or price >= 0),
  note text not null default '',
  primary key (cabin_id, date)
);

-- Date ranges that change prices (percentage over base rates) and minimum stay.
create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_date date not null,
  end_date date not null,
  adjustment_pct numeric(6, 2) not null default 0,
  min_nights integer not null default 1 check (min_nights >= 1),
  applies_to text not null default 'both' check (applies_to in ('stay', 'tour', 'both')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table public.addons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name jsonb not null,
  description jsonb not null default '{}',
  price integer not null default 0 check (price >= 0),
  unit text not null default 'person' check (unit in ('person', 'booking', 'night', 'person_night')),
  applies_to text not null default 'both' check (applies_to in ('stay', 'tour', 'both')),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  origin jsonb not null default '{}',
  quote jsonb not null default '{}',
  rating numeric(2, 1) not null default 5,
  photo text not null default '',
  tour_id uuid references public.tours (id) on delete set null,
  is_published boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  question jsonb not null,
  answer jsonb not null,
  is_published boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- ─── Bookings ───────────────────────────────────────────────────────────────

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  access_token text not null,
  kind text not null check (kind in ('tour', 'stay')),
  status text not null check (status in ('requested', 'pending_payment', 'confirmed', 'cancelled', 'expired', 'declined')),
  locale text not null default 'es',
  source text not null default 'web' check (source in ('web', 'admin')),
  tour_id uuid references public.tours (id) on delete restrict,
  departure_id uuid references public.departures (id) on delete restrict,
  -- Tours: departure start/end. Stays: check-in / check-out.
  start_date date not null,
  end_date date not null,
  guests integer not null check (guests >= 1),
  first_name text not null,
  last_name text not null default '',
  email text not null default '',
  phone text not null default '',
  country text not null default '',
  travelers jsonb not null default '[]',
  notes text not null default '',
  internal_notes text not null default '',
  payment_plan text not null default 'deposit' check (payment_plan in ('full', 'deposit')),
  payment_method text not null default 'transfer' check (payment_method in ('card', 'transfer')),
  quote jsonb not null,
  total integer not null check (total >= 0),
  extra_fees integer not null default 0,
  hold_expires_at timestamptz,
  reschedule_count integer not null default 0,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  checked_in_at timestamptz,
  checked_out_at timestamptz,
  check (kind <> 'tour' or departure_id is not null),
  check (end_date >= start_date)
);
create index bookings_dates_idx on public.bookings (start_date, end_date);
create index bookings_status_idx on public.bookings (status);
create index bookings_departure_idx on public.bookings (departure_id);
create index bookings_email_idx on public.bookings (lower(email));

create table public.booking_cabins (
  booking_id uuid not null references public.bookings (id) on delete cascade,
  cabin_id uuid not null references public.cabins (id) on delete restrict,
  primary key (booking_id, cabin_id)
);
create index booking_cabins_cabin_idx on public.booking_cabins (cabin_id);

create table public.booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  at timestamptz not null default now(),
  type text not null,
  data jsonb not null default '{}',
  actor text not null default 'system'
);
create index booking_events_booking_idx on public.booking_events (booking_id, at);

create table public.payments (
  id text primary key default ('pay_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 20)),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  purpose text not null default 'initial' check (purpose in ('initial', 'balance')),
  amount integer not null check (amount > 0),
  refunded_amount integer not null default 0 check (refunded_amount >= 0),
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'expired', 'failed')),
  provider text not null default 'transfer' check (provider in ('stripe', 'simulated', 'transfer', 'cash', 'other')),
  checkout_session_id text,
  payment_intent_id text,
  reference text not null default '',
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index payments_booking_idx on public.payments (booking_id);

-- ─── Communication ──────────────────────────────────────────────────────────

create table public.emails (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  subject text not null,
  html text not null,
  kind text not null default 'other',
  booking_id uuid references public.bookings (id) on delete set null,
  status text not null default 'logged' check (status in ('sent', 'logged', 'failed')),
  provider_id text,
  error text,
  created_at timestamptz not null default now()
);
create index emails_booking_idx on public.emails (booking_id, kind);
create index emails_created_idx on public.emails (created_at desc);

create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'general',
  name text not null,
  email text not null,
  phone text not null default '',
  group_size integer not null default 1,
  preferred_dates text not null default '',
  message text not null default '',
  locale text not null default 'es',
  status text not null default 'new' check (status in ('new', 'handled')),
  created_at timestamptz not null default now()
);

create table public.subscribers (
  email text primary key,
  locale text not null default 'es',
  created_at timestamptz not null default now()
);

-- Back-office users (Supabase Auth accounts allowed into /admin).
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text not null default '',
  role text not null default 'admin' check (role in ('admin', 'reception')),
  created_at timestamptz not null default now()
);

-- ─── Inventory logic ────────────────────────────────────────────────────────

-- A booking takes inventory while it is a request, confirmed, or inside its payment window.
create function public.booking_is_active(b public.bookings) returns boolean
language sql stable as $$
  select b.status in ('requested', 'confirmed')
      or (b.status = 'pending_payment' and (b.hold_expires_at is null or b.hold_expires_at > now()));
$$;

create function public.expire_stale_holds() returns integer
language plpgsql as $$
declare
  expired_count integer;
begin
  with expired as (
    update public.bookings
       set status = 'expired'
     where status = 'pending_payment' and hold_expires_at is not null and hold_expires_at <= now()
    returning id
  ), logged as (
    insert into public.booking_events (booking_id, type)
    select id, 'expired' from expired
  ), closed as (
    update public.payments
       set status = 'expired'
     where status = 'pending' and booking_id in (select id from expired)
  )
  select count(*) into expired_count from expired;
  return expired_count;
end;
$$;

create function public.departure_spots_taken(p_departure uuid, p_exclude uuid default null) returns integer
language sql stable as $$
  select coalesce(sum(b.guests), 0)::integer
    from public.bookings b
   where b.departure_id = p_departure
     and b.id is distinct from p_exclude
     and public.booking_is_active(b);
$$;

-- Cabins from the list that cannot be sold for [p_start, p_end).
create function public.cabins_unavailable(p_cabins uuid[], p_start date, p_end date, p_exclude uuid default null) returns uuid[]
language sql stable as $$
  select coalesce(array_agg(c), '{}')
    from unnest(p_cabins) as c
   where not exists (select 1 from public.cabins k where k.id = c and k.is_active)
      or exists (
        select 1
          from public.booking_cabins bc
          join public.bookings b on b.id = bc.booking_id
         where bc.cabin_id = c
           and b.id is distinct from p_exclude
           and public.booking_is_active(b)
           and b.start_date < p_end and b.end_date > p_start)
      or exists (
        select 1 from public.cabin_days d
         where d.cabin_id = c and d.is_blocked and d.date >= p_start and d.date < p_end);
$$;

/*
 * Creates a booking atomically. Every inventory change takes the same advisory
 * lock, so two guests can never get the last spot or the same cabin.
 * Prices are computed by the app and passed in; this only guards inventory.
 */
create function public.create_booking(p jsonb) returns jsonb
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
  else
    select array_agg(value::uuid) into v_cabins from jsonb_array_elements_text(coalesce(p->'cabin_ids', '[]'::jsonb));
    if v_cabins is null or v_start is null or v_end is null or v_end <= v_start then
      return jsonb_build_object('ok', false, 'reason', 'unavailable');
    end if;
    v_busy := public.cabins_unavailable(v_cabins, v_start, v_end);
    if coalesce(array_length(v_busy, 1), 0) > 0 and not v_force then
      return jsonb_build_object('ok', false, 'reason', 'unavailable', 'cabin_ids', to_jsonb(v_busy));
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

  if v_kind = 'stay' then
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
 * Moves a booking to another departure (tours) or to other dates/cabins (stays),
 * re-checking inventory without counting the booking itself.
 */
create function public.change_booking(p_booking uuid, p jsonb) returns jsonb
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
    if p ? 'cabin_ids' then
      select array_agg(value::uuid) into v_cabins from jsonb_array_elements_text(p->'cabin_ids');
    else
      select array_agg(cabin_id) into v_cabins from public.booking_cabins where booking_id = v_booking.id;
    end if;
    if v_cabins is null or v_end <= v_start then
      return jsonb_build_object('ok', false, 'reason', 'unavailable');
    end if;
    v_busy := public.cabins_unavailable(v_cabins, v_start, v_end, v_booking.id);
    if coalesce(array_length(v_busy, 1), 0) > 0 and not v_force then
      return jsonb_build_object('ok', false, 'reason', 'unavailable', 'cabin_ids', to_jsonb(v_busy));
    end if;
    delete from public.booking_cabins where booking_id = v_booking.id;
    insert into public.booking_cabins (booking_id, cabin_id) select v_booking.id, unnest(v_cabins);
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

  insert into public.booking_events (booking_id, type, data, actor)
  values (v_booking.id, 'rescheduled',
          jsonb_build_object('from', v_booking.start_date, 'to', v_start),
          coalesce(p->>'actor', 'guest'));

  return jsonb_build_object('ok', true, 'id', v_booking.id);
end;
$$;

/*
 * Puts an unpaid booking back on hold so the guest can pay: extends a live hold,
 * or re-acquires inventory for an expired one if it is still free.
 */
create function public.reopen_booking(p_booking uuid, p_hold timestamptz, p_actor text default 'guest') returns jsonb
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

  if v_booking.status = 'pending_payment' then
    update public.bookings set hold_expires_at = greatest(hold_expires_at, p_hold) where id = v_booking.id;
    return jsonb_build_object('ok', true);
  end if;
  if v_booking.status <> 'expired' then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;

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

  update public.bookings set status = 'pending_payment', hold_expires_at = p_hold where id = v_booking.id;
  insert into public.booking_events (booking_id, type, actor) values (v_booking.id, 'reopened', p_actor);
  return jsonb_build_object('ok', true);
end;
$$;

/* Idempotent: safe to call from the Stripe webhook and the success page at once. */
create function public.settle_payment(p_payment text, p_intent text default null, p_actor text default 'system') returns jsonb
language plpgsql as $$
declare
  v_payment public.payments;
  v_booking public.bookings;
  v_confirmed boolean := false;
  v_conflict boolean := false;
  v_cabins uuid[];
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
    -- An expired hold may have been resold in the meantime: confirm anyway, but flag it.
    if v_booking.status = 'expired' then
      if v_booking.kind = 'stay' then
        select array_agg(cabin_id) into v_cabins from public.booking_cabins where booking_id = v_booking.id;
        v_conflict := coalesce(array_length(public.cabins_unavailable(v_cabins, v_booking.start_date, v_booking.end_date, v_booking.id), 1), 0) > 0;
      else
        v_conflict := (select d.capacity - d.blocked_spots - public.departure_spots_taken(d.id, v_booking.id) < v_booking.guests
                         from public.departures d where d.id = v_booking.departure_id);
      end if;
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

/* Payment taken outside the site (bank transfer, cash at reception). */
create function public.record_payment(p_booking uuid, p_amount integer, p_provider text, p_purpose text, p_reference text, p_actor text) returns jsonb
language plpgsql as $$
declare
  v_id text;
begin
  insert into public.payments (booking_id, purpose, amount, provider, reference)
  values (p_booking, p_purpose, p_amount, p_provider, coalesce(p_reference, ''))
  returning id into v_id;
  return public.settle_payment(v_id, null, p_actor) || jsonb_build_object('payment_id', v_id);
end;
$$;

-- ─── Security ───────────────────────────────────────────────────────────────

alter table public.settings enable row level security;
alter table public.media enable row level security;
alter table public.tours enable row level security;
alter table public.departures enable row level security;
alter table public.cabins enable row level security;
alter table public.cabin_days enable row level security;
alter table public.seasons enable row level security;
alter table public.addons enable row level security;
alter table public.reviews enable row level security;
alter table public.faqs enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_cabins enable row level security;
alter table public.booking_events enable row level security;
alter table public.payments enable row level security;
alter table public.emails enable row level security;
alter table public.inquiries enable row level security;
alter table public.subscribers enable row level security;
alter table public.admins enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Public bucket for photos and videos. Uploads use signed URLs created by the server.
insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do update set public = true;

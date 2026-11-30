-- One nightly rate per day of the week instead of a weekday/weekend pair.
-- `nightly_rates[1..7]` = Sunday … Saturday (index 0 = Sunday in the app).
-- The old columns stay for now so the deployment still reading them keeps
-- working; the next migration drops them.

alter table public.cabins add column nightly_rates integer[] not null default '{0,0,0,0,0,0,0}';

update public.cabins
   set nightly_rates = array[rate_weekday, rate_weekday, rate_weekday, rate_weekday, rate_weekday, rate_weekend, rate_weekend];

alter table public.cabins
  add constraint cabins_nightly_rates_week check (array_length(nightly_rates, 1) = 7 and 0 <= all (nightly_rates));

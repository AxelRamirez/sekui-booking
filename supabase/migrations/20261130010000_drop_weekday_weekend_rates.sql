-- `nightly_rates` replaced the weekday/weekend pair (see the previous migration).
-- Apply once the deployment that reads `nightly_rates` is live.

alter table public.cabins drop column rate_weekday, drop column rate_weekend;

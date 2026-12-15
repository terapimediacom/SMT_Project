-- 005 — commission paid in another currency (e.g. a GBP commission settled in EUR at that day's rate).
-- `amount` / `currency_id` stay in the DEBT currency (what is taken off the balance);
-- the received_* columns record what actually came in and the rate used.
alter table public.commission_payments
  add column if not exists received_currency_id bigint references public.lookups(id),
  add column if not exists received_amount numeric(12,2),
  add column if not exists fx_rate numeric(14,6);   -- 1 received unit = fx_rate debt units

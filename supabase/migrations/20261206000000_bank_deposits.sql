-- =====================================================================
-- Bank deposits: money taken from the shop balance and put in the bank.
-- Each one lowers the running balance from its date on.
-- Safe to re-run.
-- =====================================================================
create table if not exists public.bank_deposits (
  id           uuid primary key default gen_random_uuid(),
  deposit_date date not null default (now() at time zone 'Asia/Colombo')::date,
  deposit_time time not null default (now() at time zone 'Asia/Colombo')::time,
  amount       numeric(14,2) not null check (amount > 0),
  note         text,
  created_at   timestamptz not null default now()
);
create index if not exists bank_deposits_date_idx on public.bank_deposits (deposit_date);

alter table public.bank_deposits enable row level security;
drop policy if exists admin_all on public.bank_deposits;
create policy admin_all on public.bank_deposits
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

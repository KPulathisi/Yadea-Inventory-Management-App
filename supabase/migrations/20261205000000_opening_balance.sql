-- =====================================================================
-- Opening balance: the money the shop had at the start of a chosen day
-- (e.g. November's closing cash, entered for 1 December). The app adds
-- every movement from that day on (job payments, advances, other income,
-- expenses, stock purchases) to show the running balance.
-- Safe to re-run.
-- =====================================================================
alter table public.settings add column if not exists opening_balance numeric(14,2) not null default 0;
alter table public.settings add column if not exists opening_balance_date date;

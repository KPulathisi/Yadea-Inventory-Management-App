-- =====================================================================
-- Purchase advances: the shop can pay a supplier an advance and get the
-- stock later.
--
-- * purchases.status         'received' (stock is in) or 'ordered'
--                            (paid an advance, stock not here yet)
-- * purchases.received_date  the day the stock came in
-- * purchase_payments        money paid to the supplier, one row per
--                            payment. A purchase can be paid in parts.
--                            Each payment can be split over methods, like
--                            job payments. Only the cash part lowers the
--                            cash in hand, on the day of the payment.
--
-- Stock and average cost change only when the stock is received.
-- Existing purchases were all received and paid in cash on their date,
-- so each one gets one cash payment for its full cost.
-- Safe to re-run.
-- =====================================================================

alter table public.purchases add column if not exists status text not null default 'received';
alter table public.purchases add column if not exists received_date date;
alter table public.purchases drop constraint if exists purchases_status_check;
alter table public.purchases add constraint purchases_status_check check (status in ('ordered', 'received'));
update public.purchases set received_date = purchase_date where status = 'received' and received_date is null;
alter table public.purchases drop constraint if exists purchases_received_date_check;
alter table public.purchases add constraint purchases_received_date_check
  check (status = 'ordered' or received_date is not null);
create index if not exists purchases_status_idx        on public.purchases (status);
create index if not exists purchases_received_date_idx on public.purchases (received_date);

do $$
begin
  if to_regclass('public.purchase_payments') is null then
    create table public.purchase_payments (
      id          uuid primary key default gen_random_uuid(),
      purchase_id uuid not null references public.purchases(id) on delete cascade,
      pay_date    date not null default (now() at time zone 'Asia/Colombo')::date,
      amount      numeric(14,2) not null check (amount > 0),
      method      text not null default 'cash'
                  check (method in ('cash', 'card', 'bank_transfer', 'cheque', 'other')),
      -- [{"method","amount"}, ...] when paid with more than one method, else null
      split       jsonb,
      note        text,
      created_at  timestamptz not null default now()
    );

    -- Every purchase so far was paid in full, in cash, on its date.
    insert into public.purchase_payments (purchase_id, pay_date, amount, method)
    select id, purchase_date, total_cost, 'cash' from public.purchases where total_cost > 0;
  end if;
end $$;

create index if not exists purchase_payments_purchase_idx on public.purchase_payments (purchase_id);
create index if not exists purchase_payments_date_idx     on public.purchase_payments (pay_date);

alter table public.purchase_payments enable row level security;
drop policy if exists admin_all on public.purchase_payments;
create policy admin_all on public.purchase_payments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists member_read on public.purchase_payments;
create policy member_read on public.purchase_payments
  for select to authenticated using (public.is_member());


-- =====================================================================
-- receive_purchase: the stock of an ordered purchase has come in.
-- Adds the stock and updates the MRP, discount and average cost.
-- =====================================================================
create or replace function public.receive_purchase(p_purchase_id uuid, p_date date default null)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_status  text;
  v_date    date;
  v_item    record;
  v_product public.products%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;
  select status, purchase_date into v_status, v_date from public.purchases where id = p_purchase_id for update;
  if not found then
    raise exception 'Purchase not found';
  end if;
  if v_status <> 'ordered' then
    raise exception 'The stock of this purchase is already received';
  end if;
  if p_date is not null and p_date < v_date then
    raise exception 'The received date cannot be before the purchase date';
  end if;

  for v_item in
    select product_id, quantity, list_price, discount_pct, unit_cost
    from public.purchase_items where purchase_id = p_purchase_id
    order by id
  loop
    select * into v_product from public.products where id = v_item.product_id for update;
    update public.products
    set quantity     = quantity + v_item.quantity,
        list_price   = v_item.list_price,
        discount_pct = v_item.discount_pct,
        cost_price   = round(
          (greatest(v_product.quantity, 0) * v_product.cost_price + v_item.quantity * v_item.unit_cost)
          / (greatest(v_product.quantity, 0) + v_item.quantity), 2)
    where id = v_product.id;
  end loop;

  update public.purchases
    set status = 'received',
        received_date = coalesce(p_date, (now() at time zone 'Asia/Colombo')::date)
    where id = p_purchase_id;
end $$;


-- =====================================================================
-- add_purchase_payment: pay (part of) what is still owed on a purchase.
-- p_payment = {pay_date, amount, method, split, note}
-- =====================================================================
create or replace function public.add_purchase_payment(p_purchase_id uuid, p_payment jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_total  numeric(14,2);
  v_paid   numeric(14,2);
  v_amount numeric(14,2) := round(coalesce(nullif(p_payment ->> 'amount', '')::numeric, 0), 2);
  v_split  jsonb;
  v_id     uuid;
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;
  select total_cost into v_total from public.purchases where id = p_purchase_id for update;
  if not found then
    raise exception 'Purchase not found';
  end if;
  if v_amount <= 0 then
    raise exception 'The payment must be more than zero';
  end if;
  select coalesce(sum(amount), 0) into v_paid from public.purchase_payments where purchase_id = p_purchase_id;
  if v_amount > v_total - v_paid then
    raise exception 'The payment (%) is more than what is still owed (%)', v_amount, v_total - v_paid;
  end if;
  v_split := public.normalise_payment_split(p_payment -> 'split', v_amount, 'payment');

  insert into public.purchase_payments (purchase_id, pay_date, amount, method, split, note)
  values (
    p_purchase_id,
    coalesce(nullif(p_payment ->> 'pay_date', '')::date, (now() at time zone 'Asia/Colombo')::date),
    v_amount,
    coalesce(public.main_payment_method(v_split), nullif(p_payment ->> 'method', ''), 'cash'),
    v_split,
    nullif(trim(p_payment ->> 'note'), '')
  )
  returning id into v_id;
  return v_id;
end $$;

-- delete_purchase_payment: removes one payment (e.g. entered by mistake).
create or replace function public.delete_purchase_payment(p_payment_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;
  delete from public.purchase_payments where id = p_payment_id;
end $$;


-- =====================================================================
-- create_purchase: now also takes
--   receive      true (default): the stock is here now
--                false: only an advance is paid, the stock comes later
--   paid         what is paid now. Default: the full cost when the stock
--                is received now, nothing when it comes later.
--   paid_method, paid_split   how it was paid (default cash)
-- =====================================================================
create or replace function public.create_purchase(p_purchase jsonb, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id       uuid;
  v_date     date := coalesce(nullif(p_purchase ->> 'purchase_date', '')::date, (now() at time zone 'Asia/Colombo')::date);
  v_receive  boolean := coalesce(nullif(p_purchase ->> 'receive', '')::boolean, true);
  v_item     jsonb;
  v_qty      integer;
  v_list     numeric(12,2);
  v_disc     numeric(5,2);
  v_default  numeric(5,2);
  v_unit     numeric(12,2);
  v_total    numeric(14,2) := 0;
  v_paid     numeric(14,2);
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'A purchase needs at least one item';
  end if;

  select coalesce((select purchase_discount_pct from public.settings where id), 20) into v_default;

  insert into public.purchases (purchase_date, supplier, invoice_no, note, status)
  values (
    v_date,
    nullif(trim(p_purchase ->> 'supplier'), ''),
    nullif(trim(p_purchase ->> 'invoice_no'), ''),
    nullif(trim(p_purchase ->> 'note'), ''),
    'ordered'
  )
  returning id into v_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty  := (v_item ->> 'quantity')::integer;
    v_list := coalesce(nullif(v_item ->> 'list_price', '')::numeric, 0);
    v_disc := coalesce(nullif(v_item ->> 'discount_pct', '')::numeric, v_default);

    if v_qty is null or v_qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;
    if v_list < 0 then
      raise exception 'Price cannot be negative';
    end if;
    if v_disc < 0 or v_disc > 100 then
      raise exception 'Discount must be between 0 and 100';
    end if;
    if not exists (select 1 from public.products where id = (v_item ->> 'product_id')::uuid) then
      raise exception 'Product not found';
    end if;

    v_unit := round(v_list * (1 - v_disc / 100), 2);

    insert into public.purchase_items
      (purchase_id, product_id, quantity, list_price, discount_pct, unit_cost, line_total)
    values (v_id, (v_item ->> 'product_id')::uuid, v_qty, v_list, v_disc, v_unit, round(v_qty * v_unit, 2));

    v_total := v_total + round(v_qty * v_unit, 2);
  end loop;

  update public.purchases set total_cost = v_total where id = v_id;

  v_paid := round(coalesce(nullif(p_purchase ->> 'paid', '')::numeric,
                           case when v_receive then v_total else 0 end), 2);
  if v_paid < 0 then
    raise exception 'The amount paid cannot be negative';
  end if;
  if v_paid > v_total then
    raise exception 'The amount paid (%) is more than the purchase total (%)', v_paid, v_total;
  end if;
  if v_paid > 0 then
    perform public.add_purchase_payment(v_id, jsonb_build_object(
      'pay_date', v_date,
      'amount',   v_paid,
      'method',   p_purchase ->> 'paid_method',
      'split',    p_purchase -> 'paid_split'
    ));
  end if;

  if v_receive then
    perform public.receive_purchase(v_id, v_date);
  end if;

  return v_id;
end $$;


-- =====================================================================
-- delete_purchase: an ordered purchase added no stock, so it is simply
-- removed. Its payments go with it.
-- =====================================================================
create or replace function public.delete_purchase(p_purchase_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_status  text;
  v_item    record;
  v_product public.products%rowtype;
  v_rest    integer;
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;
  select status into v_status from public.purchases where id = p_purchase_id for update;
  if not found then
    return;
  end if;

  if v_status = 'received' then
    for v_item in
      select product_id, quantity, unit_cost from public.purchase_items where purchase_id = p_purchase_id
    loop
      select * into v_product from public.products where id = v_item.product_id for update;
      v_rest := v_product.quantity - v_item.quantity;
      if v_rest < 0 then
        raise exception 'Cannot delete: stock of "%" from this purchase has already been used on jobs', v_product.name;
      end if;

      update public.products
      set quantity   = v_rest,
          cost_price = case
            when v_rest > 0 then greatest(0, round(
              (v_product.quantity * v_product.cost_price - v_item.quantity * v_item.unit_cost) / v_rest, 2))
            else v_product.cost_price
          end
      where id = v_product.id;
    end loop;
  end if;

  delete from public.purchases where id = p_purchase_id;
end $$;

grant execute on function public.create_purchase(jsonb, jsonb)        to authenticated;
grant execute on function public.delete_purchase(uuid)                to authenticated;
grant execute on function public.receive_purchase(uuid, date)         to authenticated;
grant execute on function public.add_purchase_payment(uuid, jsonb)    to authenticated;
grant execute on function public.delete_purchase_payment(uuid)        to authenticated;
revoke execute on function public.create_purchase(jsonb, jsonb)       from public, anon;
revoke execute on function public.delete_purchase(uuid)               from public, anon;
revoke execute on function public.receive_purchase(uuid, date)        from public, anon;
revoke execute on function public.add_purchase_payment(uuid, jsonb)   from public, anon;
revoke execute on function public.delete_purchase_payment(uuid)       from public, anon;

-- =====================================================================
-- Split payments: a customer can pay a job's advance or its balance with
-- more than one method (e.g. cash and card).
-- jobs.advance_split / jobs.payment_split hold [{"method","amount"}, ...]
-- when split, otherwise null. advance_method / payment_method keep the
-- method of the biggest part, so older screens still show something sensible.
-- Safe to re-run.
-- =====================================================================
alter table public.jobs add column if not exists advance_split jsonb;
alter table public.jobs add column if not exists payment_split jsonb;

-- Checks a split and returns it cleaned up (amounts rounded, methods merged),
-- or null when there is no real split (fewer than two methods).
-- With p_amount, the parts must add up to it exactly.
create or replace function public.normalise_payment_split(p_split jsonb, p_amount numeric, p_label text)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_item   jsonb;
  v_method text;
  v_amount numeric(14,2);
  v_sum    numeric(14,2) := 0;
  v_out    jsonb;
begin
  if p_split is null or jsonb_typeof(p_split) <> 'array' or jsonb_array_length(p_split) = 0 then
    return null;
  end if;

  for v_item in select * from jsonb_array_elements(p_split)
  loop
    v_method := v_item ->> 'method';
    v_amount := round(coalesce(nullif(v_item ->> 'amount', '')::numeric, 0), 2);
    if v_method is null or v_method not in ('cash', 'card', 'bank_transfer', 'cheque', 'other') then
      raise exception 'Unknown payment method in the % split', p_label;
    end if;
    if v_amount <= 0 then
      raise exception 'Each part of the % split must be more than zero', p_label;
    end if;
    v_sum := v_sum + v_amount;
  end loop;

  select jsonb_agg(jsonb_build_object('method', method, 'amount', amount) order by amount desc, method)
    into v_out
  from (
    select e ->> 'method' as method, sum(round((e ->> 'amount')::numeric, 2)) as amount
    from jsonb_array_elements(p_split) e
    group by e ->> 'method'
  ) s;

  if p_amount is not null and v_sum <> round(p_amount, 2) then
    raise exception 'The % split adds up to %, but it should be %', p_label, v_sum, round(p_amount, 2);
  end if;

  if jsonb_array_length(v_out) < 2 then
    return null;
  end if;
  return v_out;
end $$;

-- Method of the biggest part of a split (null when not split).
create or replace function public.main_payment_method(p_split jsonb)
returns text
language sql
immutable
as $$
  select p_split -> 0 ->> 'method' where p_split is not null and jsonb_array_length(p_split) > 0;
$$;

-- save_job: same as before, plus advance_split and payment_split.
-- p_job may also carry advance_split and payment_split: [{"method","amount"}, ...]
create or replace function public.save_job(p_job jsonb, p_parts jsonb, p_complete boolean default false)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id         uuid := nullif(p_job ->> 'id', '')::uuid;
  v_today      date := (now() at time zone 'Asia/Colombo')::date;
  v_status     text;
  v_code       text := nullif(p_job ->> 'service_code', '');
  v_fee        numeric(12,2) := 0;
  v_repair     numeric(12,2) := round(coalesce(nullif(p_job ->> 'repair_fee', '')::numeric, 0), 2);
  v_discount   numeric(12,2) := round(coalesce(nullif(p_job ->> 'discount', '')::numeric, 0), 2);
  v_advance    numeric(12,2) := round(coalesce(nullif(p_job ->> 'advance', '')::numeric, 0), 2);
  v_desc       text := nullif(trim(p_job ->> 'repair_description'), '');
  v_item       jsonb;
  v_qty        integer;
  v_price      numeric(12,2);
  v_warranty   boolean;
  v_parts      numeric(14,2) := 0;
  v_count      integer := 0;
  v_total      numeric(14,2);
  v_need       record;
  v_product    public.products%rowtype;
  v_parts_cost numeric(14,2) := 0;
  v_war_cost   numeric(14,2) := 0;
  v_adv_split  jsonb;
  v_pay_split  jsonb;
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;

  if v_code is not null then
    select price into v_fee from public.service_types where code = v_code;
    if not found then
      raise exception 'Unknown service type "%"', v_code;
    end if;
  end if;
  if v_repair < 0 then raise exception 'Repair fee cannot be negative'; end if;
  if v_discount < 0 then raise exception 'Discount cannot be negative'; end if;
  if v_advance < 0 then raise exception 'Advance cannot be negative'; end if;
  v_adv_split := public.normalise_payment_split(p_job -> 'advance_split', v_advance, 'advance');

  if v_id is not null then
    select status into v_status from public.jobs where id = v_id for update;
    if not found then
      raise exception 'Job not found';
    end if;
    if v_status <> 'open' then
      raise exception 'This job is already completed. Reopen it to make changes.';
    end if;
    delete from public.job_parts where job_id = v_id;
  end if;

  if v_id is null then
    insert into public.jobs default values returning id into v_id;
  end if;

  update public.jobs set
    job_date           = coalesce(nullif(p_job ->> 'job_date', '')::date, job_date),
    customer_name      = nullif(trim(p_job ->> 'customer_name'), ''),
    customer_phone     = nullif(trim(p_job ->> 'customer_phone'), ''),
    vehicle_no         = nullif(upper(trim(p_job ->> 'vehicle_no')), ''),
    bike_model         = nullif(trim(p_job ->> 'bike_model'), ''),
    mileage            = nullif(p_job ->> 'mileage', '')::integer,
    service_code       = v_code,
    service_fee        = v_fee,
    repair_description = v_desc,
    repair_fee         = v_repair,
    discount           = v_discount,
    advance            = v_advance,
    -- An advance keeps the date it was first taken when the job is saved again.
    advance_method     = case when v_advance > 0
                           then coalesce(public.main_payment_method(v_adv_split),
                                         nullif(p_job ->> 'advance_method', ''), advance_method, 'cash') end,
    advance_split      = case when v_advance > 0 then v_adv_split end,
    advance_date       = case when v_advance > 0
                           then coalesce(nullif(p_job ->> 'advance_date', '')::date, advance_date, v_today) end,
    payment_method     = coalesce(nullif(p_job ->> 'payment_method', ''), 'cash'),
    note               = nullif(trim(p_job ->> 'note'), '')
  where id = v_id;

  for v_item in select * from jsonb_array_elements(coalesce(p_parts, '[]'::jsonb))
  loop
    v_qty      := (v_item ->> 'quantity')::integer;
    v_warranty := coalesce((v_item ->> 'is_warranty')::boolean, false);
    v_price    := case when v_warranty then 0
                       else round(coalesce(nullif(v_item ->> 'unit_price', '')::numeric, 0), 2) end;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Part quantity must be greater than zero';
    end if;
    if v_price < 0 then
      raise exception 'Part price cannot be negative';
    end if;
    if not exists (select 1 from public.products where id = (v_item ->> 'product_id')::uuid) then
      raise exception 'Product not found';
    end if;

    insert into public.job_parts (job_id, product_id, quantity, unit_price, line_total, is_warranty)
    values (v_id, (v_item ->> 'product_id')::uuid, v_qty, v_price, round(v_qty * v_price, 2), v_warranty);

    v_parts := v_parts + round(v_qty * v_price, 2);
    v_count := v_count + 1;
  end loop;

  if v_code is null and v_desc is null and v_repair = 0 and v_count = 0 then
    raise exception 'Add a service, a repair or a part to the job';
  end if;
  if v_discount > v_fee + v_repair + v_parts then
    raise exception 'Discount (%) cannot be more than the bill (%)', v_discount, v_fee + v_repair + v_parts;
  end if;
  v_total := v_fee + v_repair + v_parts - v_discount;

  -- A split payment covers the balance; it is checked against the amount once the job is completed.
  v_pay_split := public.normalise_payment_split(
    p_job -> 'payment_split', case when p_complete then greatest(v_total - v_advance, 0) end, 'payment');
  if v_total - v_advance <= 0 then v_pay_split := null; end if;

  update public.jobs set
    parts_total    = v_parts,
    total          = v_total,
    payment_split  = v_pay_split,
    payment_method = coalesce(public.main_payment_method(v_pay_split), payment_method)
  where id = v_id;

  if p_complete then
    if v_advance > v_total then
      raise exception 'The advance (%) is more than the bill (%). Lower the advance to what is kept.', v_advance, v_total;
    end if;

    -- Same product may be on two lines (e.g. one paid, one under warranty).
    for v_need in
      select product_id, sum(quantity)::integer as qty
      from public.job_parts where job_id = v_id
      group by product_id
      order by product_id
    loop
      select * into v_product from public.products where id = v_need.product_id for update;
      if v_product.quantity < v_need.qty then
        raise exception 'Not enough stock for "%": % available, % needed',
          v_product.name, v_product.quantity, v_need.qty;
      end if;
      update public.products set quantity = quantity - v_need.qty where id = v_product.id;
      update public.job_parts set unit_cost = v_product.cost_price
        where job_id = v_id and product_id = v_product.id;
    end loop;

    select
      coalesce(sum(round(quantity * unit_cost, 2)) filter (where not is_warranty), 0),
      coalesce(sum(round(quantity * unit_cost, 2)) filter (where is_warranty), 0)
    into v_parts_cost, v_war_cost
    from public.job_parts where job_id = v_id;

    update public.jobs set
      status         = 'completed',
      completed_date = coalesce(nullif(p_job ->> 'completed_date', '')::date, v_today),
      parts_cost     = v_parts_cost,
      warranty_cost  = v_war_cost
    where id = v_id;
  end if;

  return v_id;
end $$;

grant execute on function public.save_job(jsonb, jsonb, boolean) to authenticated;
revoke execute on function public.save_job(jsonb, jsonb, boolean) from public, anon;

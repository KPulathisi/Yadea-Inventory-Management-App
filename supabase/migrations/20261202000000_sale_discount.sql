-- =====================================================================
-- Bill discount on sales (POS checkout).
-- sales.discount      = discount given on the whole bill (Rs.)
-- sale_items.discount = that line's share of the bill discount
-- line_total is quantity * unit_price - discount, so line totals still add
-- up to sales.total and every report keeps working.
-- Safe to re-run.
-- =====================================================================

alter table public.sales
  add column if not exists discount numeric(14,2) not null default 0 check (discount >= 0);
alter table public.sale_items
  add column if not exists discount numeric(14,2) not null default 0 check (discount >= 0);

-- create_sale: inserts the sale + items, deducts stock, snapshots cost.
-- p_sale  = {sale_date, customer_name, customer_phone, payment_method, note, discount}
-- p_items = [{product_id, quantity, unit_price, chassis_no, motor_no}, ...]
create or replace function public.create_sale(p_sale jsonb, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_sale_id  uuid;
  v_item     jsonb;
  v_product  public.products%rowtype;
  v_qty      integer;
  v_price    numeric(12,2);
  v_subtotal numeric(14,2) := 0;
  v_cost     numeric(14,2) := 0;
  v_discount numeric(14,2);
  v_left     numeric(14,2);
  v_share    numeric(14,2);
  v_line     record;
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'A sale needs at least one item';
  end if;

  v_discount := round(coalesce(nullif(p_sale ->> 'discount', '')::numeric, 0), 2);
  if v_discount < 0 then
    raise exception 'Discount cannot be negative';
  end if;

  insert into public.sales (sale_date, customer_name, customer_phone, payment_method, note)
  values (
    coalesce((p_sale ->> 'sale_date')::date, (now() at time zone 'Asia/Colombo')::date),
    nullif(trim(p_sale ->> 'customer_name'), ''),
    nullif(trim(p_sale ->> 'customer_phone'), ''),
    coalesce(nullif(p_sale ->> 'payment_method', ''), 'cash'),
    nullif(trim(p_sale ->> 'note'), '')
  )
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty   := (v_item ->> 'quantity')::integer;
    v_price := (v_item ->> 'unit_price')::numeric;

    if v_qty is null or v_qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;

    select * into v_product
    from public.products
    where id = (v_item ->> 'product_id')::uuid
    for update;

    if not found then
      raise exception 'Product not found';
    end if;
    if v_product.quantity < v_qty then
      raise exception 'Not enough stock for "%": % available, % requested',
        v_product.name, v_product.quantity, v_qty;
    end if;

    insert into public.sale_items
      (sale_id, product_id, quantity, unit_price, unit_cost, line_total, chassis_no, motor_no)
    values (
      v_sale_id, v_product.id, v_qty, v_price, v_product.cost_price,
      round(v_qty * v_price, 2),
      nullif(trim(v_item ->> 'chassis_no'), ''),
      nullif(trim(v_item ->> 'motor_no'), '')
    );

    update public.products set quantity = quantity - v_qty where id = v_product.id;

    v_subtotal := v_subtotal + round(v_qty * v_price, 2);
    v_cost     := v_cost     + round(v_qty * v_product.cost_price, 2);
  end loop;

  if v_discount > v_subtotal then
    raise exception 'Discount (%) cannot be more than the bill (%)', v_discount, v_subtotal;
  end if;

  -- Share the bill discount across the lines in proportion to their value.
  -- The biggest line goes last and takes the rounding remainder.
  if v_discount > 0 then
    v_left := v_discount;
    for v_line in
      select id, line_total,
             row_number() over (order by line_total, id) as n,
             count(*) over () as cnt
      from public.sale_items
      where sale_id = v_sale_id
      order by line_total, id
    loop
      if v_line.n = v_line.cnt then
        v_share := v_left;
      else
        v_share := least(round(v_line.line_total * v_discount / v_subtotal, 2), v_left);
      end if;
      update public.sale_items
        set discount = v_share, line_total = line_total - v_share
        where id = v_line.id;
      v_left := v_left - v_share;
    end loop;
  end if;

  update public.sales
    set total = v_subtotal - v_discount, total_cost = v_cost, discount = v_discount
    where id = v_sale_id;
  return v_sale_id;
end $$;

-- =====================================================================
-- Yadea Inventory - database schema
-- Applied automatically by the GitHub Actions deploy workflow
-- (supabase db push). Can also be pasted into Dashboard > SQL Editor.
-- Safe to re-run: tables use IF NOT EXISTS, functions use OR REPLACE.
-- After it runs once, add your login email to public.admins (see README).
-- =====================================================================


-- ---------------------------------------------------------------------
-- Admin allowlist. Only emails listed here can read or write any data,
-- even if someone manages to create an account.
-- ---------------------------------------------------------------------
create table if not exists public.admins (
  email text primary key
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ---------------------------------------------------------------------
-- Products (bikes, spare parts, accessories)
-- cost_price = weighted average purchase cost, maintained by purchases.
-- ---------------------------------------------------------------------
create table if not exists public.products (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  sku           text unique,
  category      text not null check (category in ('bike', 'spare_part', 'accessory')),
  model         text,
  color         text,
  list_price    numeric(12,2) not null default 0 check (list_price >= 0),
  discount_pct  numeric(5,2)  not null default 30 check (discount_pct >= 0 and discount_pct <= 100),
  cost_price    numeric(12,2) not null default 0 check (cost_price >= 0),
  selling_price numeric(12,2) not null default 0 check (selling_price >= 0),
  quantity      integer not null default 0 check (quantity >= 0),
  reorder_level integer not null default 0 check (reorder_level >= 0),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Purchases (stock in)
-- ---------------------------------------------------------------------
create table if not exists public.purchases (
  id            uuid primary key default gen_random_uuid(),
  purchase_date date not null default (now() at time zone 'Asia/Colombo')::date,
  supplier      text,
  invoice_no    text,
  note          text,
  total_cost    numeric(14,2) not null default 0,
  created_at    timestamptz not null default now()
);

create table if not exists public.purchase_items (
  id           uuid primary key default gen_random_uuid(),
  purchase_id  uuid not null references public.purchases(id) on delete cascade,
  product_id   uuid not null references public.products(id) on delete restrict,
  quantity     integer not null check (quantity > 0),
  list_price   numeric(12,2) not null check (list_price >= 0),
  discount_pct numeric(5,2)  not null check (discount_pct >= 0 and discount_pct <= 100),
  unit_cost    numeric(12,2) not null check (unit_cost >= 0),
  line_total   numeric(14,2) not null
);

-- ---------------------------------------------------------------------
-- Sales (stock out + revenue)
-- ---------------------------------------------------------------------
create table if not exists public.sales (
  id             uuid primary key default gen_random_uuid(),
  sale_date      date not null default (now() at time zone 'Asia/Colombo')::date,
  customer_name  text,
  customer_phone text,
  payment_method text not null default 'cash'
                 check (payment_method in ('cash', 'card', 'bank_transfer', 'cheque', 'other')),
  note           text,
  total          numeric(14,2) not null default 0,
  total_cost     numeric(14,2) not null default 0,
  created_at     timestamptz not null default now()
);

create table if not exists public.sale_items (
  id         uuid primary key default gen_random_uuid(),
  sale_id    uuid not null references public.sales(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  quantity   integer not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  unit_cost  numeric(12,2) not null check (unit_cost >= 0),
  line_total numeric(14,2) not null,
  chassis_no text,
  motor_no   text
);

-- ---------------------------------------------------------------------
-- Other income & expenses (manual entries)
-- ---------------------------------------------------------------------
create table if not exists public.transactions (
  id             uuid primary key default gen_random_uuid(),
  txn_date       date not null default (now() at time zone 'Asia/Colombo')::date,
  type           text not null check (type in ('income', 'expense')),
  category       text not null,
  amount         numeric(14,2) not null check (amount > 0),
  payment_method text not null default 'cash'
                 check (payment_method in ('cash', 'card', 'bank_transfer', 'cheque', 'other')),
  description    text,
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Indexes for date-range reports and joins
-- ---------------------------------------------------------------------
create index if not exists sales_date_idx          on public.sales (sale_date);
create index if not exists purchases_date_idx      on public.purchases (purchase_date);
create index if not exists transactions_date_idx   on public.transactions (txn_date);
create index if not exists sale_items_sale_idx     on public.sale_items (sale_id);
create index if not exists sale_items_product_idx  on public.sale_items (product_id);
create index if not exists purchase_items_pur_idx  on public.purchase_items (purchase_id);
create index if not exists purchase_items_prod_idx on public.purchase_items (product_id);
create index if not exists products_category_idx   on public.products (category);

-- ---------------------------------------------------------------------
-- Row level security: only admins can touch anything
-- ---------------------------------------------------------------------
alter table public.admins         enable row level security;
alter table public.products       enable row level security;
alter table public.purchases      enable row level security;
alter table public.purchase_items enable row level security;
alter table public.sales          enable row level security;
alter table public.sale_items     enable row level security;
alter table public.transactions   enable row level security;

do $$
declare t text;
begin
  foreach t in array array['products','purchases','purchase_items','sales','sale_items','transactions']
  loop
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format(
      'create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',
      t
    );
  end loop;
end $$;

drop policy if exists admins_read_self on public.admins;
create policy admins_read_self on public.admins
  for select to authenticated
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- keep updated_at fresh
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

-- =====================================================================
-- Atomic business operations (run as the caller, so RLS still applies)
-- =====================================================================

-- create_sale: inserts the sale + items, deducts stock, snapshots cost.
-- p_sale  = {sale_date, customer_name, customer_phone, payment_method, note}
-- p_items = [{product_id, quantity, unit_price, chassis_no, motor_no}, ...]
create or replace function public.create_sale(p_sale jsonb, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_sale_id uuid;
  v_item    jsonb;
  v_product public.products%rowtype;
  v_qty     integer;
  v_price   numeric(12,2);
  v_total   numeric(14,2) := 0;
  v_cost    numeric(14,2) := 0;
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'A sale needs at least one item';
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

    v_total := v_total + round(v_qty * v_price, 2);
    v_cost  := v_cost  + round(v_qty * v_product.cost_price, 2);
  end loop;

  update public.sales set total = v_total, total_cost = v_cost where id = v_sale_id;
  return v_sale_id;
end $$;

-- delete_sale: returns the stock and removes the sale.
create or replace function public.delete_sale(p_sale_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare v_item record;
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;

  for v_item in select product_id, quantity from public.sale_items where sale_id = p_sale_id
  loop
    update public.products set quantity = quantity + v_item.quantity where id = v_item.product_id;
  end loop;

  delete from public.sales where id = p_sale_id;
end $$;

-- create_purchase: inserts purchase + items, adds stock and updates the
-- weighted average cost. unit_cost = list_price * (1 - discount_pct/100).
-- p_purchase = {purchase_date, supplier, invoice_no, note}
-- p_items    = [{product_id, quantity, list_price, discount_pct}, ...]
create or replace function public.create_purchase(p_purchase jsonb, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id       uuid;
  v_item     jsonb;
  v_product  public.products%rowtype;
  v_qty      integer;
  v_list     numeric(12,2);
  v_disc     numeric(5,2);
  v_unit     numeric(12,2);
  v_total    numeric(14,2) := 0;
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'A purchase needs at least one item';
  end if;

  insert into public.purchases (purchase_date, supplier, invoice_no, note)
  values (
    coalesce((p_purchase ->> 'purchase_date')::date, (now() at time zone 'Asia/Colombo')::date),
    nullif(trim(p_purchase ->> 'supplier'), ''),
    nullif(trim(p_purchase ->> 'invoice_no'), ''),
    nullif(trim(p_purchase ->> 'note'), '')
  )
  returning id into v_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty  := (v_item ->> 'quantity')::integer;
    v_list := (v_item ->> 'list_price')::numeric;
    v_disc := coalesce((v_item ->> 'discount_pct')::numeric, 30);

    if v_qty is null or v_qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;
    if v_disc < 0 or v_disc > 100 then
      raise exception 'Discount must be between 0 and 100';
    end if;

    v_unit := round(v_list * (1 - v_disc / 100), 2);

    select * into v_product
    from public.products
    where id = (v_item ->> 'product_id')::uuid
    for update;

    if not found then
      raise exception 'Product not found';
    end if;

    insert into public.purchase_items
      (purchase_id, product_id, quantity, list_price, discount_pct, unit_cost, line_total)
    values (v_id, v_product.id, v_qty, v_list, v_disc, v_unit, round(v_qty * v_unit, 2));

    update public.products
    set quantity   = quantity + v_qty,
        list_price = v_list,
        cost_price = round(
          (v_product.quantity * v_product.cost_price + v_qty * v_unit)
          / (v_product.quantity + v_qty), 2)
    where id = v_product.id;

    v_total := v_total + round(v_qty * v_unit, 2);
  end loop;

  update public.purchases set total_cost = v_total where id = v_id;
  return v_id;
end $$;

-- delete_purchase: removes the stock that purchase added (fails if it has
-- already been sold) and reverses its effect on the average cost.
create or replace function public.delete_purchase(p_purchase_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_item    record;
  v_product public.products%rowtype;
  v_rest    integer;
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;

  for v_item in
    select product_id, quantity, unit_cost from public.purchase_items where purchase_id = p_purchase_id
  loop
    select * into v_product from public.products where id = v_item.product_id for update;
    v_rest := v_product.quantity - v_item.quantity;
    if v_rest < 0 then
      raise exception 'Cannot delete: stock of "%" from this purchase has already been sold', v_product.name;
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

  delete from public.purchases where id = p_purchase_id;
end $$;

grant execute on function public.create_sale(jsonb, jsonb)     to authenticated;
grant execute on function public.delete_sale(uuid)             to authenticated;
grant execute on function public.create_purchase(jsonb, jsonb) to authenticated;
grant execute on function public.delete_purchase(uuid)         to authenticated;
revoke execute on function public.create_sale(jsonb, jsonb)     from public, anon;
revoke execute on function public.delete_sale(uuid)             from public, anon;
revoke execute on function public.create_purchase(jsonb, jsonb) from public, anon;
revoke execute on function public.delete_purchase(uuid)         from public, anon;

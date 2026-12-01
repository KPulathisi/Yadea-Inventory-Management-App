// Database tests: applies every migration to an in-memory Postgres (PGlite),
// with small stubs for Supabase's auth schema and roles, then checks stock
// logic, costing and that non-admins / anonymous users cannot read anything.
// Run: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "supabase/migrations";
const migration = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(join(dir, f), "utf8"))
  .join(";\n");
const db = new PGlite();

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) failures++;
};
const expectError = async (sql, pattern, msg) => {
  try {
    await db.exec(sql);
    ok(false, `${msg} (no error raised)`);
  } catch (e) {
    ok(pattern.test(e.message), `${msg} -> "${e.message}"`);
  }
};

// --- Minimal Supabase environment stubs -------------------------------
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
  $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.jwt() to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`);

await db.exec(migration);
ok(true, "migration applied");
await db.exec(migration);
ok(true, "migration is re-runnable");

const [imgCol] = (await db.query(
  `select data_type from information_schema.columns where table_schema='public' and table_name='products' and column_name='image_path'`,
)).rows;
ok(imgCol?.data_type === "text", "products.image_path column exists (storage setup skipped outside Supabase)");

await db.exec(`insert into public.admins(email) values ('owner@shop.lk')`);

const asUser = async (email, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claims', '{"email":"${email}"}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
  }
};
const q = async (sql) => (await db.query(sql)).rows;

// --- Admin flow --------------------------------------------------------
await asUser("owner@shop.lk", async () => {
  const [bike] = await q(`insert into products(name, category, list_price, selling_price, quantity, cost_price)
    values ('Yadea G5', 'bike', 500000, 500000, 0, 0) returning id`);
  const [pad] = await q(`insert into products(name, category, sku, list_price, selling_price, quantity, cost_price)
    values ('Brake pad', 'spare_part', 'BP-1', 2000, 2000, 10, 1400) returning id`);
  const [d] = await q(`select discount_pct from products where id='${pad.id}'`);
  ok(Number(d.discount_pct) === 30, "default discount is 30%");

  // Purchase: 2 bikes at 30% (default), 10 pads at 25%
  const [{ create_purchase: pid }] = await q(`select create_purchase(
    '{"purchase_date":"2026-11-30","supplier":"Yadea Lanka","invoice_no":"INV-1"}',
    '[{"product_id":"${bike.id}","quantity":2,"list_price":500000},
      {"product_id":"${pad.id}","quantity":10,"list_price":2000,"discount_pct":25}]')`);
  const [p] = await q(`select total_cost from purchases where id='${pid}'`);
  ok(Number(p.total_cost) === 2 * 350000 + 10 * 1500, `purchase total = ${p.total_cost} (expect 715000)`);
  const [b1] = await q(`select quantity, cost_price from products where id='${bike.id}'`);
  ok(b1.quantity === 2 && Number(b1.cost_price) === 350000, `bike stock 2 @ 350000 -> ${b1.quantity} @ ${b1.cost_price}`);
  const [p1] = await q(`select quantity, cost_price from products where id='${pad.id}'`);
  ok(p1.quantity === 20 && Number(p1.cost_price) === 1450, `pad weighted avg (10@1400 + 10@1500) = 1450 -> ${p1.cost_price}`);

  // Sale
  const [{ create_sale: sid }] = await q(`select create_sale(
    '{"sale_date":"2026-11-30","customer_name":"Kamal","payment_method":"cash"}',
    '[{"product_id":"${bike.id}","quantity":1,"unit_price":480000,"chassis_no":"CH123","motor_no":"MO456"},
      {"product_id":"${pad.id}","quantity":3,"unit_price":2000}]')`);
  const [s] = await q(`select total, total_cost from sales where id='${sid}'`);
  ok(Number(s.total) === 486000, `sale total = ${s.total} (expect 486000)`);
  ok(Number(s.total_cost) === 350000 + 3 * 1450, `sale cost = ${s.total_cost} (expect 354350)`);
  const [b2] = await q(`select quantity from products where id='${bike.id}'`);
  ok(b2.quantity === 1, `bike stock after sale = ${b2.quantity}`);
  const [it] = await q(`select chassis_no, motor_no from sale_items where sale_id='${sid}' and chassis_no is not null`);
  ok(it.chassis_no === "CH123" && it.motor_no === "MO456", "chassis/motor numbers stored");

  // Overselling is blocked and rolls back the whole sale
  const before = (await q(`select count(*)::int n from sales`))[0].n;
  await expectError(
    `select create_sale('{"sale_date":"2026-11-30"}', '[{"product_id":"${pad.id}","quantity":1,"unit_price":1},{"product_id":"${bike.id}","quantity":5,"unit_price":1}]')`,
    /Not enough stock/,
    "overselling raises",
  );
  const after = (await q(`select count(*)::int n from sales`))[0].n;
  const [p2] = await q(`select quantity from products where id='${pad.id}'`);
  ok(before === after && p2.quantity === 17, `failed sale fully rolled back (sales ${after}, pad stock ${p2.quantity})`);

  await expectError(`select create_sale('{}', '[]')`, /at least one item/, "empty sale rejected");

  // Deleting a purchase whose stock was sold is blocked
  await expectError(`select delete_purchase('${pid}')`, /already been sold/, "delete purchase with sold stock blocked");

  // Delete sale returns stock
  await q(`select delete_sale('${sid}')`);
  const [b3] = await q(`select quantity from products where id='${bike.id}'`);
  const [p3] = await q(`select quantity from products where id='${pad.id}'`);
  ok(b3.quantity === 2 && p3.quantity === 20, `delete sale restores stock (bike ${b3.quantity}, pad ${p3.quantity})`);

  // Bill discount is shared across the lines; line totals still add up to the sale total
  const [{ create_sale: dsid }] = await q(`select create_sale(
    '{"sale_date":"2026-11-30","payment_method":"cash","discount":1000}',
    '[{"product_id":"${bike.id}","quantity":1,"unit_price":480000},
      {"product_id":"${pad.id}","quantity":3,"unit_price":2000}]')`);
  const [ds] = await q(`select total, discount from sales where id='${dsid}'`);
  ok(Number(ds.total) === 485000 && Number(ds.discount) === 1000, `discounted sale total = ${ds.total}, discount ${ds.discount}`);
  const [dl] = await q(`select sum(line_total) lt, sum(discount) d from sale_items where sale_id='${dsid}'`);
  ok(Number(dl.lt) === 485000 && Number(dl.d) === 1000, `line totals ${dl.lt} / line discounts ${dl.d} match the bill`);
  const [padLine] = await q(`select discount, line_total from sale_items where sale_id='${dsid}' and product_id='${pad.id}'`);
  ok(Number(padLine.discount) === 12.35 && Number(padLine.line_total) === 5987.65, `pad line gets its share (${padLine.discount})`);
  await expectError(
    `select create_sale('{"discount":5000}', '[{"product_id":"${pad.id}","quantity":1,"unit_price":2000}]')`,
    /cannot be more than the bill/,
    "discount above the bill rejected",
  );
  await expectError(
    `select create_sale('{"discount":-1}', '[{"product_id":"${pad.id}","quantity":1,"unit_price":2000}]')`,
    /cannot be negative/,
    "negative discount rejected",
  );
  const [p5] = await q(`select quantity from products where id='${pad.id}'`);
  ok(p5.quantity === 17, `rejected discounted sales rolled back (pad stock ${p5.quantity})`);
  await q(`select delete_sale('${dsid}')`);

  // Now purchase can be deleted and the average cost reverts
  await q(`select delete_purchase('${pid}')`);
  const [b4] = await q(`select quantity, cost_price from products where id='${bike.id}'`);
  const [p4] = await q(`select quantity, cost_price from products where id='${pad.id}'`);
  ok(b4.quantity === 0, `bike stock back to 0 -> ${b4.quantity}`);
  ok(p4.quantity === 10 && Number(p4.cost_price) === 1400, `pad back to 10 @ 1400 -> ${p4.quantity} @ ${p4.cost_price}`);

  // Product with history can't be deleted
  await q(`select create_sale('{"sale_date":"2026-11-29"}', '[{"product_id":"${pad.id}","quantity":1,"unit_price":2000}]')`);
  await expectError(`delete from products where id='${pad.id}'`, /foreign key/, "product with sales cannot be deleted");

  await q(`insert into transactions(txn_date, type, category, amount) values ('2026-11-30','expense','Rent',50000)`);
  await expectError(`insert into transactions(txn_date, type, category, amount) values ('2026-11-30','expense','Rent',-5)`, /check/, "negative amount rejected");
});

// --- Non-admin authenticated user sees nothing, can't write ------------
await asUser("stranger@gmail.com", async () => {
  ok((await q(`select * from products`)).length === 0, "non-admin reads 0 products");
  ok((await q(`select * from sales`)).length === 0, "non-admin reads 0 sales");
  ok((await q(`select * from transactions`)).length === 0, "non-admin reads 0 transactions");
  ok((await q(`select * from admins`)).length === 0, "non-admin cannot list admins");
  await expectError(`insert into products(name, category) values ('x','bike')`, /row-level security/, "non-admin insert blocked");
  await expectError(`select create_sale('{}', '[{"product_id":"00000000-0000-0000-0000-000000000000","quantity":1,"unit_price":1}]')`, /Not authorized/, "non-admin RPC blocked");
});

// --- Anonymous (public link, no login) ---------------------------------
await db.exec(`set role anon`);
ok((await q(`select * from products`)).length === 0, "anon reads 0 products");
ok((await q(`select * from sales`)).length === 0, "anon reads 0 sales");
await expectError(`select create_sale('{}', '[]')`, /permission denied/, "anon cannot execute create_sale");
await expectError(`select delete_sale('00000000-0000-0000-0000-000000000000')`, /permission denied/, "anon cannot execute delete_sale");
await db.exec(`reset role`);

// Email match is case-insensitive
await asUser("OWNER@SHOP.LK", async () => {
  ok((await q(`select * from products`)).length === 2, "admin email match is case-insensitive");
});

// --- Admin management (main admin = ADMIN_EMAIL, set by the deploy workflow) ---
await db.exec(`insert into public.admins(email) values ('Mixed@Shop.LK')`);
ok((await q(`select email from admins where email = 'mixed@shop.lk'`)).length === 1, "admin emails are stored in lower case");

await asUser("owner@shop.lk", async () => {
  ok((await q(`select public.is_owner() o`))[0].o === false, "no main admin before set_main_admin");
  await expectError(`select public.set_main_admin('owner@shop.lk')`, /permission denied/, "app users cannot call set_main_admin");
});

await db.exec(`select public.set_main_admin(' Owner@Shop.lk ')`);
ok((await q(`select email from admins where is_owner`)).map((r) => r.email).join() === "owner@shop.lk", "set_main_admin marks the main admin");

await asUser("owner@shop.lk", async () => {
  ok((await q(`select public.is_owner() o`))[0].o === true, "main admin: is_owner() is true");
  ok((await q(`select * from admins`)).length === 2, "main admin can list every admin");
  await q(`insert into admins(email) values ('Helper@Shop.lk')`);
  ok((await q(`select * from admins where email = 'helper@shop.lk'`)).length === 1, "main admin can add an admin");
  await expectError(`insert into admins(email, is_owner) values ('second@shop.lk', true)`, /row-level security/, "main admin cannot create another main admin");
  ok((await q(`delete from admins where email = 'owner@shop.lk' returning email`)).length === 0, "main admin row cannot be deleted from the app");
  ok((await q(`update admins set is_owner = true where email = 'helper@shop.lk' returning email`)).length === 0, "admins rows cannot be updated from the app");
  ok((await q(`delete from admins where email = 'mixed@shop.lk' returning email`)).length === 1, "main admin can remove an admin");
});

await asUser("helper@shop.lk", async () => {
  ok((await q(`select public.is_owner() o`))[0].o === false, "other admin: is_owner() is false");
  ok((await q(`select * from products`)).length === 2, "other admin still has full data access");
  ok((await q(`select email from admins`)).map((r) => r.email).join() === "helper@shop.lk", "other admin sees only their own admins row");
  await expectError(`insert into admins(email) values ('friend@shop.lk')`, /row-level security/, "other admin cannot add admins");
  ok((await q(`delete from admins where email = 'owner@shop.lk' returning email`)).length === 0, "other admin cannot remove admins");
});

// Changing ADMIN_EMAIL moves the main admin flag; the old one stays a normal admin
await db.exec(`select public.set_main_admin('helper@shop.lk')`);
const owners = await q(`select email from admins where is_owner`);
ok(owners.length === 1 && owners[0].email === "helper@shop.lk", "set_main_admin moves the flag to the new email");
ok((await q(`select * from admins where email = 'owner@shop.lk'`)).length === 1, "previous main admin keeps normal admin access");
await db.exec(`select public.set_main_admin('owner@shop.lk')`);

console.log(failures === 0 ? "\nALL TESTS PASSED" : `\n${failures} FAILURE(S)`);
process.exit(failures ? 1 : 0);

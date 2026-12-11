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
  // Settings defaults
  const services = await q(`select code, price from service_types order by sort`);
  const svc = services.map((r) => `${r.code}:${Number(r.price)}`).join();
  ok(svc === "free:0,body:1000,full:2800", `default service prices ${svc}`);
  const [st] = await q(`select purchase_discount_pct from settings`);
  ok(Number(st.purchase_discount_pct) === 20, "default purchase discount is 20%");
  await q(`insert into bike_models(name) values ('Yadea G5')`);
  await expectError(`insert into bike_models(name) values (' yadea g5 ')`, /duplicate key/, "bike model names are unique (case-insensitive)");
  await expectError(`insert into products(name, category) values ('Bike', 'bike')`, /check/, "bikes are no longer a product category");

  const [tyre] = await q(`insert into products(name, category, list_price, selling_price, quantity, cost_price)
    values ('Rear tyre', 'spare_part', 6000, 6000, 0, 0) returning id`);
  const [pad] = await q(`insert into products(name, category, sku, list_price, selling_price, quantity, cost_price)
    values ('Brake pad', 'spare_part', 'BP-1', 2000, 2000, 10, 1400) returning id`);
  const [d] = await q(`select discount_pct from products where id='${pad.id}'`);
  ok(Number(d.discount_pct) === 20, "new products default to a 20% discount");

  // Purchase: 2 tyres at the default discount (from Settings), 10 pads at 25%
  await q(`update settings set purchase_discount_pct = 30`);
  const [{ create_purchase: pid }] = await q(`select create_purchase(
    '{"purchase_date":"2026-11-30","supplier":"Yadea Lanka","invoice_no":"INV-1"}',
    '[{"product_id":"${tyre.id}","quantity":2,"list_price":6000},
      {"product_id":"${pad.id}","quantity":10,"list_price":2000,"discount_pct":25}]')`);
  await q(`update settings set purchase_discount_pct = 20`);
  const [p] = await q(`select total_cost from purchases where id='${pid}'`);
  ok(Number(p.total_cost) === 2 * 4200 + 10 * 1500, `purchase uses the Settings discount: total ${p.total_cost} (expect 23400)`);
  const [p1] = await q(`select quantity, cost_price from products where id='${pad.id}'`);
  ok(p1.quantity === 20 && Number(p1.cost_price) === 1450, `pad weighted avg (10@1400 + 10@1500) = 1450 -> ${p1.cost_price}`);

  // Full service + repair + parts, completed straight away
  const [{ save_job: j1 }] = await q(`select save_job(
    '{"job_date":"2026-11-30","customer_name":"Kamal","vehicle_no":" bcd-1234 ","bike_model":"Yadea G5","mileage":"5400",
      "service_code":"full","repair_description":"Brake job","repair_fee":1500,"discount":300,"payment_method":"card",
      "completed_date":"2026-11-30"}',
    '[{"product_id":"${pad.id}","quantity":2,"unit_price":2000}]', true)`);
  const [job1] = await q(`select * from jobs where id='${j1}'`);
  ok(job1.status === "completed" && job1.vehicle_no === "BCD-1234", `job completed, vehicle no normalised (${job1.vehicle_no})`);
  ok(Number(job1.service_fee) === 2800, `service fee comes from Settings (${job1.service_fee})`);
  ok(Number(job1.total) === 2800 + 1500 + 4000 - 300, `job total = ${job1.total} (expect 8000)`);
  ok(Number(job1.parts_cost) === 2900 && Number(job1.warranty_cost) === 0, `parts cost ${job1.parts_cost} (expect 2900)`);
  const [p2] = await q(`select quantity from products where id='${pad.id}'`);
  ok(p2.quantity === 18, `completing deducts stock (pad ${p2.quantity})`);
  await expectError(`select save_job('{"id":"${j1}","service_code":"body"}', '[]')`, /already completed/, "completed job cannot be edited");

  // Free service alone: total 0, still counted
  const [{ save_job: j2 }] = await q(`select save_job('{"service_code":"free","vehicle_no":"ABC-1"}', '[]', true)`);
  const [job2] = await q(`select total, service_code, status from jobs where id='${j2}'`);
  ok(Number(job2.total) === 0 && job2.service_code === "free" && job2.status === "completed", "free service job is completed at Rs. 0");

  // Warranty: part is free to the customer, its cost is recorded
  const [{ save_job: j3 }] = await q(`select save_job('{"repair_description":"Warranty brake"}',
    '[{"product_id":"${pad.id}","quantity":1,"unit_price":2000,"is_warranty":true},
      {"product_id":"${pad.id}","quantity":1,"unit_price":2000}]', true)`);
  const [job3] = await q(`select total, parts_total, parts_cost, warranty_cost from jobs where id='${j3}'`);
  ok(Number(job3.parts_total) === 2000 && Number(job3.total) === 2000, `warranty line is free (parts total ${job3.parts_total})`);
  ok(Number(job3.warranty_cost) === 1450 && Number(job3.parts_cost) === 1450, `warranty cost ${job3.warranty_cost}, parts cost ${job3.parts_cost}`);
  const [p3] = await q(`select quantity from products where id='${pad.id}'`);
  ok(p3.quantity === 16, `warranty and paid lines of the same part both deduct stock (pad ${p3.quantity})`);

  // Out of stock: open job with an advance, waits for the part
  const [{ save_job: j4 }] = await q(`select save_job(
    '{"customer_name":"Nimal","repair_description":"Puncture, new tyre","repair_fee":500,"advance":3000,"advance_method":"cash"}',
    '[{"product_id":"${tyre.id}","quantity":3,"unit_price":6000}]')`);
  const [job4] = await q(`select status, advance, advance_date is not null as dated, total from jobs where id='${j4}'`);
  ok(job4.status === "open" && Number(job4.advance) === 3000 && job4.dated, "open job keeps the advance");
  ok(Number(job4.total) === 18500, `open job total ${job4.total}`);
  await q(`update jobs set advance_date = '2026-11-01' where id='${j4}'`);
  await q(`select save_job('{"id":"${j4}","customer_name":"Nimal","repair_description":"Puncture, new tyre","repair_fee":500,"advance":3000}',
    '[{"product_id":"${tyre.id}","quantity":3,"unit_price":6000}]')`);
  const [job4s] = await q(`select advance_date::text d, advance_method m from jobs where id='${j4}'`);
  ok(job4s.d === "2026-11-01" && job4s.m === "cash", `re-saving keeps the advance date (${job4s.d})`);
  await expectError(
    `select save_job('{"id":"${j4}","repair_description":"Puncture, new tyre","repair_fee":500,"advance":3000}',
      '[{"product_id":"${tyre.id}","quantity":3,"unit_price":6000}]', true)`,
    /Not enough stock/,
    "cannot complete while parts are missing",
  );
  const [stillOpen] = await q(`select status, (select count(*)::int from job_parts where job_id='${j4}') n from jobs where id='${j4}'`);
  ok(stillOpen.status === "open" && stillOpen.n === 1, "failed completion rolls back (job still open with its part)");
  await expectError(`select save_job('{"id":"${j4}","advance":99999,"repair_fee":1}', '[]', true)`, /advance/, "advance above the bill rejected on completion");

  // Part arrives (purchase), then the job is completed
  await q(`select create_purchase('{}', '[{"product_id":"${tyre.id}","quantity":1,"list_price":6000}]')`);
  await q(`select save_job('{"id":"${j4}","customer_name":"Nimal","repair_description":"Puncture, new tyre","repair_fee":500,
    "advance":3000,"advance_method":"cash","payment_method":"cash"}',
    '[{"product_id":"${tyre.id}","quantity":3,"unit_price":6000}]', true)`);
  const [job4b] = await q(`select status from jobs where id='${j4}'`);
  const [t1] = await q(`select quantity from products where id='${tyre.id}'`);
  ok(job4b.status === "completed" && t1.quantity === 0, `job completed after stock in (tyre ${t1.quantity})`);

  // Split payments: advance and balance paid with more than one method
  await expectError(
    `select save_job('{"repair_fee":5000,"advance":1000,"advance_split":[{"method":"cash","amount":600},{"method":"card","amount":300}]}', '[]')`,
    /advance split adds up to 900/,
    "advance split must add up to the advance",
  );
  const [{ save_job: j5 }] = await q(`select save_job(
    '{"repair_description":"Split test","repair_fee":5000,"advance":1000,
      "advance_split":[{"method":"cash","amount":400},{"method":"bank_transfer","amount":600}]}', '[]')`);
  await expectError(
    `select save_job('{"id":"${j5}","repair_description":"Split test","repair_fee":5000,"advance":1000,
      "advance_split":[{"method":"cash","amount":400},{"method":"bank_transfer","amount":600}],
      "payment_split":[{"method":"cash","amount":1000},{"method":"card","amount":1000}]}', '[]', true)`,
    /payment split adds up to 2000/,
    "payment split must add up to the balance on completion",
  );
  await q(`select save_job('{"id":"${j5}","repair_description":"Split test","repair_fee":5000,"advance":1000,
      "advance_split":[{"method":"cash","amount":400},{"method":"bank_transfer","amount":600}],
      "payment_split":[{"method":"cash","amount":1500},{"method":"card","amount":2500}]}', '[]', true)`);
  const [job5] = await q(`select status, advance_method, advance_split, payment_method, payment_split from jobs where id='${j5}'`);
  ok(job5.status === "completed", "job with split payments completes");
  ok(job5.advance_method === "bank_transfer" && job5.advance_split.length === 2, `advance split saved (main ${job5.advance_method})`);
  ok(job5.payment_method === "card" && job5.payment_split[0].method === "card" && Number(job5.payment_split[1].amount) === 1500,
    `payment split saved, biggest part first (main ${job5.payment_method})`);
  const [{ save_job: j6 }] = await q(`select save_job('{"repair_fee":100,"payment_split":[{"method":"cash","amount":100}]}', '[]', true)`);
  const [job6] = await q(`select payment_method, payment_split from jobs where id='${j6}'`);
  ok(job6.payment_split === null && job6.payment_method === "cash", "a one-method split is stored as a plain payment");
  await q(`delete from jobs where id in ('${j5}', '${j6}')`);

  // Reopen returns the stock and clears costs; delete returns it too
  await q(`select reopen_job('${j1}')`);
  const [r1] = await q(`select status, completed_date, parts_cost from jobs where id='${j1}'`);
  const [p4] = await q(`select quantity from products where id='${pad.id}'`);
  ok(r1.status === "open" && r1.completed_date === null && Number(r1.parts_cost) === 0, "reopened job is open again");
  ok(p4.quantity === 18, `reopen returns stock (pad ${p4.quantity})`);
  await q(`select delete_job('${j3}')`);
  const [p5] = await q(`select quantity from products where id='${pad.id}'`);
  ok(p5.quantity === 20, `deleting a completed job returns stock (pad ${p5.quantity})`);

  await expectError(`select save_job('{}', '[]')`, /Add a service, a repair or a part/, "empty job rejected");

  // Advance-only job: saved open before the bill is known, then completed with the full bill
  await expectError(`select save_job('{"advance":2000}', '[]')`, /customer name and phone/, "advance-only job needs name and phone");
  await expectError(`select save_job('{"advance":2000,"customer_name":"Nimal","customer_phone":"0771234567"}', '[]', true)`,
    /Add a service, a repair or a part/, "advance-only job cannot be completed without work");
  const [{ save_job: ja }] = await q(`select save_job('{"advance":2000,"advance_date":"2026-12-01","customer_name":"Nimal","customer_phone":"0771234567"}', '[]')`);
  const [jaOpen] = await q(`select status, total, advance, advance_date::text as advance_date from jobs where id='${ja}'`);
  ok(jaOpen.status === "open" && Number(jaOpen.total) === 0 && Number(jaOpen.advance) === 2000 && jaOpen.advance_date === "2026-12-01",
    "advance-only job saved as open with no bill");
  await q(`select save_job('{"id":"${ja}","repair_fee":10000,"advance":2000,"customer_name":"Nimal","customer_phone":"0771234567"}', '[]', true)`);
  const [jaDone] = await q(`select status, total, advance, advance_date::text as advance_date from jobs where id='${ja}'`);
  ok(jaDone.status === "completed" && Number(jaDone.total) === 10000 && Number(jaDone.total) - Number(jaDone.advance) === 8000
    && jaDone.advance_date === "2026-12-01", "advance-only job completed: bill 10000, advance kept with its date, 8000 to collect");
  await q(`delete from jobs where id='${ja}'`);
  await expectError(`select save_job('{"service_code":"gold"}', '[]')`, /Unknown service/, "unknown service rejected");
  await expectError(`select save_job('{"repair_fee":100,"discount":500}', '[]')`, /cannot be more than the bill/, "discount above the bill rejected");
  await expectError(`select save_job('{"repair_fee":-1}', '[]')`, /cannot be negative/, "negative repair fee rejected");

  // Deleting a purchase whose stock was used is blocked
  await expectError(`select delete_purchase('${pid}')`, /already been used on jobs/, "delete purchase with used stock blocked");

  // A normal purchase is received and paid in full (cash) on its date
  const [pp] = await q(`select status, received_date::text received_date, (select sum(amount) from purchase_payments where purchase_id='${pid}') paid,
    (select string_agg(method, ',') from purchase_payments where purchase_id='${pid}') m from purchases where id='${pid}'`);
  ok(pp.status === "received" && pp.received_date === "2026-11-30" && Number(pp.paid) === 23400 && pp.m === "cash",
    `normal purchase: received on its date, paid 23400 in cash (${pp.status}, ${pp.paid}, ${pp.m})`);

  // Advance only: stock comes later
  const [padBefore] = await q(`select quantity, cost_price from products where id='${pad.id}'`);
  const [{ create_purchase: po }] = await q(`select create_purchase(
    '{"purchase_date":"2026-12-02","supplier":"Yadea Lanka","receive":false,"paid":5000,
      "paid_split":[{"method":"cash","amount":3000},{"method":"bank_transfer","amount":2000}]}',
    '[{"product_id":"${pad.id}","quantity":10,"list_price":2000,"discount_pct":20}]')`);
  const [o1] = await q(`select status, received_date, total_cost from purchases where id='${po}'`);
  const [padOrdered] = await q(`select quantity from products where id='${pad.id}'`);
  ok(o1.status === "ordered" && o1.received_date === null && Number(o1.total_cost) === 16000 && padOrdered.quantity === padBefore.quantity,
    `advance-only purchase is ordered, total 16000, no stock added (pad ${padOrdered.quantity})`);
  const [adv] = await q(`select amount, method, split from purchase_payments where purchase_id='${po}'`);
  ok(Number(adv.amount) === 5000 && adv.method === "cash" && adv.split.length === 2, "advance saved with its split");

  await expectError(`select add_purchase_payment('${po}', '{"amount":20000}')`, /more than what is still owed/, "payment above the balance rejected");
  await expectError(`select add_purchase_payment('${po}', '{"amount":0}')`, /more than zero/, "zero payment rejected");
  await expectError(`select create_purchase('{"receive":false,"paid":99999}', '[{"product_id":"${pad.id}","quantity":1,"list_price":100}]')`,
    /more than the purchase total/, "advance above the total rejected");
  await q(`select add_purchase_payment('${po}', '{"pay_date":"2026-12-05","amount":6000,"method":"cheque"}')`);

  await expectError(`select receive_purchase('${po}', '2026-12-01')`, /before the purchase date/, "received date before purchase date rejected");
  await q(`select receive_purchase('${po}', '2026-12-06')`);
  const [o2] = await q(`select status, received_date::text received_date from purchases where id='${po}'`);
  const [padAfter] = await q(`select quantity, cost_price from products where id='${pad.id}'`);
  const expectCost = Math.round(((padBefore.quantity * Number(padBefore.cost_price) + 10 * 1600) / (padBefore.quantity + 10)) * 100) / 100;
  ok(o2.status === "received" && o2.received_date === "2026-12-06" && padAfter.quantity === padBefore.quantity + 10
    && Number(padAfter.cost_price) === expectCost,
    `receiving adds stock and updates avg cost (pad ${padAfter.quantity} @ ${padAfter.cost_price}, expect ${expectCost})`);
  await expectError(`select receive_purchase('${po}')`, /already received/, "stock cannot be received twice");

  // The rest is paid after the stock came in
  await q(`select add_purchase_payment('${po}', '{"pay_date":"2026-12-10","amount":5000}')`);
  const [o3] = await q(`select sum(amount) s, count(*)::int n from purchase_payments where purchase_id='${po}'`);
  ok(Number(o3.s) === 16000 && o3.n === 3, `paid in three parts, fully paid (${o3.s})`);
  await expectError(`select add_purchase_payment('${po}', '{"amount":1}')`, /more than what is still owed/, "no payment once fully paid");
  const [lastPay] = await q(`select id from purchase_payments where purchase_id='${po}' and pay_date='2026-12-10'`);
  await q(`select delete_purchase_payment('${lastPay.id}')`);
  ok((await q(`select * from purchase_payments where purchase_id='${po}'`)).length === 2, "a payment can be deleted");

  // Deleting an ordered purchase removes it and its payments, no stock change
  const [{ create_purchase: po2 }] = await q(`select create_purchase('{"receive":false,"paid":1000}',
    '[{"product_id":"${pad.id}","quantity":5,"list_price":2000}]')`);
  const [padQ] = await q(`select quantity from products where id='${pad.id}'`);
  await q(`select delete_purchase('${po2}')`);
  const [padQ2] = await q(`select quantity from products where id='${pad.id}'`);
  ok(padQ.quantity === padQ2.quantity && (await q(`select * from purchase_payments where purchase_id='${po2}'`)).length === 0,
    "deleting an ordered purchase leaves stock alone and removes its payments");
  await q(`select delete_purchase('${po}')`);

  // Product with history can't be deleted
  await expectError(`delete from products where id='${tyre.id}'`, /foreign key/, "product used on jobs cannot be deleted");

  await q(`insert into transactions(txn_date, type, category, amount) values ('2026-11-30','expense','Rent',50000)`);
  await expectError(`insert into transactions(txn_date, type, category, amount) values ('2026-11-30','expense','Rent',-5)`, /check/, "negative amount rejected");

  await q(`insert into bank_deposits(deposit_date, deposit_time, amount, note) values ('2026-12-01','15:30',20000,'BOC')`);
  ok((await q(`select * from bank_deposits`)).length === 1, "admin adds a bank deposit");
  await expectError(`insert into bank_deposits(amount) values (0)`, /check/, "zero bank deposit rejected");
});

// --- Non-admin authenticated user sees nothing, can't write ------------
await asUser("stranger@gmail.com", async () => {
  ok((await q(`select * from products`)).length === 0, "non-admin reads 0 products");
  ok((await q(`select * from jobs`)).length === 0, "non-admin reads 0 jobs");
  ok((await q(`select * from service_types`)).length === 0, "non-admin reads 0 service prices");
  ok((await q(`select * from transactions`)).length === 0, "non-admin reads 0 transactions");
  ok((await q(`select * from bank_deposits`)).length === 0, "non-admin reads 0 bank deposits");
  ok((await q(`select * from admins`)).length === 0, "non-admin cannot list admins");
  ok((await q(`update service_types set price = 0 returning code`)).length === 0, "non-admin cannot change service prices");
  await expectError(`insert into products(name, category) values ('x','spare_part')`, /row-level security/, "non-admin insert blocked");
  await expectError(`select save_job('{"service_code":"free"}', '[]', true)`, /Not authorized/, "non-admin RPC blocked");
});

// --- Anonymous (public link, no login) ---------------------------------
await db.exec(`set role anon`);
ok((await q(`select * from products`)).length === 0, "anon reads 0 products");
ok((await q(`select * from jobs`)).length === 0, "anon reads 0 jobs");
await expectError(`select save_job('{}', '[]')`, /permission denied/, "anon cannot execute save_job");
await expectError(`select delete_job('00000000-0000-0000-0000-000000000000')`, /permission denied/, "anon cannot execute delete_job");
await expectError(`select reopen_job('00000000-0000-0000-0000-000000000000')`, /permission denied/, "anon cannot execute reopen_job");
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
  await expectError(`update admins set is_owner = true where email = 'helper@shop.lk'`, /row-level security/, "main admin cannot make someone else main admin");
  ok((await q(`update admins set role = 'viewer' where email = 'owner@shop.lk' returning email`)).length === 0, "main admin row cannot be changed from the app");
  await q(`insert into admins(email, role) values ('viewer@shop.lk', 'viewer')`);
  await expectError(`insert into admins(email, role) values ('bad@shop.lk', 'boss')`, /check/, "unknown role rejected");
  ok((await q(`delete from admins where email = 'mixed@shop.lk' returning email`)).length === 1, "main admin can remove an admin");
});

await asUser("viewer@shop.lk", async () => {
  ok((await q(`select * from products`)).length === 2, "viewer can read products");
  ok((await q(`select * from jobs`)).length > 0, "viewer can read jobs");
  ok((await q(`select * from bank_deposits`)).length === 1, "viewer can read bank deposits");
  ok((await q(`select * from settings`)).length === 1, "viewer can read settings");
  ok((await q(`select public.is_admin() a`))[0].a === false, "viewer: is_admin() is false");
  await expectError(`insert into transactions(txn_date, type, category, amount) values ('2026-12-01','expense','Rent',1)`, /row-level security/, "viewer cannot add entries");
  ok((await q(`update service_types set price = 0 returning code`)).length === 0, "viewer cannot change service prices");
  ok((await q(`delete from bank_deposits returning id`)).length === 0, "viewer cannot delete deposits");
  await expectError(`select save_job('{"service_code":"free"}', '[]', true)`, /Not authorized/, "viewer cannot save jobs");
  ok((await q(`select * from admins`)).length === 1, "viewer sees only their own admins row");
});

await asUser("owner@shop.lk", async () => {
  ok((await q(`update admins set role = 'admin' where email = 'viewer@shop.lk' returning email`)).length === 1, "main admin can change a viewer to admin");
});
await asUser("viewer@shop.lk", async () => {
  ok((await q(`select public.is_admin() a`))[0].a === true, "changed viewer becomes an admin");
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

# Yadea Inventory

Service & repair jobs, spare-parts inventory, income/expense tracking and daily/monthly reports for a Yadea
service centre. Mobile-first, admin-only logins (one or more admins, managed in the app by the main admin), currency LKR.

## Features

- **Jobs (service & repair)**: one job card per visit with the vehicle no., model, mileage, customer name and phone.
  A job can have a **service** (Free / Body / Full), a **repair** (description + labour fee) and **new parts**, in
  any combination, plus a bill discount.
  - **Warranty claims**: tick a part as warranty and it is free to the customer, but its cost is still recorded
    and shown in reports.
  - **Out of stock**: parts can be added even with no stock. The job is saved as open, shows **Waiting for parts**,
    and can hold an **advance**. Enter the parts under Purchases when they arrive, then complete the job and collect
    the balance.
  - Stock is taken out when a job is **completed**. A completed job can be reopened (stock goes back) or deleted.
  - Search every job by vehicle no., phone, name or job no. to see a bike's history.
- **Settings** (any admin): service prices (defaults: Free Rs. 0, Body Rs. 1,000, Full Rs. 2,800), the default
  supplier discount for purchases (default **20%**) and the list of bike models offered on job cards.
- **Products & stock**: spare parts and accessories, identified by name, part no. and photo, with a price to
  customers (default on jobs, editable per job), a low-stock alert level and the average buying cost.
- **Product photos**: one optional photo per product. **Take photo** opens the phone's camera directly; on a computer
  it shows a live webcam preview. Photos are resized in the browser (max 1200px JPEG, usually 100-300 KB) before
  upload and kept in a **private** bucket.
- **Stock in (purchases)**: multi-item purchases with per-line MRP and discount % (pre-filled from Settings), plus
  "apply discount to all". Adds stock and updates the average cost.
- **Income & expenses**: manual entries with categories and payment methods.
- **Reports**: daily (pick a date) and monthly (pick a month). Shows service, repair and parts income, the cost of
  parts sold, the cost of **warranty parts given free**, gross and net profit, advances received and stock
  purchases, plus counts of **free / body / full services**, repairs and warranty claims, and breakdowns by day,
  part, expense category and payment method. Export to **PDF** or **CSV**.
- **Dashboard**: today's and this month's figures and service counts, open jobs, parts to order for waiting jobs,
  low stock, plus charts: daily job revenue (bar), revenue / expenses / net profit for the last 12 months (bar),
  revenue by type and expenses by category (donut). Every chart has a **Table** button that shows the same numbers
  as a table.

## Tech stack (all free tiers)

| Part | Choice |
| --- | --- |
| App | Next.js 16 (App Router, Server Actions), TypeScript, Tailwind CSS 4, shadcn/ui |
| Database + login | Supabase (Postgres, Auth, Row Level Security) |
| Hosting | Vercel (Hobby), deployed by GitHub Actions using the Vercel CLI |
| Reports | jsPDF + autotable (PDF), CSV generated in the browser |
| Charts | Recharts |
| Product photos | Supabase Storage (private bucket) |

## Security: no data through public links

- Every page except `/login` requires a signed-in session (`src/proxy.ts` plus a server-side check in each page).
  There are no public API routes.
- Every table has Row Level Security. Only emails in `public.admins` can read or write anything.
  Anonymous users and any other account get **zero rows**, and that is covered by tests (`npm run test:db`).
- Sign-ups are disabled. Only the main admin creates admin logins (see [Adding another admin](#adding-another-admin)).
  The Supabase secret key used for that is server-only, and every admin action re-checks on the server that the
  caller is the main admin.
- Product photos live in a private Supabase Storage bucket that only admins can read (Storage RLS). The app streams
  them through its own signed-in route (`/product-image/...`), so there are no public or shareable image URLs.
- Reports are built in your browser and downloaded directly. They are never uploaded, so they have no shareable URL.
- Responses send `noindex`, `no-store`, `X-Frame-Options: DENY` and related headers. `robots.txt` disallows everything.
- Only production is deployed (from GitHub Actions), so Vercel never creates public preview URLs for branches.

---

## Setup (one time, about 15 minutes)

### 1. Supabase (database + login)

1. Create a free project at <https://supabase.com>. Choose region **Singapore** (closest to Sri Lanka) and save the
   database password.
2. **Authentication → Sign In / Providers → Email**: turn **off** "Allow new users to sign up".
3. **Authentication → Users → Add user → Create new user**: enter your email and a strong password, and tick
   *Auto Confirm User*. This is your login.
4. Collect these values for GitHub:
   - **Project ID / ref**: Project Settings → General (e.g. `abcdefghijklmnop`)
   - **Project URL**: `https://<ref>.supabase.co`
   - **Publishable key**: Project Settings → API Keys (`sb_publishable_…`, or the legacy `anon` key)
   - **Access token**: <https://supabase.com/dashboard/account/tokens> → Generate new token
   - **Secret key**: Project Settings → API Keys → Secret keys (`sb_secret_…`, or the legacy `service_role` key).
     Used only on the server so the main admin can add and remove admins from the app. Never share it.

### 2. Vercel (hosting)

1. Create a free account at <https://vercel.com>.
2. Create an empty project and link it **without connecting Git** by running this on your computer, in this folder:
   ```bash
   npx vercel login
   npx vercel link --yes --project yadea-inventory-management-app
   npx vercel git disconnect --yes
   ```
   Vercel project names must be lowercase, which is why `--project` is needed (the folder name has capitals).
   `vercel link` connects the GitHub repo automatically; `git disconnect` undoes that, so only GitHub Actions deploys.
   This creates `.vercel/project.json` (git-ignored) containing `orgId` and `projectId`.
3. In the Vercel project, go to **Settings → Deployment Protection** and keep **Vercel Authentication** on
   ("Standard Protection"). The auto-generated `*-hash.vercel.app` deployment URLs then need a Vercel login,
   and only your production domain is reachable, where the app's own login applies.
4. Create a token: <https://vercel.com/account/tokens>.

### 3. GitHub (CI/CD)

Push this repo to GitHub (a **private** repo is recommended). Then go to **Settings → Secrets and variables → Actions**
and add these **repository secrets**:

| Secret | Value |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Supabase access token |
| `SUPABASE_PROJECT_ID` | Supabase project ref |
| `SUPABASE_DB_PASSWORD` | Database password from step 1.1 |
| `SUPABASE_DB_URL` | Session pooler connection string: Supabase dashboard → **Connect** → **Session pooler** (put your database password in it). Needed for migrations because GitHub runners often have no IPv6 |
| `ADMIN_EMAIL` | The login email you created in step 1.3. This person is the **main admin** |
| `SUPABASE_SECRET_KEY` | Supabase secret key (for the Admins page) |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable (or anon) key |
| `VERCEL_TOKEN` | Vercel token |
| `VERCEL_ORG_ID` | `orgId` from `.vercel/project.json` |
| `VERCEL_PROJECT_ID` | `projectId` from `.vercel/project.json` |

Optional **repository variable**: `SHOP_NAME` (shown in the header and on PDFs).

### 4. Deploy

Push to `main`, or run **Actions → CI / Deploy → Run workflow**. The workflow then:

1. Runs lint, typecheck, database tests and a build check
2. Installs the **Supabase CLI** and applies migrations in `supabase/migrations`, then makes `ADMIN_EMAIL` the
   main admin
3. Installs the **Vercel CLI**, saves `SUPABASE_SECRET_KEY` on the Vercel project as a *Sensitive* runtime variable,
   builds, and deploys the prebuilt output to production

The production URL appears on the workflow run's summary page. Sign in with the user from step 1.3.

> Free Supabase projects pause after 7 days with no activity. Daily use keeps the project awake.
> If it does pause, open the Supabase dashboard and click *Restore*.

---

## Adding another admin

There can be any number of admins. Each has their own login, and **every admin can use every part of the app**.

The **main admin** is the person whose email is in the `ADMIN_EMAIL` GitHub secret. Only the main admin sees the
**Admins** page (in the menu), where they can:

- **Add admin**: enter an email and a password. The login is created and given access in one step. No email is sent,
  so share the password with them yourself.
- **Set password**: give an admin a new password (for example, if they forgot it).
- **Remove admin**: removes access straight away and deletes the login. Records they entered stay.
- **Logins without access**: logins created in the Supabase dashboard that are not admins yet. Give them access or
  delete them.

The Admins page needs the `SUPABASE_SECRET_KEY` GitHub secret (see [step 3](#3-github-cicd)). Without it, the page
only lists the admins.

To make someone else the main admin, change the `ADMIN_EMAIL` secret and run the deploy workflow. The previous main
admin stays a normal admin; remove them from the Admins page if needed. The main admin cannot be removed from the app.

<details>
<summary>Without the app (Supabase dashboard)</summary>

1. **Authentication → Users → Add user → Create new user**: enter their email and a password, and tick
   *Auto Confirm User*.
2. **SQL Editor**: `insert into public.admins (email) values ('new.admin@example.com') on conflict do nothing;`

To remove one: `delete from public.admins where email = lower('old.admin@example.com');`, then delete the user under
**Authentication → Users**. To list them: `select email, is_owner from public.admins order by email;`

</details>

---

## Local development

```bash
cp .env.example .env.local   # fill in your Supabase URL + key
npm install
npm run dev                  # http://localhost:3000
```

Your login email must be in `public.admins`. The deploy workflow adds it, or you can run this in the Supabase SQL editor:

```sql
insert into public.admins (email) values ('you@example.com') on conflict do nothing;
```

To try the Admins page locally, also make yourself the main admin with `select public.set_main_admin('you@example.com');`
and put `SUPABASE_SECRET_KEY` in `.env.local`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run lint` | ESLint |
| `npm run typecheck` | Route types + TypeScript |
| `npm run test:db` | Applies migrations to in-memory Postgres (PGlite) and tests stock, costing and access rules |
| `npm run build` | Production build |

### Changing the database

Add a new file in `supabase/migrations/` named `YYYYMMDDHHMMSS_description.sql`. Never edit a migration that has
already been deployed. The workflow applies new migrations automatically on the next push to `main`.

## How the numbers work

- **Unit cost on purchase** = MRP × (1 − discount%)
- **Product cost** = weighted average of stock on hand and new purchases
- **Job total** = service price + repair fee + parts (warranty parts are Rs. 0) − discount
- **Parts cost** = cost of each part at the moment the job is completed (snapshot, so later purchases don't change
  past reports). Warranty parts are counted separately as **warranty cost**.
- **Gross profit** = job revenue − parts cost − warranty cost
- **Net profit** = gross profit + other income − expenses
- **Revenue** is counted on the day a job is completed. In the payment-method breakdown, an **advance** counts on
  the day it was taken and the **balance** on the completion day, so daily cash matches the drawer.
- **Stock purchases** appear separately as cash out. They are not an expense, because their cost is counted when the
  parts are used on jobs.

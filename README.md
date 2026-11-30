# Yadea Inventory

Inventory, sales, income/expense tracking and daily/monthly reports for a bike & spare-parts shop.
Mobile-first, admin-only logins (one or more admins), currency LKR.

## Features

- **Products & stock**: bikes, spare parts, accessories. Each has an MRP, a **supplier discount you get when buying** (default **30%**; customers are not discounted),
  a cost (MRP − discount, kept as a weighted average across purchases), a selling price and a low-stock alert level.
- **Product photos**: one optional photo per product (take one with the phone camera or pick from the gallery).
  Photos are resized in the browser (max 1200px JPEG, usually 100-300 KB) before upload and kept in a **private** bucket.
- **Stock in (purchases)**: multi-item purchases with per-line MRP and discount %, plus "apply discount to all".
  Adds stock and updates the average cost.
- **Sales**: multi-item sales. Stock is deducted and revenue recorded automatically. Bikes record chassis and motor numbers.
  Overselling is blocked. Deleting a sale returns its stock.
- **Income & expenses**: manual entries with categories and payment methods.
- **Reports**: daily (pick a date) and monthly (pick a month). Shows revenue, COGS, gross profit, other income, expenses,
  net profit and stock purchases, plus breakdowns by day, product, expense category and payment method.
  Export to **PDF** or **CSV**.
- **Dashboard**: today's and this month's figures, plus charts: daily sales this month (bar), revenue / expenses /
  net profit for the last 12 months (bar), sales by category and expenses by category (donut). Every chart has a
  **Table** button that shows the same numbers as a table. Also shows low stock and recent sales.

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
- Sign-ups are disabled. You create every admin user yourself (see [Adding another admin](#adding-another-admin)).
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
| `ADMIN_EMAIL` | The login email you created in step 1.3 |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable (or anon) key |
| `VERCEL_TOKEN` | Vercel token |
| `VERCEL_ORG_ID` | `orgId` from `.vercel/project.json` |
| `VERCEL_PROJECT_ID` | `projectId` from `.vercel/project.json` |

Optional **repository variable**: `SHOP_NAME` (shown in the header and on PDFs).

### 4. Deploy

Push to `main`, or run **Actions → CI / Deploy → Run workflow**. The workflow then:

1. Runs lint, typecheck, database tests and a build check
2. Installs the **Supabase CLI** and applies migrations in `supabase/migrations`, then allowlists `ADMIN_EMAIL`
3. Installs the **Vercel CLI**, builds, and deploys the prebuilt output to production

The production URL appears on the workflow run's summary page. Sign in with the user from step 1.3.

> Free Supabase projects pause after 7 days with no activity. Daily use keeps the project awake.
> If it does pause, open the Supabase dashboard and click *Restore*.

---

## Adding another admin

Each admin has their own login. Adding one takes two steps in the Supabase dashboard:

1. **Create the login**: **Authentication → Users → Add user → Create new user**. Enter their email and a password,
   and tick *Auto Confirm User*. (Sign-ups stay disabled, so this is the only way to create accounts.)
2. **Allow it**: open **SQL Editor** and run, with their email:
   ```sql
   insert into public.admins (email) values ('new.admin@example.com') on conflict do nothing;
   ```

They can now sign in with that email and password. A login that is **not** in `public.admins` can sign in but
sees no data and cannot change anything.

To **remove** an admin, run `delete from public.admins where lower(email) = lower('old.admin@example.com');`, then
delete the user under **Authentication → Users** as well.

To see the current admins: `select email from public.admins order by email;`

> The `ADMIN_EMAIL` GitHub secret is re-added on every deploy. To remove that particular admin,
> change the secret first.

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
- **COGS** = cost of each sold item at the moment of sale (snapshot, so later purchases don't change past reports)
- **Gross profit** = sales revenue − COGS
- **Net profit** = gross profit + other income − expenses
- **Stock purchases** appear separately as cash out. They are not an expense, because their cost is counted through
  COGS when the items sell.

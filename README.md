# ABC Motors — Motorcycle Dealership Management System (Frontend)

ABC Motors is a **frontend** Motorcycle Dealership Management System featuring two synchronized interfaces:

1. **Public Dealership Website (`/`)** — read-only showroom browsing, motorcycle detail & inquiry/visit booking (`Leads`), online warranty lookup by VIN + phone, and showroom contact page (mock layer; newly uploaded Supabase bike/model photos are not shown publicly yet). Never exposes cost, profit, VINs, or customer data.
2. **Private Staff Portal (`/portal`)** — role-based dealership workspace supporting five distinct staff roles (`Owner`, `Manager`, `Sales Staff`, `Cashier / Accountant`, `Storekeeper`). **Authentication (`public.profiles`) and all Staff Portal modules — Dashboard, Inventory (+ bike photos), Models (+ model photo), Leads, Customers, Sales, Payments, Returns, Warranty, Approvals, Suppliers, Purchase Orders, Receiving, Expenses, Reports, Users, and Audit Log — now use real Supabase**, while **only the Public website still uses the mock service layer**.

> **Scope Note (Portal on Supabase):** All staff portal modules run against Supabase views, RPC functions, the `admin-users` Edge Function, and the public `bike-photos` storage bucket (`bikes/{bikeId}/{uuid}.{ext}` and `models/{modelId}/{uuid}.{ext}`). Internal identifiers (`ornix_mock_db_v1`, env variable names, package/repo names, DB objects, Edge Function name, and demo email domains) intentionally remain unchanged. File/document storage for invoices/customs papers (Inventory Documents tab, Supplier & PO attachments) and the Public website remain disabled or on mock data. Client-side route/UI guards are convenience only; database views, RPCs, storage policies, and the Edge Function enforce real security.

---

## Tech Stack

- **Core**: React 18, TypeScript (strict mode), Vite
- **UI & Styling**: Tailwind CSS, Radix UI primitives, `lucide-react`, `sonner`, `@fontsource` (`Sora`, `Inter`, `JetBrains Mono`, `Noto Sans Ethiopic`)
- **Data, Tables & Forms**: TanStack Query, TanStack Table, Zustand, React Hook Form, Zod, `date-fns`
- **Routing, Charts, Motion & Exports**: React Router v6, Recharts (lazy), Motion (`LazyMotion`), SheetJS (`xlsx`, lazy)
- **Testing**: Vitest, React Testing Library, JSDOM

---

## Setup & Commands

```bash
npm install
npm run dev        # Start local Vite development server
npm test           # Run Vitest unit and UI RBAC/masking tests
npm run typecheck  # Run TypeScript compiler check (tsc --noEmit)
npm run build      # Typecheck and build production bundle to dist/
```

Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (publishable/anon key only — never use the service-role key). Keep `VITE_USE_MOCK=true` while operational modules stay on mock data.

---

## Project Structure

```text
src/
├── app/                   # Router layouts (PublicLayout, PortalLayout), PortalRouteGuard, AppProviders
├── config/
│   ├── app.ts             # Currency (ETB), phone (+251), feature & demo flags, and dataSources.* switches
│   ├── permissions.ts     # Single source of truth for route guards, actions, and field masking
│   ├── navigation.ts      # Role-scoped sidebar menus (Sales Staff: Inventory, Customers, My Sales)
│   └── strings.ts         # Centralized UI strings and formula tooltips
├── types/                 # Domain models and role-stripped DTOs
├── lib/                   # Supabase client singleton (supabase.ts), finance engine, formatting, export, motion presets
├── services/
│   ├── api/               # Domain service interfaces (OrnixServices)
│   ├── supabase/          # Supabase AuthService + Inventory, Models, Leads, Customers, Sales/Payments, Returns/Warranty & Purchasing services & mappers
│   ├── mock/              # Seed data, localStorage persistence, business rules, DTO masking, temporary actorBridge.ts
│   └── index.ts           # Routes auth & connected modules (configurable) to Supabase; others to mock layer
├── store/                 # Zustand auth session store
├── components/            # UI primitives, DataTable, ReceiptView, Timeline, ReasonDialog, BikeIllustration
└── features/              # public, auth, dashboard, inventory, models, leads, customers, sales,
                           # payments, approvals, returns, warranty, purchasing, expenses, reports, users, audit
docs/
└── ASSUMPTIONS.md         # Documented [DECISION] items and architectural assumptions
```

---

## Authentication & Staff Roles

- Staff sign in at `/portal/login` with their individual **email and password** backed by Supabase Auth (`signInWithPassword`) and `public.profiles` (`id`, `full_name`, `email`, `role`, `is_active`).
- **Admin-provisioned accounts only:** Staff accounts are created by an administrator in Supabase. Self-service sign-up is disabled and there is no sign-up UI.
- If a signed-in user lacks an active row in `public.profiles` (`is_active !== true` or missing profile), the app immediately calls `signOut()` and blocks portal access.
- Sessions restore on startup via `supabase.auth.getSession()` + server validation (`getUser()` + fresh `public.profiles` fetch) and subscribe to `onAuthStateChange` for token refresh, sign-out, and expiry. Role permissions never read from `localStorage`.

| Role | Example Email | Landing Route |
|---|---|---|
| **Owner** | `owner@ornix.et` | `/portal` (Dashboard) |
| **Manager** | `manager@ornix.et` | `/portal` (Dashboard) |
| **Sales Staff** | `sales@ornix.et` | `/portal/my-sales` |
| **Cashier / Accountant** | `cashier@ornix.et` | `/portal/payments` |
| **Storekeeper** | `store@ornix.et` | `/portal/inventory` |

> **Sidebar Menus & Sale Creation:** `New Sale` is not a standalone sidebar item for any role. `Owner` and `Manager` launch the six-step wizard (`/portal/sales/new`) from **Sales**, and `Sales Staff` (sidebar: `Inventory`, `Customers`, `My Sales`) launch it from **My Sales** (or via **Start Sale** shortcuts on Inventory, Leads, Customers, and Exchange Returns).

### `enableDemoTools` Flag (Important Before Real Deployment)

`appConfig.enableDemoTools` in `src/config/app.ts` defaults to `true` to show the email-only **DEMO PANEL** quick-fill on `/portal/login` (which never stores or fills passwords) and the **Reset Demo Data** action (which resets local mock data only). **Set `enableDemoTools: false` before production deployment.**

---

## Brand Assets, Logo & Favicons

- **Brand config**: User-visible dealership copy (`ABC Motors`, wordmark text, export filename prefix) lives in `appConfig.brand` inside `src/config/app.ts`.
- **SVG lockups & component**: `src/assets/brand/abc-motors-icon.svg`, `abc-motors-lockup-light.svg`, `abc-motors-lockup-dark.svg`, and the reusable `src/components/common/Logo.tsx` (`variant: 'full' | 'icon'`, `tone: 'light' | 'dark'`).
- **Favicons & manifest**: `public/favicon.svg` (handles `prefers-color-scheme`), `public/favicon-32.png`, `public/apple-touch-icon.png` (180×180), `public/icon-192.png`, `public/icon-512.png`, and `public/site.webmanifest` wired in `index.html` (`theme-color: #0E1116`).

## Bike & Model Photos (Supabase Storage)

- **Bucket**: Public bucket `bike-photos` (`image/jpeg`, `image/png`, `image/webp`; max 5 MB; `upsert: false` — staff add files only, no overwrite or hard delete).
- **Paths**: `bikes/{bikeId}/{uuid}.{ext}` and `models/{modelId}/{uuid}.{ext}` (extension derived from the validated MIME type, never from the user's filename). Only the path is stored in Postgres; display URLs are built with `storage.from('bike-photos').getPublicUrl(path)`.
- **Client-side preparation (`src/lib/imageUpload.ts`)**: Resizes longest side to 1600px on a canvas and re-encodes as WebP/JPEG (~0.82 quality, stripping EXIF/GPS). Falls back to the original only if canvas prep fails and size ≤ 5 MB.
- **Rules**: Up to 6 active photos per bike (oldest active is the cover via `inventory_photos.is_cover`), 1 optional photo per model (used as fallback when a bike has no cover photo), and removing/clearing only hides or clears the reference — files stay in storage.

## Switching Modules Between Supabase & Mock (Rollback)

`appConfig.dataSources` in `src/config/app.ts` enables independent per-module rollback (`'supabase' | 'mock'`):

- `inventory` (default `'supabase'`): `inventory`, `inventory_events`, `models_lookup`, `suppliers_lookup`, `po_lookup`, `po_lines_lookup`, plus `inventory_add_bike`, `inventory_update_bike`, `inventory_change_status`.
- `models` (default `'supabase'`): `models_admin`, plus `models_create`, `models_update`, `models_set_active`.
- `leads` (default `'supabase'`): `leads_admin`, `lead_follow_ups`, plus `leads_update`, `leads_close`, `leads_add_follow_up`, `leads_complete_follow_up`, `leads_convert_to_customer`.
- `customers` (default `'supabase'`): `customers_admin`, `customer_follow_ups`, `customer_purchases`, `customer_payments`, `customer_warranties`, plus `customers_create`, `customers_update`, `customers_add_follow_up`, `customers_complete_follow_up`.
- `sales` (default `'supabase'`): covers Sales, My Sales, New Sale wizard, Payments & Receipts, and Discount Approvals together (`sales_admin`, `sale_installments`, `sale_payments`, `sale_eligible_bikes`, plus `sales_create`, `sales_record_payment`, `sales_decide_discount`, `sales_cancel`, `payments_summary`).
- `returns` (default `'supabase'`): covers Returns, Storekeeper inspection queue, Warranty & Claims, and the Returns tab in Approvals (`returns_admin`, `returns_store_queue`, `warranties_admin`, `warranty_claims_admin`, plus `returns_request`, `returns_decide`, `returns_inspect`, `returns_link_exchange`, `warranty_add_claim`, `warranty_update_claim`). Requires `sales` to also be `'supabase'`; otherwise Returns/Warranty behave on mock data automatically.
- `purchasing` (default `'supabase'`): covers Suppliers, Purchase Orders, Supplier Payments, and Receiving (`suppliers_admin`, `purchase_orders_admin`, `purchase_order_lines_admin`, `purchase_order_bikes`, `supplier_payments_admin`, `receiving_queue`, plus `suppliers_create`, `suppliers_update`, `suppliers_set_active`, `purchasing_create_po`, `purchasing_update_po`, `purchasing_set_po_status`, `purchasing_record_payment`, `receiving_receive_bike`, and `inventory_change_status`).
- `expenses` (default `'supabase'`): covers Expenses (`expenses_admin`, `expenses_create`, `expenses_void`, `expenses_summary`).
- `reports` (default `'supabase'`): covers Reports (`reports_access`, `report_sales`, `report_cash`, `report_receivables`, `report_payables`, `report_expenses`, `report_profit`, `report_stock`).
- `dashboard` (default `'supabase'`): covers the Executive Dashboard (`dashboard_overview(p_from, p_to)`).
- `users` (default `'supabase'`): covers Users (`users_admin`, `users_update`, `users_set_active`, and the `admin-users` Edge Function for creating staff accounts and resetting passwords — privileged auth administration runs strictly server-side inside that Edge Function).
- `audit` (default `'supabase'`): covers the read-only Audit Log (`audit_log_admin`, `audit_log_filters`).

To temporarily roll back any connected module to mock data without touching UI components, set its flag to `'mock'`:

```ts
dataSources: {
  inventory: 'supabase',
  models: 'mock',
  leads: 'mock',
  customers: 'mock',
  sales: 'mock',
  returns: 'mock',
  purchasing: 'mock',
  expenses: 'mock',
  reports: 'mock',
  dashboard: 'mock',
  users: 'mock',
  audit: 'mock',
}
```

## Replacing the Remaining Mock Modules With Supabase

Authentication (`services.auth`) and all Staff Portal modules already use Supabase (`dashboard`, `inventory`, `models`, `leads`, `customers`, `sales`, `payments`, `returns`, `warranties`, `purchasing`, `expenses`, `reports`, `users`, `audit`). Only the **Public website** (`services.public`, including public Warranty Check) still reads from the mock layer via `src/services/api/interfaces.ts` and `src/services/index.ts`.

1. Migrate `PublicService` to Supabase public views/RPCs governed by RLS (exposing bike/model photos publicly without VIN, cost, profit, or customer data).
2. Remove the temporary `src/services/mock/actorBridge.ts` wrapper in `src/services/index.ts` once the Public site no longer relies on mock records.
3. Set `appConfig.enableDemoTools = false` in `src/config/app.ts` and remove `src/services/mock/` once all modules are migrated.

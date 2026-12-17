# ORNIX — Motorcycle Dealership Management System (Frontend)

ORNIX is a **frontend** Motorcycle Dealership Management System featuring two synchronized interfaces:

1. **Public Dealership Website (`/`)** — read-only showroom browsing, motorcycle detail & inquiry/visit booking (`Leads`), online warranty lookup by VIN + phone, and showroom contact page (mock layer). Never exposes cost, profit, VINs, or customer data.
2. **Private Staff Portal (`/portal`)** — role-based dealership workspace supporting five distinct staff roles (`Owner`, `Manager`, `Sales Staff`, `Cashier / Accountant`, `Storekeeper`). **Authentication (`public.profiles`), Inventory, Models, Leads, and Customers now use real Supabase**, while **all other operational modules still use the mock service layer**.

> **Scope Note (Auth + Inventory + Models + Leads + Customers on Supabase):** Login/session (`supabase.auth` + `public.profiles`), Inventory (`inventory`, `inventory_events`, lookups, and Inventory RPCs), Models (`models_admin` and `models_*` RPCs), Leads (`leads_admin`, `lead_follow_ups`, `leads_*` RPCs, and lead-to-customer conversion via `leads_convert_to_customer`), and Customers (`customers_admin`, `customer_follow_ups`, `customer_purchases`, `customer_payments`, `customer_warranties`, and `customers_*` RPCs) run against Supabase. Sales (including Sales wizard quick-create/customer picker and Start Sale buttons), Payments, Returns, Purchasing, Expenses, Reports, Users, Audit Log, Public showroom, and file/photo storage (Inventory documents, Model photos, Customer ID photos) continue using mock data (`ornix_mock_db_v1`) or remain disabled until their modules connect to Supabase. Client-side route/UI guards are convenience only; database views and RPC functions enforce real row/column security.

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
│   ├── app.ts             # Currency (ETB), phone (+251), feature & demo flags, and dataSources.{inventory,models,leads,customers} switches
│   ├── permissions.ts     # Single source of truth for route guards, actions, and field masking
│   ├── navigation.ts      # Role-scoped sidebar menus (Sales Staff: Inventory, Customers, My Sales)
│   └── strings.ts         # Centralized UI strings and formula tooltips
├── types/                 # Domain models and role-stripped DTOs
├── lib/                   # Supabase client singleton (supabase.ts), finance engine, formatting, export, motion presets
├── services/
│   ├── api/               # Domain service interfaces (OrnixServices)
│   ├── supabase/          # Supabase AuthService + Supabase Inventory, Models, Leads, Customers services & mappers
│   ├── mock/              # Seed data, localStorage persistence, business rules, DTO masking, temporary actorBridge.ts
│   └── index.ts           # Routes auth, inventory, models, leads & customers (configurable) to Supabase; others to mock layer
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

## Switching Modules Between Supabase & Mock (Rollback)

`appConfig.dataSources` in `src/config/app.ts` enables independent per-module rollback (`'supabase' | 'mock'`):

- `inventory` (default `'supabase'`): `inventory`, `inventory_events`, `models_lookup`, `suppliers_lookup`, `po_lookup`, `po_lines_lookup`, plus `inventory_add_bike`, `inventory_update_bike`, `inventory_change_status`.
- `models` (default `'supabase'`): `models_admin`, plus `models_create`, `models_update`, `models_set_active`.
- `leads` (default `'supabase'`): `leads_admin`, `lead_follow_ups`, plus `leads_update`, `leads_close`, `leads_add_follow_up`, `leads_complete_follow_up`, `leads_convert_to_customer`.
- `customers` (default `'supabase'`): `customers_admin`, `customer_follow_ups`, `customer_purchases`, `customer_payments`, `customer_warranties`, plus `customers_create`, `customers_update`, `customers_add_follow_up`, `customers_complete_follow_up`.

To temporarily roll back any connected module to mock data without touching UI components, set its flag to `'mock'`:

```ts
dataSources: {
  inventory: 'supabase',
  models: 'mock',
  leads: 'mock',
  customers: 'mock',
}
```

## Replacing the Remaining Mock Modules With Supabase

Authentication (`services.auth`), Inventory (`services.motorcycles`), Models (`services.models`), Leads (`services.leads`), and Customers (`services.customers`) already use Supabase. Remaining UI components and TanStack Query hooks communicate through `src/services/api/interfaces.ts` via `src/services/index.ts`.

1. Migrate domain services (`PublicService`, `ModelService`, `MotorcycleService`, `LeadService`, `CustomerService`, `SalesService`, `PaymentService`, `ReturnService`, `WarrantyService`, `PurchasingService`, `ExpenseService`, `DashboardAndReportService`, `UserService`, `AuditService`) to Supabase queries/RPCs governed by RLS.
2. Remove the temporary `src/services/mock/actorBridge.ts` wrapper in `src/services/index.ts` as modules migrate to real Supabase Auth user UUIDs.
3. Set `appConfig.enableDemoTools = false` in `src/config/app.ts` and remove `src/services/mock/` once all modules are migrated.

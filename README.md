# ORNIX — Motorcycle Dealership Management System (Frontend)

ORNIX is a **frontend-only** Motorcycle Dealership Management System featuring two synchronized interfaces powered by an in-memory and `localStorage`-backed mock service layer:

1. **Public Dealership Website (`/`)** — read-only showroom browsing, motorcycle detail & inquiry/visit booking (`Leads`), online warranty lookup by VIN + phone, and showroom contact page. Never exposes cost, profit, VINs, or customer data.
2. **Private Staff Portal (`/portal`)** — role-based dealership workspace supporting five distinct staff roles (`Owner`, `Manager`, `Sales Staff`, `Cashier / Accountant`, `Storekeeper`) with centralized RBAC permissions and role-masked DTOs.

> **Security Notice (Demo Only):** The current authentication flow, passwords, optional demo OTP, and `localStorage` persistence (`ornix_mock_db_v1`) exist **for demonstration purposes only and do not provide real security or server-side authorization**. Replace the mock layer with a real authenticated backend before production use.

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

No `.env` file is required to run locally (`VITE_USE_MOCK` defaults to mock mode). See `.env.example` for environment configuration.

---

## Project Structure

```text
src/
├── app/                   # Router layouts (PublicLayout, PortalLayout), PortalRouteGuard, AppProviders
├── config/
│   ├── app.ts             # Currency (ETB), phone (+251), feature & demo flags (enableDemoTools, managerCanSeeProfit)
│   ├── permissions.ts     # Single source of truth for route guards, actions, and field masking
│   ├── navigation.ts      # Role-scoped sidebar menus
│   └── strings.ts         # Centralized UI strings and formula tooltips
├── types/                 # Domain models and role-stripped DTOs
├── lib/                   # Finance engine (finance.ts), formatting, password meter, export, motion presets
├── services/
│   ├── api/               # Domain service interfaces (OrnixServices)
│   ├── mock/              # Seed data, localStorage persistence, business rules, DTO masking
│   └── index.ts           # Service switch controlled by VITE_USE_MOCK
├── store/                 # Zustand auth session store
├── components/            # UI primitives, DataTable, ReceiptView, Timeline, ReasonDialog, BikeIllustration
└── features/              # public, auth, dashboard, inventory, models, leads, customers, sales,
                           # payments, approvals, returns, warranty, purchasing, expenses, reports, users, audit
docs/
└── ASSUMPTIONS.md         # Documented [DECISION] items and architectural assumptions
```

---

## Demo Roles & How to Log In

Open `/portal/login` (or click **Staff Portal** in the public header) and use the **DEMO PANEL** quick-fill buttons:

| Role | Email | Password | Landing Route |
|---|---|---|---|
| **Owner** | `owner@ornix.et` | `Ornix@Owner1` | `/portal` (Dashboard) |
| **Manager** | `manager@ornix.et` | `Ornix@Manager1` | `/portal` (Dashboard) |
| **Sales Staff** | `sales@ornix.et` | `Ornix@Sales1` | `/portal/my-sales` |
| **Cashier / Accountant** | `cashier@ornix.et` | `Ornix@Cashier1` | `/portal/payments` |
| **Storekeeper** | `store@ornix.et` | `Ornix@Store1` | `/portal/inventory` |

### `enableDemoTools` Flag (Important Before Real Deployment)

`appConfig.enableDemoTools` in `src/config/app.ts` defaults to `true` to show the **DEMO PANEL** on `/portal/login` and the **Reset Demo Data** action. **You MUST set `enableDemoTools: false` before any real deployment** so demo credentials and reset controls are hidden.

---

## Replacing the Mock Layer With a Real API

All UI components and TanStack Query hooks communicate strictly through the interfaces in `src/services/api/interfaces.ts` via `src/services/index.ts`.

1. Copy `.env.example` to `.env` and set `VITE_USE_MOCK=false`.
2. Implement the interfaces in `src/services/api/interfaces.ts` (`AuthService`, `PublicService`, `ModelService`, `MotorcycleService`, `LeadService`, `CustomerService`, `SalesService`, `PaymentService`, `ReturnService`, `WarrantyService`, `PurchasingService`, `ExpenseService`, `DashboardAndReportService`, `UserService`, `AuditService`) against your real HTTP backend, enforcing role-based DTO field stripping and business rules server-side.
3. Update `src/services/index.ts` to instantiate your real API service object when `VITE_USE_MOCK === 'false'`.
4. Set `appConfig.enableDemoTools = false` in `src/config/app.ts` and remove `src/services/mock/` once migrated.

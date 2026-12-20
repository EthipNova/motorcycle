import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const TEST_PASS = 'test-auth-pass';

const sbMock = vi.hoisted(() => {
  type Role = 'owner' | 'manager' | 'sales' | 'cashier' | 'storekeeper';
  interface MockProfile {
    id: string;
    full_name: string;
    email: string;
    role: Role | string;
    is_active: boolean;
  }

  const defaultProfiles: MockProfile[] = [
    { id: 'auth-uuid-owner', full_name: 'Dawit Bekele', email: 'owner@ornix.et', role: 'owner', is_active: true },
    { id: 'auth-uuid-manager', full_name: 'Selamawit Tadesse', email: 'manager@ornix.et', role: 'manager', is_active: true },
    { id: 'auth-uuid-sales', full_name: 'Bereket Alemu', email: 'sales@ornix.et', role: 'sales', is_active: true },
    { id: 'auth-uuid-cashier', full_name: 'Tigist Haile', email: 'cashier@ornix.et', role: 'cashier', is_active: true },
    { id: 'auth-uuid-store', full_name: 'Yohannes Girma', email: 'store@ornix.et', role: 'storekeeper', is_active: true },
  ];

  const state = {
    profiles: [...defaultProfiles] as MockProfile[],
    currentSession: null as { user: { id: string; email: string; created_at?: string }; expires_at?: number } | null,
    nextSignInError: null as unknown,
    signOutCalls: 0,
    listeners: new Set<(event: string, session: unknown) => void>(),
    reset() {
      this.profiles = defaultProfiles.map((p) => ({ ...p }));
      this.currentSession = null;
      this.nextSignInError = null;
      this.signOutCalls = 0;
    },
  };

  const client = {
    auth: {
      signInWithPassword: vi.fn(async ({ email, password }: { email: string; password: string }) => {
        if (state.nextSignInError) {
          const err = state.nextSignInError;
          state.nextSignInError = null;
          if (err instanceof TypeError) throw err;
          return { data: { user: null, session: null }, error: err };
        }
        const matched = state.profiles.find((p) => p.email.toLowerCase() === email.trim().toLowerCase());
        const allowMissingOrInactive = email === 'missing-profile@ornix.et' || Boolean(matched);
        if (!allowMissingOrInactive || password !== 'test-auth-pass') {
          return {
            data: { user: null, session: null },
            error: { message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 },
          };
        }
        const uid = matched ? matched.id : 'auth-uuid-missing';
        const session = {
          user: { id: uid, email, created_at: '2026-01-01T00:00:00.000Z' },
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        };
        state.currentSession = session;
        return { data: { user: session.user, session }, error: null };
      }),
      signOut: vi.fn(async () => {
        state.signOutCalls += 1;
        state.currentSession = null;
        return { error: null };
      }),
      getSession: vi.fn(async () => ({ data: { session: state.currentSession }, error: null })),
      refreshSession: vi.fn(async () => ({ data: { session: state.currentSession }, error: null })),
      getUser: vi.fn(async () => ({
        data: { user: state.currentSession?.user ?? null },
        error: state.currentSession ? null : { message: 'No session', status: 401 },
      })),
      onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => void) => {
        state.listeners.add(cb);
        return {
          data: {
            subscription: {
              unsubscribe: () => state.listeners.delete(cb),
            },
          },
        };
      }),
    },
    from: vi.fn((table: string) => ({
      select: () => ({
        eq: (_col: string, val: string) => ({
          maybeSingle: async () => {
            if (table !== 'profiles') return { data: null, error: null };
            const found = state.profiles.find((p) => p.id === val) ?? null;
            return { data: found, error: null };
          },
        }),
      }),
    })),
  };

  return { state, client };
});

vi.mock('@/lib/supabase', () => ({
  supabase: sbMock.client,
}));

import { appConfig } from '@/config/app';
import { getMenuForRole } from '@/config/navigation';
import { canAccessRoute, permissions } from '@/config/permissions';
import {
  calcCashCollected,
  calcCustomerOwes,
  calcExpensesTotal,
  calcGrossProfit,
  calcInventoryValue,
  calcNetProfit,
  calcRevenue,
  calcTotalSupplierPayables,
} from '@/lib/finance';
import { services } from '@/services';
import { bridgeActorForMock } from '@/services/mock/actorBridge';
import { getDb, resetDb } from '@/services/mock/store';
import type { SafeUser } from '@/types';

async function signInAs(email: string, password = TEST_PASS): Promise<SafeUser> {
  const res = await services.auth.login(email, password);
  return res.user;
}

describe('ORNIX RBAC, Masking, Finance & End-to-End Business Rules', () => {
  const mutableConfig = appConfig as {
    dataSources: {
      inventory: 'supabase' | 'mock';
      sales: 'supabase' | 'mock';
      purchasing: 'supabase' | 'mock';
      expenses: 'supabase' | 'mock';
      reports: 'supabase' | 'mock';
      dashboard: 'supabase' | 'mock';
      users: 'supabase' | 'mock';
      audit: 'supabase' | 'mock';
    };
  };
  const prevInventorySource = mutableConfig.dataSources.inventory;
  const prevSalesSource = mutableConfig.dataSources.sales;
  const prevPurchasingSource = mutableConfig.dataSources.purchasing;
  const prevExpensesSource = mutableConfig.dataSources.expenses;
  const prevReportsSource = mutableConfig.dataSources.reports;
  const prevDashboardSource = mutableConfig.dataSources.dashboard;
  const prevUsersSource = mutableConfig.dataSources.users;
  const prevAuditSource = mutableConfig.dataSources.audit;

  beforeEach(() => {
    localStorage.clear();
    resetDb();
    sbMock.state.reset();
    mutableConfig.dataSources.inventory = 'mock';
    mutableConfig.dataSources.sales = 'mock';
    mutableConfig.dataSources.purchasing = 'mock';
    mutableConfig.dataSources.expenses = 'mock';
    mutableConfig.dataSources.reports = 'mock';
    mutableConfig.dataSources.dashboard = 'mock';
    mutableConfig.dataSources.users = 'mock';
    mutableConfig.dataSources.audit = 'mock';
  });

  afterAll(() => {
    mutableConfig.dataSources.inventory = prevInventorySource;
    mutableConfig.dataSources.sales = prevSalesSource;
    mutableConfig.dataSources.purchasing = prevPurchasingSource;
    mutableConfig.dataSources.expenses = prevExpensesSource;
    mutableConfig.dataSources.reports = prevReportsSource;
    mutableConfig.dataSources.dashboard = prevDashboardSource;
    mutableConfig.dataSources.users = prevUsersSource;
    mutableConfig.dataSources.audit = prevAuditSource;
  });

  it('enforces exact menu items per role and route access guards', () => {
    expect(getMenuForRole('owner')).toHaveLength(17);
    expect(getMenuForRole('manager')).toHaveLength(14);
    expect(getMenuForRole('sales').map((m) => m.label)).toEqual([
      'Inventory',
      'Customers',
      'My Sales',
    ]);
    expect(getMenuForRole('cashier').map((m) => m.label)).toEqual([
      'Payments',
      'Sales',
      'Inventory',
      'Suppliers',
      'Purchase Orders',
      'Expenses',
      'Reports',
    ]);
    expect(getMenuForRole('storekeeper').map((m) => m.label)).toEqual([
      'Inventory',
      'Receiving',
      'Returns',
      'Reports',
    ]);

    for (const role of ['owner', 'manager', 'sales', 'cashier', 'storekeeper'] as const) {
      const items = getMenuForRole(role);
      expect(items.some((m) => m.label === 'New Sale' || m.to === '/portal/sales/new')).toBe(
        false,
      );
    }

    expect(permissions.canCreateSale('owner')).toBe(true);
    expect(permissions.canCreateSale('manager')).toBe(true);
    expect(permissions.canCreateSale('sales')).toBe(true);
    expect(permissions.canCreateSale('cashier')).toBe(false);
    expect(permissions.canCreateSale('storekeeper')).toBe(false);

    expect(canAccessRoute('sales', 'dashboard')).toBe(false);
    expect(canAccessRoute('sales', 'expenses')).toBe(false);
    expect(canAccessRoute('sales', 'reports')).toBe(false);
    expect(canAccessRoute('sales', 'users')).toBe(false);
    expect(canAccessRoute('sales', 'auditLog')).toBe(false);
    expect(canAccessRoute('manager', 'users')).toBe(false);
    expect(canAccessRoute('manager', 'expenses')).toBe(false);
    expect(canAccessRoute('manager', 'auditLog')).toBe(false);
    expect(canAccessRoute('manager', 'reports')).toBe(true);
    expect(canAccessRoute('cashier', 'expenses')).toBe(true);
    expect(canAccessRoute('cashier', 'reports')).toBe(true);
    expect(canAccessRoute('cashier', 'users')).toBe(false);
    expect(canAccessRoute('cashier', 'auditLog')).toBe(false);
    expect(canAccessRoute('storekeeper', 'reports')).toBe(true);
    expect(canAccessRoute('storekeeper', 'expenses')).toBe(false);
    expect(canAccessRoute('storekeeper', 'users')).toBe(false);
    expect(canAccessRoute('storekeeper', 'auditLog')).toBe(false);
    expect(canAccessRoute('cashier', 'salesNew')).toBe(false);
    expect(canAccessRoute('storekeeper', 'salesNew')).toBe(false);
    expect(canAccessRoute('storekeeper', 'sales')).toBe(false);
    expect(canAccessRoute('storekeeper', 'mySales')).toBe(false);
    expect(canAccessRoute('storekeeper', 'customers')).toBe(false);
    expect(canAccessRoute('owner', 'auditLog')).toBe(true);
  });

  it('strips role-masked fields in DTOs and hides PII/cost/VIN publicly', async () => {
    const publicBikes = await services.public.getAvailableMotorcycles();
    expect(publicBikes.length).toBeGreaterThan(0);
    for (const b of publicBikes) {
      expect('vin' in b).toBe(false);
      expect('cost' in b).toBe(false);
      expect('engine_no' in b).toBe(false);
      expect(['In Stock', 'Reserved']).toContain(b.status);
    }

    const warrantyCheck = await services.public.checkWarranty('ORNX26VLC250015', '+251911601101');
    expect(warrantyCheck.found).toBe(true);
    expect(warrantyCheck.status).toBe('Active');
    expect('customer_name' in warrantyCheck).toBe(false);
    expect('phone' in warrantyCheck).toBe(false);

    const salesUser = await signInAs('sales@ornix.et');
    const salesBikes = await services.motorcycles.list(salesUser);
    expect(salesBikes.every((b) => b.status === 'In Stock' || b.status === 'Reserved')).toBe(true);
    expect(salesBikes.every((b) => !('cost' in b))).toBe(true);

    const storeUser = await signInAs('store@ornix.et');
    const storeBikes = await services.motorcycles.list(storeUser);
    expect(storeBikes.every((b) => !('cost' in b) && !('list_price' in b))).toBe(true);
    const storeReturns = await services.returns.list(storeUser);
    expect(storeReturns.every((r) => !('refund_amount' in r))).toBe(true);

    const managerUser = await signInAs('manager@ornix.et');
    const managerDash = await services.reports.getDashboardSummary(managerUser);
    expect(managerDash.gross_profit).toBeUndefined();
    expect(managerDash.net_profit).toBeUndefined();
    expect(managerDash.inventory_value_at_cost).toBeUndefined();
  });

  it('runs complete sale, pending discount approval, payment blocking, reservation, full payment & cost snapshot flow', async () => {
    const salesUser = await signInAs('sales@ornix.et');
    const managerUser = await signInAs('manager@ornix.et');
    const ownerUser = await signInAs('owner@ornix.et');

    // Sales creates a sale with 5,000 ETB discount on In Stock bik-01
    const pendingRes = await services.sales.create(salesUser, {
      customer_id: 'cus-02',
      motorcycle_id: 'bik-01',
      discount: 500000,
      discount_reason: 'Cash buyer promo',
      plan_type: 'deposit',
      initial_payment: { amount: 15000000, method: 'cash' },
    });

    expect(pendingRes.sale.discount_approval_status).toBe('Pending');
    expect(pendingRes.initial_receipt).toBeUndefined();

    // Two open sales on same bike must fail
    await expect(
      services.sales.create(salesUser, {
        customer_id: 'cus-03',
        motorcycle_id: 'bik-01',
        discount: 0,
        plan_type: 'full',
      }),
    ).rejects.toThrow();

    // Payments are blocked while Pending
    await expect(
      services.payments.recordPayment(salesUser, {
        sale_id: pendingRes.sale.id,
        amount: 10000000,
        method: 'cash',
      }),
    ).rejects.toThrow();

    // Manager approves discount
    const approved = await services.sales.approveDiscount(managerUser, pendingRes.sale.id);
    expect(approved.discount_approval_status).toBe('Approved');

    // Deposit payment makes bike Reserved (visible on website with Reserved badge)
    const depositPay = await services.payments.recordPayment(salesUser, {
      sale_id: approved.id,
      amount: 15000000,
      method: 'bank',
      reference_no: 'CBE-777111',
    });
    expect(depositPay.sale.status).toBe('Reserved');
    const publicCheckReserved = await services.public.getMotorcycleById('bik-01');
    expect(publicCheckReserved?.status).toBe('Reserved');

    // Remaining payment completes sale, marks bike Sold, removes from public site, creates warranty
    const finalPay = await services.payments.recordPayment(salesUser, {
      sale_id: approved.id,
      amount: depositPay.sale.balance_due,
      method: 'cash',
    });
    expect(finalPay.sale.status).toBe('Completed');
    expect(finalPay.warranty_created).toBeDefined();
    expect(await services.public.getMotorcycleById('bik-01')).toBeNull();

    // Verify bike_cost_at_sale snapshot is unaffected by later bike cost changes
    const ownerSaleBefore = await services.sales.getById(ownerUser, approved.id);
    const originalCost =
      ('bike_cost_at_sale' in ownerSaleBefore! ? ownerSaleBefore.bike_cost_at_sale : 0) ?? 0;
    await services.motorcycles.update(ownerUser, 'bik-01', { cost: originalCost + 999900 });
    const ownerSaleAfter = await services.sales.getById(ownerUser, approved.id);
    expect('bike_cost_at_sale' in ownerSaleAfter! ? ownerSaleAfter.bike_cost_at_sale : 0).toBe(
      originalCost,
    );
  });

  it('handles return request -> manager approval (bike Returned, negative payment, warranty voided) -> storekeeper inspection -> linked exchange', async () => {
    const salesUser = await signInAs('sales@ornix.et');
    const managerUser = await signInAs('manager@ornix.et');
    const storeUser = await signInAs('store@ornix.et');

    // Approve existing pending exchange return RET-2026-003
    const effects = await services.returns.approveReturn(managerUser, 'ret-03');
    expect(effects.bike_new_status).toBe('Returned');
    expect(effects.refund_payment?.amount).toBeLessThan(0);
    expect(effects.refund_payment?.is_refund).toBe(true);
    expect(effects.voided_warranty?.status).toBe('Voided');

    // Storekeeper inspects bike into In Stock
    const inspected = await services.returns.completeInspection(
      storeUser,
      'ret-03',
      'In Stock',
      'Clean inspection; returned to showroom floor',
    );
    expect(inspected.status).toBe('Completed');

    const bikeAfter = await services.motorcycles.getById(storeUser, 'bik-23');
    expect(bikeAfter?.bike.status).toBe('In Stock');

    // Linked exchange sale links both ways
    const exchangeSale = await services.sales.create(salesUser, {
      customer_id: 'cus-12',
      motorcycle_id: 'bik-05',
      discount: 0,
      plan_type: 'full',
      initial_payment: { amount: 86000000, method: 'bank', reference_no: 'CBE-EX-900' },
      exchange_return_id: 'ret-03',
    });
    expect(exchangeSale.sale.exchange_return_id).toBe('ret-03');
    const retAfter = (await services.returns.getById(managerUser, 'ret-03'))!;
    expect('exchange_sale_id' in retAfter && retAfter.exchange_sale_id).toBe(exchangeSale.sale.id);
  });

  it('handles receiving flow Ordered -> In Transit -> In Stock and updates PO progress', async () => {
    const storeUser = await signInAs('store@ornix.et');
    const ownerUser = await signInAs('owner@ornix.et');

    await services.purchasing.markBikeInTransit(storeUser, 'bik-27');
    const received = await services.purchasing.receiveBike(storeUser, 'bik-27', {
      vin: 'ORNX26KST300027-CONF',
      engine_no: 'ENG-KST-1027',
      location: 'Main Showroom',
      condition_note: 'Verified clean arrival',
    });
    expect(received.status).toBe('In Stock');

    const po5 = await services.purchasing.getPOById(ownerUser, 'po-5');
    expect(po5?.received_units).toBe(1);
    expect(po5?.status).toBe('Partially Received');

    const publicBike = await services.public.getMotorcycleById('bik-27');
    expect(publicBike).not.toBeNull();
  });

  it('computes exact dashboard finance formulas and enforces no-delete / last-owner protection', async () => {
    const ownerUser = await signInAs('owner@ornix.et');
    const db = getDb();

    const dash = await services.reports.getDashboardSummary(ownerUser);
    expect(dash.revenue).toBe(calcRevenue(db.sales, db.returns));
    expect(dash.cash_collected).toBe(calcCashCollected(db.payments));
    expect(dash.gross_profit).toBe(calcGrossProfit(db.sales, db.returns));
    expect(dash.net_profit).toBe(calcNetProfit(db.sales, db.returns, db.expenses));
    expect(dash.expenses).toBe(calcExpensesTotal(db.expenses));
    expect(dash.supplier_balances_owed).toBe(
      calcTotalSupplierPayables(db.purchase_orders, db.supplier_payments),
    );
    expect(dash.inventory_value_at_cost).toBe(calcInventoryValue(db.motorcycles));
    expect(dash.outstanding_customer_balances).toBe(
      db.sales
        .filter((s) => s.status !== 'Cancelled')
        .reduce((sum, s) => sum + calcCustomerOwes(s, db.payments, db.returns), 0),
    );
    // Revenue, Gross profit, and Best-selling models share the exact same Completed non-returned sales basis
    const bestSellerRevenue = dash.best_selling_models.reduce((sum, m) => sum + m.revenue, 0);
    const bestSellerUnits = dash.best_selling_models.reduce((sum, m) => sum + m.units, 0);
    const reports = await services.reports.getReports(ownerUser, {});
    const totalReportBestSellerRev = (reports.best_sellers ?? []).reduce((s, r) => s + (r.revenue ?? 0), 0);
    const totalReportBestSellerUnits = (reports.best_sellers ?? []).reduce((s, r) => s + r.units, 0);
    expect(totalReportBestSellerRev).toBe(dash.revenue);
    expect(totalReportBestSellerUnits).toBe(dash.bikes_sold);
    expect(bestSellerUnits).toBeLessThanOrEqual(dash.bikes_sold);
    expect(bestSellerRevenue).toBeLessThanOrEqual(dash.revenue);

    // Reason required on void/deactivate, and last owner cannot be deactivated
    await expect(services.expenses.voidExpense(ownerUser, 'exp-01', '   ')).rejects.toThrow();
    await expect(
      services.users.deactivate(ownerUser, 'usr-owner', 'Testing protection'),
    ).rejects.toThrow();
  });

  it('authenticates via Supabase profile lookup, maps roles, blocks missing/inactive profiles, handles auth errors, and bridges mock records cleanly', async () => {
    sbMock.state.profiles[2].full_name = 'Abebe Bikila (Supabase)';
    const loginRes = await services.auth.login('sales@ornix.et', TEST_PASS);
    expect(loginRes.user.id).toBe('auth-uuid-sales');
    expect(loginRes.user.name).toBe('Abebe Bikila (Supabase)');
    expect(loginRes.user.role).toBe('sales');

    // Temporary bridge maps Supabase UUID to mock seed id while keeping role & display name
    const bridged = bridgeActorForMock(loginRes.user);
    expect(bridged.id).toBe('usr-sales');
    expect(bridged.role).toBe('sales');
    expect(bridged.name).toBe('Abebe Bikila (Supabase)');

    const mySales = await services.sales.list(loginRes.user, { onlyMine: true });
    expect(mySales.length).toBeGreaterThan(0);

    // Missing profile immediately calls signOut and rejects
    await expect(services.auth.login('missing-profile@ornix.et', TEST_PASS)).rejects.toThrow(
      'Your account is not set up or has been deactivated. Contact the owner.',
    );
    expect(sbMock.state.signOutCalls).toBeGreaterThan(0);

    // Inactive profile immediately calls signOut and rejects
    sbMock.state.profiles[1].is_active = false;
    await expect(services.auth.login('manager@ornix.et', TEST_PASS)).rejects.toThrow(
      'Your account is not set up or has been deactivated. Contact the owner.',
    );
    expect(sbMock.state.currentSession).toBeNull();

    // Friendly error mapping without technical details
    await expect(services.auth.login('owner@ornix.et', 'wrong-password')).rejects.toThrow(
      'Invalid email or password.',
    );

    sbMock.state.nextSignInError = { status: 429, code: 'over_request_rate_limit', message: 'rate limit internal' };
    await expect(services.auth.login('owner@ornix.et', TEST_PASS)).rejects.toThrow(
      /Too many sign-in attempts/i,
    );

    sbMock.state.nextSignInError = new TypeError('Failed to fetch');
    await expect(services.auth.login('owner@ornix.et', TEST_PASS)).rejects.toThrow(
      /Unable to reach the authentication server/i,
    );

    sbMock.state.nextSignInError = { status: 500, message: 'postgres://secret-internal-detail' };
    await expect(services.auth.login('owner@ornix.et', TEST_PASS)).rejects.toSatisfy(
      (e: Error) =>
        /Unable to sign in right now/i.test(e.message) && !e.message.includes('postgres'),
    );
  });
});

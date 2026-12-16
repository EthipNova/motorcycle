import { beforeEach, describe, expect, it } from 'vitest';
import { getMenuForRole } from '@/config/navigation';
import { canAccessRoute } from '@/config/permissions';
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
import { getDb, resetDb } from '@/services/mock/store';
import type { SafeUser } from '@/types';

async function signInAs(email: string, password: string): Promise<SafeUser> {
  const res = await services.auth.login(email, password);
  return res.user;
}

describe('ORNIX RBAC, Masking, Finance & End-to-End Business Rules', () => {
  beforeEach(() => {
    localStorage.clear();
    resetDb();
  });

  it('enforces exact menu items per role and route access guards', () => {
    expect(getMenuForRole('owner')).toHaveLength(18);
    expect(getMenuForRole('manager')).toHaveLength(15);
    expect(getMenuForRole('sales').map((m) => m.label)).toEqual([
      'Inventory',
      'New Sale',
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

    expect(canAccessRoute('sales', 'dashboard')).toBe(false);
    expect(canAccessRoute('sales', 'expenses')).toBe(false);
    expect(canAccessRoute('sales', 'users')).toBe(false);
    expect(canAccessRoute('manager', 'users')).toBe(false);
    expect(canAccessRoute('manager', 'expenses')).toBe(false);
    expect(canAccessRoute('manager', 'auditLog')).toBe(false);
    expect(canAccessRoute('cashier', 'salesNew')).toBe(false);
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

    const salesUser = await signInAs('sales@ornix.et', 'Ornix@Sales1');
    const salesBikes = await services.motorcycles.list(salesUser);
    expect(salesBikes.every((b) => b.status === 'In Stock' || b.status === 'Reserved')).toBe(true);
    expect(salesBikes.every((b) => !('cost' in b))).toBe(true);

    const storeUser = await signInAs('store@ornix.et', 'Ornix@Store1');
    const storeBikes = await services.motorcycles.list(storeUser);
    expect(storeBikes.every((b) => !('cost' in b) && !('list_price' in b))).toBe(true);
    const storeReturns = await services.returns.list(storeUser);
    expect(storeReturns.every((r) => !('refund_amount' in r))).toBe(true);

    const managerUser = await signInAs('manager@ornix.et', 'Ornix@Manager1');
    const managerDash = await services.reports.getDashboardSummary(managerUser);
    expect(managerDash.gross_profit).toBeUndefined();
    expect(managerDash.net_profit).toBeUndefined();
    expect(managerDash.inventory_value_at_cost).toBeUndefined();
  });

  it('runs complete sale, pending discount approval, payment blocking, reservation, full payment & cost snapshot flow', async () => {
    const salesUser = await signInAs('sales@ornix.et', 'Ornix@Sales1');
    const managerUser = await signInAs('manager@ornix.et', 'Ornix@Manager1');
    const ownerUser = await signInAs('owner@ornix.et', 'Ornix@Owner1');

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
    const salesUser = await signInAs('sales@ornix.et', 'Ornix@Sales1');
    const managerUser = await signInAs('manager@ornix.et', 'Ornix@Manager1');
    const storeUser = await signInAs('store@ornix.et', 'Ornix@Store1');

    // Approve existing pending exchange return RET-2026-003
    const effects = await services.returns.approveReturn(managerUser, 'ret-03');
    expect(effects.bike_new_status).toBe('Returned');
    expect(effects.refund_payment.amount).toBeLessThan(0);
    expect(effects.refund_payment.is_refund).toBe(true);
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
    const storeUser = await signInAs('store@ornix.et', 'Ornix@Store1');
    const ownerUser = await signInAs('owner@ornix.et', 'Ornix@Owner1');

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
    const ownerUser = await signInAs('owner@ornix.et', 'Ornix@Owner1');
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
});

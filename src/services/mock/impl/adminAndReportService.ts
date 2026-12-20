import { format, parseISO } from 'date-fns';
import { permissions } from '@/config/permissions';
import {
  calcCashCollected,
  calcCustomerOwes,
  calcExpensesTotal,
  calcGrossProfit,
  calcInventoryValue,
  calcNetProfit,
  calcPOTotal,
  calcRevenue,
  calcSaleNetPayments,
  calcTotalSupplierPayables,
  countOverdueInstallments,
  getCompletedSoldSales,
  isDateInPeriod,
} from '@/lib/finance';
import { formatAddisAbabaDateISO, daysSince } from '@/lib/format';
import { getPasswordValidationError, isPasswordStrong } from '@/lib/password';
import type {
  AuditService,
  DashboardAndReportService,
  UserService,
} from '@/services/api';
import type {
  DashboardSummaryDTO,
  ExpenseCategory,
  ReportDataDTO,
  ReportKey,
  SafeUser,
  SupplierListDTO,
  User,
} from '@/types';
import { getDb, saveDb, ServiceError, simulateLatency } from '../store';
import {
  appendAudit,
  maskMotorcycleForRole,
  maskSaleForRole,
} from '../rules/masking';
import { assertPermission } from '../rules/businessRules';

function toSafeUser(u: User): SafeUser {
  const { password_hash: _pw, ...safe } = u;
  return safe;
}

export const mockDashboardAndReportService: DashboardAndReportService = {
  async getDashboardSummary(actor, period) {
    await simulateLatency(220, 400);
    assertPermission(
      actor.role === 'owner' || actor.role === 'manager',
      'Dashboard is accessible to Owner and Manager only.',
    );
    const db = getDb();

    const soldSales = getCompletedSoldSales(db.sales, db.returns, period);
    const revenue = calcRevenue(db.sales, db.returns, period);
    const cashCollected = calcCashCollected(db.payments, period);
    const expenses = calcExpensesTotal(db.expenses, period);

    const openSales = db.sales.filter((s) => s.status !== 'Cancelled');
    const outstandingBalances = openSales.reduce(
      (sum, s) => sum + calcCustomerOwes(s, db.payments, db.returns),
      0,
    );
    const overdueInstallmentsCount = countOverdueInstallments(db.sales, db.payments);
    const supplierBalancesOwed = calcTotalSupplierPayables(
      db.purchase_orders,
      db.supplier_payments,
    );

    const canProfit = permissions.canViewProfit(actor.role);
    const canCost = permissions.canViewCost(actor.role);

    // Revenue vs Cash series grouped by date
    const seriesMap = new Map<string, { period: string; revenue: number; cash: number }>();
    for (const s of soldSales) {
      const key = (s.completed_at ?? s.created_at).slice(0, 10);
      const existing = seriesMap.get(key) ?? { period: format(parseISO(key), 'MMM d'), revenue: 0, cash: 0 };
      existing.revenue += s.final_price;
      seriesMap.set(key, existing);
    }
    for (const p of db.payments) {
      if (!isDateInPeriod(p.paid_at, period)) continue;
      const key = p.paid_at.slice(0, 10);
      const existing = seriesMap.get(key) ?? { period: format(parseISO(key), 'MMM d'), revenue: 0, cash: 0 };
      existing.cash += p.amount;
      seriesMap.set(key, existing);
    }
    const series = Array.from(seriesMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);

    // Best-selling models in period
    const modelStats = new Map<string, { model: string; units: number; revenue: number }>();
    for (const s of soldSales) {
      const bike = db.motorcycles.find((b) => b.id === s.motorcycle_id);
      const model = bike ? db.models.find((m) => m.id === bike.model_id) : undefined;
      const label = model ? `${model.brand} ${model.name}` : 'Other';
      const entry = modelStats.get(label) ?? { model: label, units: 0, revenue: 0 };
      entry.units += 1;
      entry.revenue += s.final_price;
      modelStats.set(label, entry);
    }
    const bestSelling = Array.from(modelStats.values())
      .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
      .slice(0, 5);

    const stockByStatus = ['In Stock', 'Reserved', 'In Transit'].map((st) => ({
      status: st,
      count: db.motorcycles.filter((b) => b.status === st).length,
    }));

    const todayStr = new Date().toISOString().slice(0, 10);
    const followupsDueCount = db.leads.filter(
      (l) =>
        (l.status === 'New' || l.status === 'Contacted') &&
        l.follow_up_date &&
        l.follow_up_date <= todayStr,
    ).length;

    const summary: DashboardSummaryDTO = {
      bikes_sold: soldSales.length,
      revenue,
      cash_collected: cashCollected,
      gross_profit: canProfit ? calcGrossProfit(db.sales, db.returns, period) : undefined,
      net_profit: canProfit ? calcNetProfit(db.sales, db.returns, db.expenses, period) : undefined,
      expenses,
      outstanding_customer_balances: outstandingBalances,
      overdue_installments_count: overdueInstallmentsCount,
      supplier_balances_owed: supplierBalancesOwed,
      inventory_value_at_cost: canCost ? calcInventoryValue(db.motorcycles) : undefined,
      pending_discount_approvals: db.sales.filter((s) => s.discount_approval_status === 'Pending').length,
      pending_return_approvals: db.returns.filter((r) => r.status === 'Pending').length,
      followups_due_count: followupsDueCount,
      revenue_vs_cash_series: series,
      best_selling_models: bestSelling,
      stock_by_status: stockByStatus,
    };

    return summary;
  },

  async getReports(actor, filters) {
    await simulateLatency(240, 420);
    const db = getDb();
    const scope = permissions.getReportScope(actor.role);
    const period = { startDate: filters.startDate, endDate: filters.endDate };

    // Storekeeper: stock only (zero prices/costs/financials)
    if (scope === 'stock') {
      let bikes = db.motorcycles.slice();
      if (filters.brand && filters.brand !== 'all') {
        bikes = bikes.filter((b) => db.models.find((m) => m.id === b.model_id)?.brand === filters.brand);
      }
      if (filters.modelId && filters.modelId !== 'all') {
        bikes = bikes.filter((b) => b.model_id === filters.modelId);
      }
      const stockRows = bikes.map((b) => ({
        ...maskMotorcycleForRole(b, db, actor.role),
        age_days: daysSince(b.arrived_on ?? b.created_at),
      }));
      const dto: ReportDataDTO = {
        role: actor.role,
        stock_rows: stockRows,
        summary: {
          stock_count: stockRows.length,
        },
      };
      return dto;
    }

    // Cashier: financial only (cash, receivables, payables, expenses; NO per-bike cost or profit)
    if (scope === 'financial') {
      const paymentsRows = db.payments
        .filter((p) => isDateInPeriod(p.paid_at, period))
        .map((p) => {
          const s = db.sales.find((sal) => sal.id === p.sale_id);
          const c = s ? db.customers.find((cus) => cus.id === s.customer_id) : undefined;
          const b = s ? db.motorcycles.find((bk) => bk.id === s.motorcycle_id) : undefined;
          const m = b ? db.models.find((mdl) => mdl.id === b.model_id) : undefined;
          const rec = db.users.find((u) => u.id === p.received_by);
          return {
            ...p,
            sale_no: s?.sale_no ?? '',
            customer_id: c?.id ?? '',
            customer_name: c?.full_name ?? '',
            bike_vin: b?.vin ?? '',
            bike_label: m ? `${m.brand} ${m.name}` : 'Motorcycle',
            received_by_name: rec?.name ?? 'Staff',
          };
        });

      const expensesRows = db.expenses
        .filter((e) => e.status === 'Active' && isDateInPeriod(e.date, period))
        .map((e) => ({
          ...e,
          recorded_by_name: db.users.find((u) => u.id === e.recorded_by)?.name ?? 'Staff',
        }));

      const supplierBalances: SupplierListDTO[] = db.suppliers.map((sup) => {
        const pos = db.purchase_orders.filter((p) => p.supplier_id === sup.id && p.status !== 'Cancelled');
        const pays = db.supplier_payments.filter((p) => p.supplier_id === sup.id);
        const totalOrdered = pos.reduce((s, p) => s + calcPOTotal(p), 0);
        const totalPaid = pays.reduce((s, p) => s + p.amount, 0);
        return {
          ...sup,
          po_count: pos.length,
          total_ordered: totalOrdered,
          total_paid: totalPaid,
          balance_owed: Math.max(0, totalOrdered - totalPaid),
        };
      });

      const receivablesRows = db.sales
        .filter((s) => s.status !== 'Cancelled' && calcCustomerOwes(s, db.payments, db.returns) > 0)
        .map((s) => maskSaleForRole(s, db, actor.role));

      return {
        role: actor.role,
        sales_rows: receivablesRows,
        payments_rows: paymentsRows,
        expenses_rows: expensesRows,
        supplier_balances: supplierBalances,
        summary: {
          cash_collected: calcCashCollected(db.payments, period),
          expenses_total: calcExpensesTotal(db.expenses, period),
          receivables_total: receivablesRows.reduce((sum, s) => sum + s.balance_due, 0),
          payables_total: calcTotalSupplierPayables(db.purchase_orders, db.supplier_payments),
        },
      };
    }

    // Sales (own sales only) or Owner/Manager (all)
    const canProfit = permissions.canViewProfit(actor.role);
    const canCost = permissions.canViewCost(actor.role);
    const isOwnOnly = scope === 'own';

    let salesFiltered = db.sales.filter((s) => {
      if (isOwnOnly && s.sold_by !== actor.id) return false;
      if (!isOwnOnly && filters.soldBy && filters.soldBy !== 'all' && s.sold_by !== filters.soldBy) return false;
      if (filters.brand && filters.brand !== 'all') {
        const b = db.motorcycles.find((bk) => bk.id === s.motorcycle_id);
        const m = b ? db.models.find((mdl) => mdl.id === b.model_id) : undefined;
        if (m?.brand !== filters.brand) return false;
      }
      if (filters.modelId && filters.modelId !== 'all') {
        const b = db.motorcycles.find((bk) => bk.id === s.motorcycle_id);
        if (b?.model_id !== filters.modelId) return false;
      }
      return isDateInPeriod(s.completed_at ?? s.created_at, period);
    });

    const soldOnly = getCompletedSoldSales(salesFiltered, db.returns, period);
    const salesRows = salesFiltered.map((s) => maskSaleForRole(s, db, actor.role));

    const saleIds = new Set(salesFiltered.map((s) => s.id));
    const paymentsRows = db.payments
      .filter((p) => isDateInPeriod(p.paid_at, period) && (!isOwnOnly || saleIds.has(p.sale_id)))
      .map((p) => {
        const s = db.sales.find((sal) => sal.id === p.sale_id);
        const c = s ? db.customers.find((cus) => cus.id === s.customer_id) : undefined;
        const b = s ? db.motorcycles.find((bk) => bk.id === s.motorcycle_id) : undefined;
        const m = b ? db.models.find((mdl) => mdl.id === b.model_id) : undefined;
        const rec = db.users.find((u) => u.id === p.received_by);
        return {
          ...p,
          sale_no: s?.sale_no ?? '',
          customer_id: c?.id ?? '',
          customer_name: c?.full_name ?? '',
          bike_vin: b?.vin ?? '',
          bike_label: m ? `${m.brand} ${m.name}` : 'Motorcycle',
          received_by_name: rec?.name ?? 'Staff',
        };
      });

    if (isOwnOnly) {
      const ownCollected = paymentsRows.reduce((s, p) => s + p.amount, 0);
      return {
        role: actor.role,
        sales_rows: salesRows,
        payments_rows: paymentsRows,
        summary: {
          bikes_sold: soldOnly.length,
          revenue: calcRevenue(salesFiltered, db.returns, period),
          cash_collected: ownCollected,
        },
      };
    }

    // Owner / Manager full report
    const bestSellerMap = new Map<
      string,
      { model_id: string; model_name: string; units: number; revenue: number; gross_profit: number }
    >();
    for (const s of soldOnly) {
      const b = db.motorcycles.find((bk) => bk.id === s.motorcycle_id);
      const m = b ? db.models.find((mdl) => mdl.id === b.model_id) : undefined;
      if (!m) continue;
      const cur = bestSellerMap.get(m.id) ?? {
        model_id: m.id,
        model_name: `${m.brand} ${m.name}`,
        units: 0,
        revenue: 0,
        gross_profit: 0,
      };
      cur.units += 1;
      cur.revenue += s.final_price;
      cur.gross_profit += s.final_price - s.bike_cost_at_sale;
      bestSellerMap.set(m.id, cur);
    }

    const empMap = new Map<
      string,
      { user_id: string; user_name: string; units: number; revenue: number; collected: number; gross_profit: number }
    >();
    for (const s of soldOnly) {
      const u = db.users.find((usr) => usr.id === s.sold_by);
      const cur = empMap.get(s.sold_by) ?? {
        user_id: s.sold_by,
        user_name: u?.name ?? 'Staff',
        units: 0,
        revenue: 0,
        collected: 0,
        gross_profit: 0,
      };
      cur.units += 1;
      cur.revenue += s.final_price;
      cur.collected += calcSaleNetPayments(s.id, db.payments);
      cur.gross_profit += s.final_price - s.bike_cost_at_sale;
      empMap.set(s.sold_by, cur);
    }

    const stockRows = db.motorcycles.map((b) => ({
      ...maskMotorcycleForRole(b, db, actor.role),
      age_days: daysSince(b.arrived_on ?? b.created_at),
    }));

    const expensesRows = db.expenses
      .filter((e) => e.status === 'Active' && isDateInPeriod(e.date, period))
      .map((e) => ({
        ...e,
        recorded_by_name: db.users.find((u) => u.id === e.recorded_by)?.name ?? 'Staff',
      }));

    const supplierBalances: SupplierListDTO[] = db.suppliers.map((sup) => {
      const pos = db.purchase_orders.filter((p) => p.supplier_id === sup.id && p.status !== 'Cancelled');
      const pays = db.supplier_payments.filter((p) => p.supplier_id === sup.id);
      const totalOrdered = pos.reduce((s, p) => s + calcPOTotal(p), 0);
      const totalPaid = pays.reduce((s, p) => s + p.amount, 0);
      return {
        ...sup,
        po_count: pos.length,
        total_ordered: totalOrdered,
        total_paid: totalPaid,
        balance_owed: Math.max(0, totalOrdered - totalPaid),
      };
    });

    return {
      role: actor.role,
      sales_rows: salesRows,
      payments_rows: paymentsRows,
      expenses_rows: expensesRows,
      supplier_balances: supplierBalances,
      stock_rows: stockRows,
      best_sellers: Array.from(bestSellerMap.values())
        .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
        .map((item) => ({
          model_id: item.model_id,
          model_name: item.model_name,
          units: item.units,
          revenue: item.revenue,
          gross_profit: canProfit ? item.gross_profit : undefined,
        })),
      sales_by_employee: Array.from(empMap.values())
        .sort((a, b) => b.revenue - a.revenue)
        .map((item) => ({
          user_id: item.user_id,
          user_name: item.user_name,
          units: item.units,
          revenue: item.revenue,
          collected: item.collected,
          gross_profit: canProfit ? item.gross_profit : undefined,
        })),
      summary: {
        bikes_sold: soldOnly.length,
        revenue: calcRevenue(salesFiltered, db.returns, period),
        cash_collected: calcCashCollected(db.payments, period),
        gross_profit: canProfit ? calcGrossProfit(salesFiltered, db.returns, period) : undefined,
        net_profit: canProfit
          ? calcNetProfit(salesFiltered, db.returns, db.expenses, period)
          : undefined,
        expenses_total: calcExpensesTotal(db.expenses, period),
        receivables_total: db.sales
          .filter((s) => s.status !== 'Cancelled')
          .reduce((sum, s) => sum + calcCustomerOwes(s, db.payments, db.returns), 0),
        payables_total: calcTotalSupplierPayables(db.purchase_orders, db.supplier_payments),
        inventory_value: canCost ? calcInventoryValue(db.motorcycles) : undefined,
        stock_count: stockRows.length,
      },
    };
  },

  async getReportsAccess(actor) {
    const canProfit = permissions.canViewProfit(actor.role);
    const canCost = permissions.canViewCost(actor.role);
    let reports: ReportKey[] = [];
    if (actor.role === 'owner') {
      reports = ['sales', 'cash', 'receivables', 'payables', 'expenses', 'profit', 'stock'];
    } else if (actor.role === 'manager') {
      reports = ['sales', 'cash', 'receivables', 'payables', 'expenses', 'stock'];
      if (canProfit) reports.splice(5, 0, 'profit');
    } else if (actor.role === 'cashier') {
      reports = ['sales', 'cash', 'receivables', 'payables', 'expenses'];
    } else if (actor.role === 'storekeeper') {
      reports = ['stock'];
    }
    return {
      role: actor.role,
      reports,
      can_see_profit: canProfit,
      can_see_inventory_value: canCost,
    };
  },

  async getSalesReport(actor, params) {
    const db = getDb();
    const period = { startDate: params.startDate, endDate: params.endDate };
    const canProfit = permissions.canViewProfit(actor.role);
    const sold = getCompletedSoldSales(db.sales, db.returns, period).filter((s) => {
      if (params.soldBy && s.sold_by !== params.soldBy) return false;
      const b = db.motorcycles.find((bk) => bk.id === s.motorcycle_id);
      const m = b ? db.models.find((mdl) => mdl.id === b.model_id) : undefined;
      if (params.brand && m?.brand !== params.brand) return false;
      if (params.modelId && b?.model_id !== params.modelId) return false;
      return true;
    });
    const revenue = sold.reduce((s, x) => s + x.final_price, 0);
    const discountTotal = sold.reduce((s, x) => s + x.discount, 0);
    const costTotal = sold.reduce((s, x) => s + x.bike_cost_at_sale, 0);
    const grossProfit = revenue - costTotal;
    const byModelMap = new Map<string, { brand: string; model_name: string; units: number; revenue: number; gross_profit: number }>();
    const byEmpMap = new Map<string, { sold_by: string; sold_by_name: string; units: number; revenue: number; gross_profit: number }>();
    const byDayMap = new Map<string, { date: string; bikes: number; revenue: number }>();
    const rows = sold.map((s) => {
      const b = db.motorcycles.find((bk) => bk.id === s.motorcycle_id);
      const m = b ? db.models.find((mdl) => mdl.id === b.model_id) : undefined;
      const c = db.customers.find((cu) => cu.id === s.customer_id);
      const u = db.users.find((us) => us.id === s.sold_by);
      const soldOn = (s.completed_at ?? s.created_at).slice(0, 10);
      const modelKey = `${m?.brand ?? ''}|${m?.name ?? ''}`;
      const mc = byModelMap.get(modelKey) ?? { brand: m?.brand ?? '', model_name: m?.name ?? 'Model', units: 0, revenue: 0, gross_profit: 0 };
      mc.units += 1; mc.revenue += s.final_price; mc.gross_profit += s.final_price - s.bike_cost_at_sale;
      byModelMap.set(modelKey, mc);
      const ec = byEmpMap.get(s.sold_by) ?? { sold_by: s.sold_by, sold_by_name: u?.name ?? 'Staff', units: 0, revenue: 0, gross_profit: 0 };
      ec.units += 1; ec.revenue += s.final_price; ec.gross_profit += s.final_price - s.bike_cost_at_sale;
      byEmpMap.set(s.sold_by, ec);
      const dc = byDayMap.get(soldOn) ?? { date: soldOn, bikes: 0, revenue: 0 };
      dc.bikes += 1; dc.revenue += s.final_price;
      byDayMap.set(soldOn, dc);
      return {
        sale_id: s.id,
        sale_no: s.sale_no,
        sold_on: soldOn,
        customer_name: c?.full_name ?? '',
        brand: m?.brand ?? '',
        model_name: m?.name ?? '',
        vin: b?.vin ?? '',
        sold_by_name: u?.name ?? 'Staff',
        list_price: s.list_price,
        discount: s.discount,
        final_price: s.final_price,
        bike_cost: canProfit ? s.bike_cost_at_sale : null,
        gross_profit: canProfit ? s.final_price - s.bike_cost_at_sale : null,
      };
    });
    return {
      totals: {
        bikes_sold: sold.length,
        revenue,
        discount_total: discountTotal,
        cost_total: canProfit ? costTotal : null,
        gross_profit: canProfit ? grossProfit : null,
      },
      by_day: Array.from(byDayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      by_model: Array.from(byModelMap.values()).map((x) => ({ ...x, gross_profit: canProfit ? x.gross_profit : null })),
      by_employee: Array.from(byEmpMap.values()).map((x) => ({ ...x, gross_profit: canProfit ? x.gross_profit : null })),
      rows,
      rows_truncated: false,
    };
  },

  async getCashReport(_actor, params) {
    const db = getDb();
    const period = { startDate: params.startDate, endDate: params.endDate };
    const pays = db.payments.filter((p) => isDateInPeriod(p.paid_at, period));
    let received = 0;
    let refunds = 0;
    const byMethod = new Map<string, { method: 'cash' | 'bank' | 'mobile'; received: number; refunds: number; net: number }>();
    const byDay = new Map<string, { date: string; received: number; refunds: number; net: number }>();
    for (const p of pays) {
      if (p.amount >= 0) received += p.amount;
      else refunds += Math.abs(p.amount);
      const mc = byMethod.get(p.method) ?? { method: p.method, received: 0, refunds: 0, net: 0 };
      if (p.amount >= 0) mc.received += p.amount; else mc.refunds += Math.abs(p.amount);
      mc.net = mc.received - mc.refunds;
      byMethod.set(p.method, mc);
      const day = p.paid_at.slice(0, 10);
      const dc = byDay.get(day) ?? { date: day, received: 0, refunds: 0, net: 0 };
      if (p.amount >= 0) dc.received += p.amount; else dc.refunds += Math.abs(p.amount);
      dc.net = dc.received - dc.refunds;
      byDay.set(day, dc);
    }
    return {
      totals: { received, refunds, cash_collected: received - refunds, payments_count: pays.length },
      by_method: Array.from(byMethod.values()),
      by_day: Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date)),
      rows: pays.map((p) => {
        const s = db.sales.find((sal) => sal.id === p.sale_id);
        const c = s ? db.customers.find((cu) => cu.id === s.customer_id) : undefined;
        const u = db.users.find((us) => us.id === p.received_by);
        return {
          receipt_no: p.receipt_no,
          paid_on: p.paid_at.slice(0, 10),
          sale_no: s?.sale_no ?? '',
          customer_name: c?.full_name ?? '',
          method: p.method,
          reference_no: p.reference_no ?? null,
          amount: p.amount,
          is_refund: p.is_refund,
          received_by_name: u?.name ?? 'Staff',
        };
      }),
      rows_truncated: false,
    };
  },

  async getReceivablesReport() {
    const db = getDb();
    const open = db.sales.filter((s) => s.status !== 'Cancelled' && calcCustomerOwes(s, db.payments, db.returns) > 0);
    const rows = open.map((s) => {
      const c = db.customers.find((cu) => cu.id === s.customer_id);
      const b = db.motorcycles.find((bk) => bk.id === s.motorcycle_id);
      const m = b ? db.models.find((mdl) => mdl.id === b.model_id) : undefined;
      const paid = calcSaleNetPayments(s.id, db.payments);
      const balance = calcCustomerOwes(s, db.payments, db.returns);
      return {
        sale_id: s.id,
        sale_no: s.sale_no,
        customer_name: c?.full_name ?? '',
        customer_phone: c?.phone ?? null,
        brand: m?.brand ?? '',
        model_name: m?.name ?? '',
        vin: b?.vin ?? '',
        final_price: s.final_price,
        paid,
        balance,
        status: s.status.toLowerCase(),
        payment_plan: s.plan_type ?? null,
        discount_approval: s.discount_approval_status.toLowerCase(),
        overdue_installments: 0,
        next_due_date: null,
        created_on: s.created_at.slice(0, 10),
      };
    });
    return {
      totals: {
        total_outstanding: rows.reduce((sum, r) => sum + r.balance, 0),
        open_sales: rows.length,
        overdue_sales: 0,
        overdue_installments: countOverdueInstallments(db.sales, db.payments),
      },
      rows,
      rows_truncated: false,
    };
  },

  async getPayablesReport() {
    const db = getDb();
    const pos = db.purchase_orders.filter((p) => p.status !== 'Cancelled');
    const supMap = new Map<string, { supplier_id: string; supplier_name: string; balance: number }>();
    const rows = pos.map((p) => {
      const sup = db.suppliers.find((s) => s.id === p.supplier_id);
      const total = calcPOTotal(p);
      const paid = db.supplier_payments.filter((sp) => sp.po_id === p.id).reduce((s, sp) => s + sp.amount, 0);
      const balance = Math.max(0, total - paid);
      if (balance > 0) {
        const cur = supMap.get(p.supplier_id) ?? { supplier_id: p.supplier_id, supplier_name: sup?.name ?? 'Supplier', balance: 0 };
        cur.balance += balance;
        supMap.set(p.supplier_id, cur);
      }
      return {
        po_id: p.id,
        po_number: p.po_number,
        supplier_name: sup?.name ?? 'Supplier',
        order_date: p.ordered_at.slice(0, 10),
        status: p.status.toLowerCase(),
        total,
        paid,
        balance,
      };
    }).filter((r) => r.balance > 0);
    return {
      totals: {
        total_payable: rows.reduce((s, r) => s + r.balance, 0),
        open_orders: rows.length,
        suppliers: supMap.size,
      },
      by_supplier: Array.from(supMap.values()),
      rows,
      rows_truncated: false,
    };
  },

  async getExpensesReport(_actor, params) {
    const db = getDb();
    const period = { startDate: params.startDate, endDate: params.endDate };
    const inPeriod = db.expenses.filter((e) => {
      if (params.category && e.category !== params.category) return false;
      return isDateInPeriod(e.date, period);
    });
    const active = inPeriod.filter((e) => e.status === 'Active');
    const catMap = new Map<ExpenseCategory, { category: ExpenseCategory; total: number; count: number }>();
    const dayMap = new Map<string, { date: string; total: number }>();
    for (const e of active) {
      const cc = catMap.get(e.category) ?? { category: e.category, total: 0, count: 0 };
      cc.total += e.amount; cc.count += 1;
      catMap.set(e.category, cc);
      const dc = dayMap.get(e.date) ?? { date: e.date, total: 0 };
      dc.total += e.amount;
      dayMap.set(e.date, dc);
    }
    return {
      totals: {
        total: active.reduce((s, e) => s + e.amount, 0),
        count: active.length,
        voided_count: inPeriod.filter((e) => e.status === 'Voided').length,
      },
      by_category: Array.from(catMap.values()),
      by_day: Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      rows: active.map((e) => ({
        id: e.id,
        expense_date: e.date,
        category: e.category,
        amount: e.amount,
        note: e.note,
        recorded_by_name: db.users.find((u) => u.id === e.recorded_by)?.name ?? 'Staff',
      })),
      rows_truncated: false,
    };
  },

  async getProfitReport(actor, params) {
    assertPermission(permissions.canViewProfit(actor.role), 'This report is not available for your role.');
    const db = getDb();
    const period = { startDate: params.startDate, endDate: params.endDate };
    const sold = getCompletedSoldSales(db.sales, db.returns, period);
    const revenue = calcRevenue(sold, db.returns, period);
    const cost = sold.reduce((s, x) => s + x.bike_cost_at_sale, 0);
    const grossProfit = revenue - cost;
    const expenses = calcExpensesTotal(db.expenses, period);
    return {
      totals: {
        revenue,
        cost_of_bikes: cost,
        gross_profit: grossProfit,
        expenses,
        net_profit: grossProfit - expenses,
      },
      by_day: [],
    };
  },

  async getStockReport(actor) {
    const db = getDb();
    const canCost = permissions.canViewCost(actor.role);
    const canPrice = permissions.canViewPrices(actor.role);
    const bikes = db.motorcycles;
    const today = formatAddisAbabaDateISO();
    const rows = bikes.map((b) => {
      const m = db.models.find((mdl) => mdl.id === b.model_id);
      return {
        vin: b.vin,
        brand: m?.brand ?? '',
        model_name: m?.name ?? '',
        color: b.color,
        year: b.year,
        status: b.status.toLowerCase().replace(/\s+/g, '_'),
        location: b.location,
        arrived_on: b.arrived_on ?? null,
        days_in_stock: b.arrived_on ? daysSince(b.arrived_on, parseISO(today)) : null,
        list_price: canPrice ? b.list_price : null,
        cost: canCost ? b.cost : null,
      };
    });
    return {
      totals: {
        bikes: bikes.length,
        in_stock: bikes.filter((b) => b.status === 'In Stock').length,
        reserved: bikes.filter((b) => b.status === 'Reserved').length,
        in_transit: bikes.filter((b) => b.status === 'In Transit').length,
        ordered: bikes.filter((b) => b.status === 'Ordered').length,
        workshop: bikes.filter((b) => b.status === 'Workshop').length,
        returned: bikes.filter((b) => b.status === 'Returned').length,
        inventory_value: canCost ? calcInventoryValue(bikes) : null,
      },
      by_status: [],
      by_location: [],
      aging: [],
      rows,
      rows_truncated: false,
    };
  },

  async getReportModelOptions() {
    const db = getDb();
    return db.models.map((m) => ({ id: m.id, brand: m.brand, name: m.name }));
  },
};

export const mockUserService: UserService = {
  async list(actor) {
    await simulateLatency(180, 300);
    assertPermission(permissions.canManageUsers(actor.role), 'Only Owner can manage users.');
    const db = getDb();
    return db.users.map(toSafeUser);
  },

  async listPaged(actor, params) {
    await simulateLatency(150, 260);
    assertPermission(permissions.canManageUsers(actor.role), 'Only Owner can manage users.');
    const db = getDb();
    let list = db.users.map(toSafeUser);
    if (params?.role) list = list.filter((u) => u.role === params.role);
    if (params?.status === 'active') list = list.filter((u) => u.status === 'active');
    if (params?.status === 'deactivated') list = list.filter((u) => u.status === 'deactivated');
    if (params?.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      list = list.filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.phone.toLowerCase().includes(q),
      );
    }
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const start = page * pageSize;
    return { items: list.slice(start, start + pageSize), totalCount: list.length, page, pageSize };
  },

  async listSalesReps(actor) {
    await simulateLatency(120, 220);
    assertPermission(actor.role === 'owner' || actor.role === 'manager' || actor.role === 'cashier');
    const db = getDb();
    return db.users
      .filter((u) => u.role === 'sales' || u.role === 'manager' || u.role === 'owner')
      .map((u) => ({ id: u.id, name: u.name, role: u.role }));
  },

  async create(actor, input) {
    await simulateLatency(240, 380);
    assertPermission(permissions.canManageUsers(actor.role));
    const db = getDb();
    const emailClean = input.email.trim().toLowerCase();
    const usernameClean = (input.username?.trim() || emailClean.split('@')[0] || '').toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === emailClean || u.username.toLowerCase() === usernameClean)) {
      throw new ServiceError('Email or username already exists.', 409);
    }
    const pwErr = getPasswordValidationError(input.password);
    if (pwErr) {
      throw new ServiceError(pwErr, 400, '23514', 'password');
    }

    const user: User = {
      id: `usr-${Date.now()}`,
      name: input.name.trim(),
      email: emailClean,
      username: usernameClean,
      phone: input.phone.trim(),
      role: input.role,
      status: 'active',
      password_hash: input.password,
      created_at: new Date().toISOString(),
    };
    db.users.push(user);
    appendAudit(db, actor, {
      action: 'CREATE_USER',
      table: 'users',
      record_id: user.id,
      old_value: null,
      new_value: { name: user.name, email: user.email, role: user.role },
    });
    saveDb(db);
    return toSafeUser(user);
  },

  async updateUser(actor, userId, patch) {
    await simulateLatency(180, 300);
    assertPermission(permissions.canManageUsers(actor.role));
    const db = getDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new ServiceError('User not found.', 404);
    if (patch.role !== undefined && user.role === 'owner' && patch.role !== 'owner') {
      const activeOwners = db.users.filter((u) => u.role === 'owner' && u.status === 'active');
      if (activeOwners.length <= 1) {
        throw new ServiceError('Cannot downgrade the last active Owner account.', 400);
      }
    }
    const oldVal = { name: user.name, phone: user.phone, role: user.role };
    if (patch.name !== undefined) user.name = patch.name.trim();
    if (patch.phone !== undefined) user.phone = patch.phone.trim();
    if (patch.role !== undefined) user.role = patch.role;
    appendAudit(db, actor, {
      action: 'UPDATE_USER_ROLE',
      table: 'users',
      record_id: user.id,
      old_value: oldVal,
      new_value: { name: user.name, phone: user.phone, role: user.role },
    });
    saveDb(db);
    return toSafeUser(user);
  },

  async updateRole(actor, userId, role, reason) {
    await simulateLatency(200, 340);
    assertPermission(permissions.canManageUsers(actor.role));
    const db = getDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new ServiceError('User not found.', 404);
    if (user.role === 'owner' && role !== 'owner') {
      const activeOwners = db.users.filter((u) => u.role === 'owner' && u.status === 'active');
      if (activeOwners.length <= 1) {
        throw new ServiceError('Cannot downgrade the last active Owner account.', 400);
      }
    }
    const oldRole = user.role;
    user.role = role;
    appendAudit(db, actor, {
      action: 'UPDATE_USER_ROLE',
      table: 'users',
      record_id: user.id,
      old_value: { role: oldRole },
      new_value: { role, reason: reason?.trim() || null },
    });
    saveDb(db);
    return toSafeUser(user);
  },

  async deactivate(actor, userId, reason) {
    await simulateLatency(200, 340);
    assertPermission(permissions.canManageUsers(actor.role));
    if (!reason.trim()) throw new ServiceError('Deactivation reason is required.', 400);
    const db = getDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new ServiceError('User not found.', 404);
    if (user.role === 'owner') {
      const activeOwners = db.users.filter((u) => u.role === 'owner' && u.status === 'active');
      if (activeOwners.length <= 1) {
        throw new ServiceError('The last active Owner account cannot be deactivated.', 400);
      }
    }
    user.status = 'deactivated';
    user.deactivation_reason = reason.trim();
    appendAudit(db, actor, {
      action: 'DEACTIVATE_USER',
      table: 'users',
      record_id: user.id,
      old_value: { status: 'active' },
      new_value: { status: 'deactivated', reason: user.deactivation_reason },
    });
    saveDb(db);
    return toSafeUser(user);
  },

  async reactivate(actor, userId, reason) {
    await simulateLatency(200, 340);
    assertPermission(permissions.canManageUsers(actor.role));
    const db = getDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new ServiceError('User not found.', 404);
    user.status = 'active';
    user.deactivation_reason = undefined;
    appendAudit(db, actor, {
      action: 'REACTIVATE_USER',
      table: 'users',
      record_id: user.id,
      old_value: { status: 'deactivated' },
      new_value: { status: 'active', reason: reason?.trim() || null },
    });
    saveDb(db);
    return toSafeUser(user);
  },

  async resetPassword(actor, userId, newPassword) {
    await simulateLatency(200, 320);
    assertPermission(permissions.canManageUsers(actor.role));
    if (!isPasswordStrong(newPassword)) {
      throw new ServiceError('New password does not meet strength requirements.', 400);
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new ServiceError('User not found.', 404);
    user.password_hash = newPassword;
    appendAudit(db, actor, {
      action: 'RESET_USER_PASSWORD',
      table: 'users',
      record_id: user.id,
      old_value: null,
      new_value: { password_reset: true },
    });
    saveDb(db);
    return { audit_logged: true };
  },
};

export const mockAuditService: AuditService = {
  async list(actor, filters) {
    await simulateLatency(180, 320);
    assertPermission(permissions.canViewAuditLog(actor.role), 'Only Owner can access the Audit Log.');
    const db = getDb();
    let list = db.audit_logs.slice();

    if (filters?.userId && filters.userId !== 'all') {
      list = list.filter((a) => a.user_id === filters.userId);
    }
    if (filters?.action && filters.action !== 'all') {
      list = list.filter((a) => a.action === filters.action);
    }
    if (filters?.table && filters.table !== 'all') {
      list = list.filter((a) => a.table === filters.table);
    }
    if (filters?.startDate || filters?.endDate) {
      list = list.filter((a) =>
        isDateInPeriod(a.timestamp, { startDate: filters.startDate, endDate: filters.endDate }),
      );
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      list = list.filter(
        (a) =>
          a.action.toLowerCase().includes(q) ||
          a.table.toLowerCase().includes(q) ||
          a.record_id.toLowerCase().includes(q) ||
          a.user_name.toLowerCase().includes(q),
      );
    }

    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  },

  async listPaged(actor, params) {
    await simulateLatency(150, 260);
    assertPermission(permissions.canViewAuditLog(actor.role), 'Only Owner can access the Audit Log.');
    const db = getDb();
    let list = db.audit_logs.slice();
    if (params?.userId && params.userId !== 'all') {
      list = list.filter((a) => a.user_id === params.userId);
    }
    if (params?.action && params.action !== 'all') {
      list = list.filter((a) => a.action === params.action);
    }
    if (params?.table && params.table !== 'all') {
      list = list.filter((a) => a.table === params.table);
    }
    if (params?.startDate || params?.endDate) {
      list = list.filter((a) =>
        isDateInPeriod(a.timestamp, { startDate: params.startDate, endDate: params.endDate }),
      );
    }
    if (params?.recordId?.trim()) {
      const r = params.recordId.trim().toLowerCase();
      list = list.filter((a) => a.record_id.toLowerCase() === r);
    }
    list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 20);
    const start = page * pageSize;
    return { items: list.slice(start, start + pageSize), totalCount: list.length, page, pageSize };
  },

  async getFilters(actor) {
    await simulateLatency(100, 180);
    assertPermission(permissions.canViewAuditLog(actor.role), 'Only Owner can access the Audit Log.');
    const db = getDb();
    const userMap = new Map<string, string>();
    for (const a of db.audit_logs) {
      if (a.user_id) userMap.set(a.user_id, a.user_name);
    }
    return {
      actions: Array.from(new Set(db.audit_logs.map((a) => a.action))).sort(),
      tables: Array.from(new Set(db.audit_logs.map((a) => a.table))).sort(),
      users: Array.from(userMap.entries()).map(([id, name]) => ({ id, name })),
    };
  },
};

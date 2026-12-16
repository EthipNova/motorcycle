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
import { daysSince } from '@/lib/format';
import { isPasswordStrong } from '@/lib/password';
import type {
  AuditService,
  DashboardAndReportService,
  UserService,
} from '@/services/api';
import type {
  DashboardSummaryDTO,
  ReportDataDTO,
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
};

export const mockUserService: UserService = {
  async list(actor) {
    await simulateLatency(180, 300);
    assertPermission(permissions.canManageUsers(actor.role), 'Only Owner can manage users.');
    const db = getDb();
    return db.users.map(toSafeUser);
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
    const usernameClean = input.username.trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === emailClean || u.username.toLowerCase() === usernameClean)) {
      throw new ServiceError('Email or username already exists.', 409);
    }
    if (!isPasswordStrong(input.password)) {
      throw new ServiceError('Password does not meet minimum strength requirements.', 400);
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
    if (!reason.trim()) throw new ServiceError('Reactivation reason is required.', 400);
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
      new_value: { status: 'active', reason: reason.trim() },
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
};

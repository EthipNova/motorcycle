import { format, parseISO } from 'date-fns';
import { formatAddisAbabaDateISO } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { enumerateDateRangeISO, validateDateRange } from '@/components/forms/DateRangeFilter';
import { ServiceError } from '@/services/mock/store';
import type { DashboardSummaryDTO } from '@/types';
import type { DatePeriodFilter } from '@/lib/finance';
import { mapSupabaseError } from './errors';
import { handleSupabaseSessionExpired } from './session';

export const DASHBOARD_MAX_DAYS = 731;

const STOCK_STATUS_LABELS: Record<string, string> = {
  in_stock: 'In Stock',
  reserved: 'Reserved',
  in_transit: 'In Transit',
};

function toNullableNumber(val: unknown): number | undefined {
  if (val === null || val === undefined) return undefined;
  const num = Number(val);
  return Number.isFinite(num) ? num : undefined;
}

function defaultMonthRange(): { from: string; to: string } {
  const today = formatAddisAbabaDateISO();
  return {
    from: `${today.slice(0, 7)}-01`,
    to: today,
  };
}

/**
 * Maps `dashboard_overview(p_from, p_to)` RPC response to `DashboardSummaryDTO`.
 * - Preserves `null` masked profit/cost values as `undefined` (never coerced to `0`).
 * - Zero-fills missing calendar dates across `range.from..range.to` for continuous chart rendering.
 */
export function mapDashboardOverviewResponse(
  raw: unknown,
  requestedRange?: { from: string; to: string },
): DashboardSummaryDTO {
  const d = (raw ?? {}) as Record<string, unknown>;
  const rangeObj = (d.range ?? {}) as Record<string, unknown>;
  const fallbackRange = requestedRange ?? defaultMonthRange();
  const from = typeof rangeObj.from === 'string' && rangeObj.from ? rangeObj.from : fallbackRange.from;
  const to = typeof rangeObj.to === 'string' && rangeObj.to ? rangeObj.to : fallbackRange.to;

  const totals = (d.totals ?? {}) as Record<string, unknown>;
  const canSeeProfit = Boolean(d.can_see_profit);

  const byDayRaw = Array.isArray(d.by_day) ? d.by_day : [];
  const dayLookup = new Map<string, { revenue: number; cash: number }>();
  for (const item of byDayRaw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const dateKey = typeof row.date === 'string' ? row.date : '';
    if (!dateKey) continue;
    dayLookup.set(dateKey, {
      revenue: Number(row.revenue ?? 0),
      cash: Number(row.cash ?? 0),
    });
  }

  const allDates = enumerateDateRangeISO(from, to, DASHBOARD_MAX_DAYS);
  const series = allDates.map((dateStr) => {
    const entry = dayLookup.get(dateStr);
    let label = dateStr;
    try {
      label = format(parseISO(dateStr), 'MMM d');
    } catch {
      label = dateStr;
    }
    return {
      date: dateStr,
      period: label,
      revenue: entry?.revenue ?? 0,
      cash: entry?.cash ?? 0,
    };
  });

  const bestSellersRaw = Array.isArray(d.best_sellers) ? d.best_sellers : [];
  const bestSellingModels = bestSellersRaw
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((item) => {
      const brand = typeof item.brand === 'string' ? item.brand.trim() : '';
      const modelName = typeof item.model_name === 'string' ? item.model_name.trim() : '';
      return {
        model: `${brand} ${modelName}`.trim() || 'Model',
        units: Number(item.units ?? 0),
        revenue: Number(item.revenue ?? 0),
      };
    });

  const stockRaw = Array.isArray(d.stock_by_status) ? d.stock_by_status : [];
  const stockByStatus = stockRaw
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((item) => {
      const rawStatus = typeof item.status === 'string' ? item.status.trim().toLowerCase() : '';
      const value = toNullableNumber(item.value);
      return {
        status: STOCK_STATUS_LABELS[rawStatus] ?? rawStatus,
        count: Number(item.count ?? 0),
        ...(value !== undefined ? { value } : {}),
      };
    });

  const grossProfit = canSeeProfit ? toNullableNumber(totals.gross_profit) : undefined;
  const netProfit = canSeeProfit ? toNullableNumber(totals.net_profit) : undefined;
  const inventoryValue = toNullableNumber(totals.inventory_value);

  return {
    range: { from, to },
    can_see_profit: canSeeProfit,
    bikes_sold: Number(totals.bikes_sold ?? 0),
    revenue: Number(totals.revenue ?? 0),
    cash_collected: Number(totals.cash_collected ?? 0),
    expenses: Number(totals.expenses ?? 0),
    gross_profit: grossProfit,
    net_profit: netProfit,
    outstanding_customer_balances: Number(totals.customer_balances ?? 0),
    open_sales_count: Number(totals.open_sales ?? 0),
    overdue_sales_count: Number(totals.overdue_sales ?? 0),
    overdue_installments_count: Number(totals.overdue_installments ?? 0),
    supplier_balances_owed: Number(totals.supplier_balances ?? 0),
    inventory_value_at_cost: inventoryValue,
    pending_discount_approvals: 0,
    pending_return_approvals: 0,
    followups_due_count: 0,
    revenue_vs_cash_series: series,
    best_selling_models: bestSellingModels,
    stock_by_status: stockByStatus,
  };
}

export function mapSupabaseDashboardError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'dashboard',
    recordLabel: 'Dashboard overview',
    onSessionExpired,
    permissionDeniedMessage: 'You do not have permission to view the dashboard.',
    hintFieldMap: { date_range: 'date_range' },
    validationFallback: 'Invalid date range for dashboard overview.',
  });
}

export const supabaseDashboardService = {
  async getDashboardSummary(period?: DatePeriodFilter): Promise<DashboardSummaryDTO> {
    const defaults = defaultMonthRange();
    const from = period?.startDate?.trim() || defaults.from;
    const to = period?.endDate?.trim() || defaults.to;

    const validationError = validateDateRange(from, to, {
      maxDays: DASHBOARD_MAX_DAYS,
      requireBoth: true,
    });
    if (validationError) {
      throw new ServiceError(validationError, 400, '23514', 'date_range');
    }

    let data: unknown = null;
    let error: unknown = null;

    try {
      const res = await supabase.rpc('dashboard_overview', {
        p_from: from,
        p_to: to,
      });
      data = res.data;
      error = res.error;
    } catch (err) {
      throw mapSupabaseDashboardError(err, handleSupabaseSessionExpired);
    }

    if (error) {
      throw mapSupabaseDashboardError(error, handleSupabaseSessionExpired);
    }

    return mapDashboardOverviewResponse(data, { from, to });
  },
};

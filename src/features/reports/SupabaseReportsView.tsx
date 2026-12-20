import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock } from 'lucide-react';
import { appConfig } from '@/config/app';
import { usePortalUser } from '@/hooks/useAuth';
import { formatAddisAbabaDateISO, formatDate, formatMoney } from '@/lib/format';
import { services } from '@/services';
import { ServiceError } from '@/services/mock/store';
import { REPORT_UNAVAILABLE_FOR_ROLE } from '@/services/supabase/adminModulesMapper';
import type { ExpenseCategory, ReportKey } from '@/types';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/StateViews';
import {
  DateRangeFilter,
  validateDateRange,
  type DatePreset,
} from '@/components/forms/DateRangeFilter';
import { ExportMenu } from '@/components/forms/ExportMenu';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import ForbiddenPage from '@/features/auth/ForbiddenPage';
import {
  buildSupabaseReportExcelSheets,
  REPORT_TRUNCATION_NOTICE,
} from './reportExportHelpers';

const ReportsChart = lazy(() => import('./ReportsChart'));

const REPORT_ORDER: ReportKey[] = [
  'sales',
  'cash',
  'receivables',
  'payables',
  'expenses',
  'profit',
  'stock',
];

const REPORT_LABELS: Record<ReportKey, string> = {
  sales: 'Sales',
  cash: 'Cash',
  receivables: 'Receivables',
  payables: 'Payables',
  expenses: 'Expenses',
  profit: 'Profit',
  stock: 'Stock',
};

const POINT_IN_TIME_TABS = new Set<ReportKey>(['receivables', 'payables', 'stock']);

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Rent',
  'Salaries',
  'Utilities',
  'Transport',
  'Marketing',
  'Maintenance',
  'Licenses and Taxes',
  'Other',
];

function isPermissionDenied(err: unknown): boolean {
  return err instanceof ServiceError && (err.status === 403 || err.code === '42501');
}

function getDefaultMonthRange(): {
  preset: DatePreset;
  startDate: string;
  endDate: string;
} {
  const today = formatAddisAbabaDateISO();
  return {
    preset: 'month',
    startDate: `${today.slice(0, 7)}-01`,
    endDate: today,
  };
}

function ReportErrorBlock({ err, onRetry }: { err: unknown; onRetry: () => void }) {
  if (isPermissionDenied(err)) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm font-medium text-foreground">{REPORT_UNAVAILABLE_FOR_ROLE}</p>
      </Card>
    );
  }
  return (
    <ErrorState
      message={err instanceof Error ? err.message : undefined}
      onRetry={onRetry}
    />
  );
}

function TruncationBanner() {
  return (
    <div
      role="status"
      className="flex items-center gap-2 rounded-input border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
      <span>{REPORT_TRUNCATION_NOTICE}</span>
    </div>
  );
}

export default function SupabaseReportsView() {
  const actor = usePortalUser();

  const [dateRange, setDateRange] = useState<{
    preset: DatePreset;
    startDate?: string;
    endDate?: string;
  }>(getDefaultMonthRange);
  const [activeTab, setActiveTab] = useState<ReportKey | null>(null);
  const [soldBy, setSoldBy] = useState('all');
  const [brand, setBrand] = useState('all');
  const [modelId, setModelId] = useState('all');
  const [expenseCategory, setExpenseCategory] = useState('all');

  const accessQuery = useQuery({
    queryKey: ['reports', 'access', actor.id, actor.role],
    queryFn: () => services.reports.getReportsAccess(actor),
  });

  const allowedTabs = useMemo(() => {
    const raw = accessQuery.data?.reports ?? [];
    return REPORT_ORDER.filter((k) => raw.includes(k));
  }, [accessQuery.data]);

  useEffect(() => {
    if (allowedTabs.length > 0 && (!activeTab || !allowedTabs.includes(activeTab))) {
      setActiveTab(allowedTabs[0]);
    }
  }, [allowedTabs, activeTab]);

  const currentTab: ReportKey | null =
    activeTab && allowedTabs.includes(activeTab) ? activeTab : allowedTabs[0] ?? null;

  const isPointInTime = currentTab ? POINT_IN_TIME_TABS.has(currentTab) : false;
  const dateRangeError = !isPointInTime
    ? validateDateRange(dateRange.startDate, dateRange.endDate)
    : null;

  const modelOptionsQuery = useQuery({
    queryKey: ['reports', 'model-options', actor.id, actor.role],
    queryFn: () => services.reports.getReportModelOptions(actor),
    enabled: currentTab === 'sales' || currentTab === 'stock',
  });

  const salesRepsQuery = useQuery({
    queryKey: ['sale-reps', actor.id, actor.role],
    queryFn: () => services.sales.listSalesReps(actor),
    enabled:
      currentTab === 'sales' &&
      (actor.role === 'owner' || actor.role === 'manager' || actor.role === 'cashier'),
  });

  const brands = useMemo(
    () => Array.from(new Set((modelOptionsQuery.data ?? []).map((m) => m.brand))).sort(),
    [modelOptionsQuery.data],
  );

  const filteredModels = useMemo(() => {
    const list = modelOptionsQuery.data ?? [];
    return brand === 'all' ? list : list.filter((m) => m.brand === brand);
  }, [modelOptionsQuery.data, brand]);

  const salesQuery = useQuery({
    queryKey: [
      'reports',
      'sales',
      actor.id,
      dateRange.startDate,
      dateRange.endDate,
      soldBy,
      brand,
      modelId,
    ],
    queryFn: () =>
      services.reports.getSalesReport(actor, {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        soldBy: soldBy === 'all' ? undefined : soldBy,
        brand: brand === 'all' ? undefined : brand,
        modelId: modelId === 'all' ? undefined : modelId,
      }),
    enabled: currentTab === 'sales' && !dateRangeError,
  });

  const cashQuery = useQuery({
    queryKey: ['reports', 'cash', actor.id, dateRange.startDate, dateRange.endDate],
    queryFn: () =>
      services.reports.getCashReport(actor, {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      }),
    enabled: currentTab === 'cash' && !dateRangeError,
  });

  const receivablesQuery = useQuery({
    queryKey: ['reports', 'receivables', actor.id],
    queryFn: () => services.reports.getReceivablesReport(actor),
    enabled: currentTab === 'receivables',
  });

  const payablesQuery = useQuery({
    queryKey: ['reports', 'payables', actor.id],
    queryFn: () => services.reports.getPayablesReport(actor),
    enabled: currentTab === 'payables',
  });

  const expensesQuery = useQuery({
    queryKey: [
      'reports',
      'expenses',
      actor.id,
      dateRange.startDate,
      dateRange.endDate,
      expenseCategory,
    ],
    queryFn: () =>
      services.reports.getExpensesReport(actor, {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        category:
          expenseCategory === 'all' ? undefined : (expenseCategory as ExpenseCategory),
      }),
    enabled: currentTab === 'expenses' && !dateRangeError,
  });

  const profitQuery = useQuery({
    queryKey: ['reports', 'profit', actor.id, dateRange.startDate, dateRange.endDate],
    queryFn: () =>
      services.reports.getProfitReport(actor, {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      }),
    enabled: currentTab === 'profit' && !dateRangeError,
  });

  const stockQuery = useQuery({
    queryKey: ['reports', 'stock', actor.id, actor.role],
    queryFn: () => services.reports.getStockReport(actor),
    enabled: currentTab === 'stock',
  });

  if (accessQuery.isLoading) return <PageSkeleton rows={6} />;
  if (accessQuery.isError) {
    if (isPermissionDenied(accessQuery.error)) {
      return <ForbiddenPage />;
    }
    return (
      <ErrorState
        message={accessQuery.error instanceof Error ? accessQuery.error.message : undefined}
        onRetry={() => accessQuery.refetch()}
      />
    );
  }
  if (!accessQuery.data || allowedTabs.length === 0 || !currentTab) {
    return <ForbiddenPage />;
  }

  const isActiveTruncated =
    (currentTab === 'sales' && Boolean(salesQuery.data?.rows_truncated)) ||
    (currentTab === 'cash' && Boolean(cashQuery.data?.rows_truncated)) ||
    (currentTab === 'receivables' && Boolean(receivablesQuery.data?.rows_truncated)) ||
    (currentTab === 'payables' && Boolean(payablesQuery.data?.rows_truncated)) ||
    (currentTab === 'expenses' && Boolean(expensesQuery.data?.rows_truncated)) ||
    (currentTab === 'stock' && Boolean(stockQuery.data?.rows_truncated));

  const getExcelSheets = () =>
    buildSupabaseReportExcelSheets({
      tab: currentTab,
      sales: salesQuery.data,
      cash: cashQuery.data,
      receivables: receivablesQuery.data,
      payables: payablesQuery.data,
      expenses: expensesQuery.data,
      profit: profitQuery.data,
      stock: stockQuery.data,
    });

  return (
    <div className="space-y-6">
      <div className="print-only border-b border-gray-300 pb-3 mb-4">
        <h1 className="text-xl font-bold">{appConfig.brand.name} — {REPORT_LABELS[currentTab]} Report</h1>
        <p className="text-xs text-gray-600">
          {isPointInTime
            ? 'As of today'
            : `Period: ${dateRange.startDate ?? 'Start'} to ${dateRange.endDate ?? 'Today'}`}{' '}
          · Generated {new Date().toLocaleString()}
        </p>
        {isActiveTruncated && (
          <p className="mt-1 text-xs font-semibold text-amber-800">
            {REPORT_TRUNCATION_NOTICE}
          </p>
        )}
      </div>

      <PageHeader
        title={allowedTabs.length === 1 && currentTab === 'stock' ? 'Stock Report' : 'Dealership Reports'}
        description="Live database-scoped reporting with PDF print layout and Excel export."
        actions={
          <div className="no-print flex items-center gap-2">
            {isPointInTime && (
              <Badge variant="outline" className="gap-1">
                <CalendarClock className="h-3.5 w-3.5" />
                As of today
              </Badge>
            )}
            <ExportMenu
              filename={`${appConfig.brand.exportPrefix}-report-${currentTab}`}
              getExcelSheets={getExcelSheets}
            />
          </div>
        }
      />

      <Tabs
        value={currentTab}
        onValueChange={(v) => setActiveTab(v as ReportKey)}
        className="space-y-6"
      >
        <TabsList className="no-print flex flex-wrap h-auto gap-1">
          {allowedTabs.map((key) => (
            <TabsTrigger key={key} value={key}>
              {REPORT_LABELS[key]}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* Shared Filter Bar */}
        {(!isPointInTime || currentTab === 'stock') && (
          <Card className="no-print p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              {!isPointInTime && (
                <DateRangeFilter
                  preset={dateRange.preset}
                  startDate={dateRange.startDate}
                  endDate={dateRange.endDate}
                  showYear
                  error={dateRangeError}
                  onChange={setDateRange}
                />
              )}

              {currentTab === 'sales' && (
                <>
                  <Select value={soldBy} onValueChange={setSoldBy}>
                    <SelectTrigger className="w-[180px]" aria-label="Filter by employee">
                      <SelectValue placeholder="All Employees" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Employees</SelectItem>
                      {(salesRepsQuery.data ?? []).map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select
                    value={brand}
                    onValueChange={(v) => {
                      setBrand(v);
                      setModelId('all');
                    }}
                  >
                    <SelectTrigger className="w-[150px]" aria-label="Filter by brand">
                      <SelectValue placeholder="All Brands" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Brands</SelectItem>
                      {brands.map((b) => (
                        <SelectItem key={b} value={b}>
                          {b}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select value={modelId} onValueChange={setModelId}>
                    <SelectTrigger className="w-[180px]" aria-label="Filter by model">
                      <SelectValue placeholder="All Models" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Models</SelectItem>
                      {filteredModels.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.brand} {m.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </>
              )}

              {currentTab === 'expenses' && (
                <Select value={expenseCategory} onValueChange={setExpenseCategory}>
                  <SelectTrigger className="w-[190px]" aria-label="Filter by expense category">
                    <SelectValue placeholder="All Categories" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Categories</SelectItem>
                    {EXPENSE_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {currentTab === 'stock' && (
                <div className="flex flex-wrap items-center gap-3">
                  <Select value="all" disabled>
                    <SelectTrigger className="w-[150px]" aria-label="Brand filter unavailable">
                      <SelectValue placeholder="All Brands" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Brands</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value="all" disabled>
                    <SelectTrigger className="w-[180px]" aria-label="Model filter unavailable">
                      <SelectValue placeholder="All Models" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Models</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Brand and model filters are not supported by the stock report yet.
                  </p>
                </div>
              )}
            </div>
          </Card>
        )}

        {/* SALES TAB */}
        {allowedTabs.includes('sales') && (
          <TabsContent value="sales" className="space-y-6">
            {salesQuery.isLoading ? (
              <PageSkeleton rows={5} />
            ) : salesQuery.isError ? (
              <ReportErrorBlock err={salesQuery.error} onRetry={() => salesQuery.refetch()} />
            ) : salesQuery.data ? (
              <>
                {salesQuery.data.rows_truncated && <TruncationBanner />}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Bikes Sold
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                      {salesQuery.data.totals.bikes_sold}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Revenue
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold">
                      <Money amount={salesQuery.data.totals.revenue} formulaKey="revenue" />
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Discounts
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold">
                      <Money amount={salesQuery.data.totals.discount_total} />
                    </p>
                  </Card>
                  {salesQuery.data.totals.cost_total !== null && (
                    <Card className="p-4">
                      <p className="text-xs font-semibold uppercase text-muted-foreground">
                        Cost of Bikes
                      </p>
                      <p className="mt-1 font-heading text-2xl font-bold">
                        <Money amount={salesQuery.data.totals.cost_total} />
                      </p>
                    </Card>
                  )}
                  {salesQuery.data.totals.gross_profit !== null && (
                    <Card className="p-4">
                      <p className="text-xs font-semibold uppercase text-muted-foreground">
                        Gross Profit
                      </p>
                      <p className="mt-1 font-heading text-2xl font-bold text-success">
                        <Money
                          amount={salesQuery.data.totals.gross_profit}
                          formulaKey="grossProfit"
                        />
                      </p>
                    </Card>
                  )}
                </div>

                <Suspense fallback={<Skeleton className="h-64 w-full" />}>
                  <ReportsChart
                    title="Revenue by Day"
                    data={salesQuery.data.by_day.map((d) => ({ name: d.date, value: d.revenue }))}
                    dataKey="Revenue"
                  />
                </Suspense>

                <Card>
                  <CardHeader>
                    <CardTitle>Best-Selling Models</CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    {salesQuery.data.by_model.length === 0 ? (
                      <EmptyState title="No completed sales in this period" />
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                          <tr>
                            <th className="py-2 pr-4">Model</th>
                            <th className="py-2 pr-4">Units</th>
                            <th className="py-2 pr-4">Revenue</th>
                            {salesQuery.data.totals.gross_profit !== null && (
                              <th className="py-2">Gross Profit</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {salesQuery.data.by_model.map((m) => (
                            <tr key={`${m.brand}-${m.model_name}`}>
                              <td className="py-2 pr-4 font-medium">
                                {m.brand} {m.model_name}
                              </td>
                              <td className="py-2 pr-4 tabular-nums">{m.units}</td>
                              <td className="py-2 pr-4">{formatMoney(m.revenue)}</td>
                              {salesQuery.data!.totals.gross_profit !== null && (
                                <td className="py-2 font-semibold text-success">
                                  {m.gross_profit !== null ? formatMoney(m.gross_profit) : '—'}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Sales per Employee</CardTitle>
                    <p className="text-xs text-muted-foreground">
                      Cash collected per employee is not available from the sales report yet.
                    </p>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    {salesQuery.data.by_employee.length === 0 ? (
                      <EmptyState title="No employee sales in this period" />
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                          <tr>
                            <th className="py-2 pr-4">Employee</th>
                            <th className="py-2 pr-4">Units</th>
                            <th className="py-2 pr-4">Revenue</th>
                            {salesQuery.data.totals.gross_profit !== null && (
                              <th className="py-2">Gross Profit</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {salesQuery.data.by_employee.map((e) => (
                            <tr key={e.sold_by}>
                              <td className="py-2 pr-4 font-medium">{e.sold_by_name}</td>
                              <td className="py-2 pr-4 tabular-nums">{e.units}</td>
                              <td className="py-2 pr-4">{formatMoney(e.revenue)}</td>
                              {salesQuery.data!.totals.gross_profit !== null && (
                                <td className="py-2 font-semibold text-success">
                                  {e.gross_profit !== null ? formatMoney(e.gross_profit) : '—'}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Completed Sales Detail</CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    {salesQuery.data.rows.length === 0 ? (
                      <EmptyState title="No sales rows for these filters" />
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                          <tr>
                            <th className="py-2 pr-4">Sale No</th>
                            <th className="py-2 pr-4">Sold On</th>
                            <th className="py-2 pr-4">Customer</th>
                            <th className="py-2 pr-4">Bike</th>
                            <th className="py-2 pr-4">VIN</th>
                            <th className="py-2 pr-4">Sold By</th>
                            <th className="py-2 pr-4">List</th>
                            <th className="py-2 pr-4">Discount</th>
                            <th className="py-2 pr-4">Final</th>
                            {salesQuery.data.totals.cost_total !== null && (
                              <th className="py-2 pr-4">Cost</th>
                            )}
                            {salesQuery.data.totals.gross_profit !== null && (
                              <th className="py-2">Gross Profit</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {salesQuery.data.rows.map((r) => (
                            <tr key={r.sale_id}>
                              <td className="py-2 pr-4 font-mono text-xs">{r.sale_no}</td>
                              <td className="py-2 pr-4 text-xs whitespace-nowrap">
                                {formatDate(r.sold_on)}
                              </td>
                              <td className="py-2 pr-4">{r.customer_name}</td>
                              <td className="py-2 pr-4">
                                {r.brand} {r.model_name}
                              </td>
                              <td className="py-2 pr-4 font-mono text-xs">{r.vin}</td>
                              <td className="py-2 pr-4">{r.sold_by_name}</td>
                              <td className="py-2 pr-4">{formatMoney(r.list_price)}</td>
                              <td className="py-2 pr-4">{formatMoney(r.discount)}</td>
                              <td className="py-2 pr-4 font-semibold">
                                {formatMoney(r.final_price)}
                              </td>
                              {salesQuery.data!.totals.cost_total !== null && (
                                <td className="py-2 pr-4">
                                  {r.bike_cost !== null ? formatMoney(r.bike_cost) : '—'}
                                </td>
                              )}
                              {salesQuery.data!.totals.gross_profit !== null && (
                                <td className="py-2 font-semibold text-success">
                                  {r.gross_profit !== null ? formatMoney(r.gross_profit) : '—'}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </CardContent>
                </Card>
              </>
            ) : null}
          </TabsContent>
        )}

        {/* CASH TAB */}
        {allowedTabs.includes('cash') && (
          <TabsContent value="cash" className="space-y-6">
            {cashQuery.isLoading ? (
              <PageSkeleton rows={5} />
            ) : cashQuery.isError ? (
              <ReportErrorBlock err={cashQuery.error} onRetry={() => cashQuery.refetch()} />
            ) : cashQuery.data ? (
              <>
                {cashQuery.data.rows_truncated && <TruncationBanner />}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Payments Received
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold">
                      <Money amount={cashQuery.data.totals.received} />
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Refunds
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold text-danger">
                      <Money amount={cashQuery.data.totals.refunds} />
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Cash Collected
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold">
                      <Money
                        amount={cashQuery.data.totals.cash_collected}
                        formulaKey="cashCollected"
                      />
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Payments Count
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                      {cashQuery.data.totals.payments_count}
                    </p>
                  </Card>
                </div>

                <Suspense fallback={<Skeleton className="h-64 w-full" />}>
                  <ReportsChart
                    title="Net Cash Collected by Day"
                    data={cashQuery.data.by_day.map((d) => ({ name: d.date, value: d.net }))}
                    dataKey="Net Cash"
                    color="#2F6FDE"
                    colorBySign
                  />
                </Suspense>

                <Card>
                  <CardHeader>
                    <CardTitle>By Payment Method</CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="py-2 pr-4">Method</th>
                          <th className="py-2 pr-4">Received</th>
                          <th className="py-2 pr-4">Refunds</th>
                          <th className="py-2">Net</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {cashQuery.data.by_method.map((m) => (
                          <tr key={m.method}>
                            <td className="py-2 pr-4 capitalize font-medium">{m.method}</td>
                            <td className="py-2 pr-4">{formatMoney(m.received)}</td>
                            <td className="py-2 pr-4 text-danger">{formatMoney(m.refunds)}</td>
                            <td className="py-2 font-semibold">{formatMoney(m.net)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Payments & Refunds in Period</CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    {cashQuery.data.rows.length === 0 ? (
                      <EmptyState title="No payments in this period" />
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                          <tr>
                            <th className="py-2 pr-4">Receipt</th>
                            <th className="py-2 pr-4">Date</th>
                            <th className="py-2 pr-4">Sale No</th>
                            <th className="py-2 pr-4">Customer</th>
                            <th className="py-2 pr-4">Method</th>
                            <th className="py-2 pr-4">Reference</th>
                            <th className="py-2 pr-4">Amount</th>
                            <th className="py-2">Received By</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {cashQuery.data.rows.map((r) => (
                            <tr key={r.receipt_no}>
                              <td className="py-2 pr-4 font-mono text-xs">{r.receipt_no}</td>
                              <td className="py-2 pr-4 text-xs whitespace-nowrap">
                                {formatDate(r.paid_on)}
                              </td>
                              <td className="py-2 pr-4 font-mono text-xs">{r.sale_no}</td>
                              <td className="py-2 pr-4">{r.customer_name}</td>
                              <td className="py-2 pr-4 capitalize">{r.method}</td>
                              <td className="py-2 pr-4 font-mono text-xs">
                                {r.reference_no ?? '—'}
                              </td>
                              <td className="py-2 pr-4">
                                <Money amount={r.amount} highlightRefund className="font-semibold" />
                              </td>
                              <td className="py-2 text-xs">{r.received_by_name}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </CardContent>
                </Card>
              </>
            ) : null}
          </TabsContent>
        )}

        {/* RECEIVABLES TAB */}
        {allowedTabs.includes('receivables') && (
          <TabsContent value="receivables" className="space-y-6">
            {receivablesQuery.isLoading ? (
              <PageSkeleton rows={5} />
            ) : receivablesQuery.isError ? (
              <ReportErrorBlock
                err={receivablesQuery.error}
                onRetry={() => receivablesQuery.refetch()}
              />
            ) : receivablesQuery.data ? (
              <>
                {receivablesQuery.data.rows_truncated && <TruncationBanner />}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Total Outstanding
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold">
                      <Money
                        amount={receivablesQuery.data.totals.total_outstanding}
                        formulaKey="customerOwes"
                      />
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Open Sales
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                      {receivablesQuery.data.totals.open_sales}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Overdue Sales
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold text-danger tabular-nums">
                      {receivablesQuery.data.totals.overdue_sales}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Overdue Installments
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold text-danger tabular-nums">
                      {receivablesQuery.data.totals.overdue_installments}
                    </p>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle>Open Customer Receivables</CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    {receivablesQuery.data.rows.length === 0 ? (
                      <EmptyState title="No open receivables" />
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                          <tr>
                            <th className="py-2 pr-4">Sale No</th>
                            <th className="py-2 pr-4">Customer</th>
                            <th className="py-2 pr-4">Motorcycle</th>
                            <th className="py-2 pr-4">Final Price</th>
                            <th className="py-2 pr-4">Paid</th>
                            <th className="py-2 pr-4">Balance</th>
                            <th className="py-2 pr-4">Approval / Status</th>
                            <th className="py-2 pr-4">Overdue</th>
                            <th className="py-2">Next Due</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {receivablesQuery.data.rows.map((r) => (
                            <tr key={r.sale_id}>
                              <td className="py-2 pr-4 font-mono text-xs">{r.sale_no}</td>
                              <td className="py-2 pr-4">
                                <p className="font-medium">{r.customer_name}</p>
                                {r.customer_phone && (
                                  <p className="text-xs text-muted-foreground">
                                    {r.customer_phone}
                                  </p>
                                )}
                              </td>
                              <td className="py-2 pr-4">
                                <p>
                                  {r.brand} {r.model_name}
                                </p>
                                <p className="font-mono text-xs text-muted-foreground">{r.vin}</p>
                              </td>
                              <td className="py-2 pr-4">{formatMoney(r.final_price)}</td>
                              <td className="py-2 pr-4">{formatMoney(r.paid)}</td>
                              <td className="py-2 pr-4 font-semibold">{formatMoney(r.balance)}</td>
                              <td className="py-2 pr-4">
                                <div className="flex flex-wrap gap-1">
                                  <Badge variant="outline" className="capitalize">
                                    {r.status}
                                  </Badge>
                                  {r.discount_approval === 'pending' && (
                                    <Badge
                                      variant="outline"
                                      className="border-amber-300 bg-amber-50 text-amber-800"
                                    >
                                      Awaiting approval
                                    </Badge>
                                  )}
                                </div>
                              </td>
                              <td className="py-2 pr-4 tabular-nums">
                                {r.overdue_installments > 0 ? (
                                  <span className="font-semibold text-danger">
                                    {r.overdue_installments}
                                  </span>
                                ) : (
                                  0
                                )}
                              </td>
                              <td className="py-2 text-xs whitespace-nowrap">
                                {formatDate(r.next_due_date)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </CardContent>
                </Card>
              </>
            ) : null}
          </TabsContent>
        )}

        {/* PAYABLES TAB */}
        {allowedTabs.includes('payables') && (
          <TabsContent value="payables" className="space-y-6">
            {payablesQuery.isLoading ? (
              <PageSkeleton rows={5} />
            ) : payablesQuery.isError ? (
              <ReportErrorBlock
                err={payablesQuery.error}
                onRetry={() => payablesQuery.refetch()}
              />
            ) : payablesQuery.data ? (
              <>
                {payablesQuery.data.rows_truncated && <TruncationBanner />}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Total Payable
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold">
                      <Money
                        amount={payablesQuery.data.totals.total_payable}
                        formulaKey="weOweSupplier"
                      />
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Open Purchase Orders
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                      {payablesQuery.data.totals.open_orders}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Suppliers Owed
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                      {payablesQuery.data.totals.suppliers}
                    </p>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle>Payables by Supplier</CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    {payablesQuery.data.by_supplier.length === 0 ? (
                      <EmptyState title="No supplier balances owed" />
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                          <tr>
                            <th className="py-2 pr-4">Supplier</th>
                            <th className="py-2">Balance Owed</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {payablesQuery.data.by_supplier.map((s) => (
                            <tr key={s.supplier_id}>
                              <td className="py-2 pr-4 font-medium">{s.supplier_name}</td>
                              <td className="py-2 font-semibold">{formatMoney(s.balance)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Open Purchase Orders</CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    {payablesQuery.data.rows.length === 0 ? (
                      <EmptyState title="No unpaid purchase orders" />
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                          <tr>
                            <th className="py-2 pr-4">PO Number</th>
                            <th className="py-2 pr-4">Supplier</th>
                            <th className="py-2 pr-4">Order Date</th>
                            <th className="py-2 pr-4">Status</th>
                            <th className="py-2 pr-4">Total</th>
                            <th className="py-2 pr-4">Paid</th>
                            <th className="py-2">Balance</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {payablesQuery.data.rows.map((r) => (
                            <tr key={r.po_id}>
                              <td className="py-2 pr-4 font-mono text-xs">{r.po_number}</td>
                              <td className="py-2 pr-4">{r.supplier_name}</td>
                              <td className="py-2 pr-4 text-xs whitespace-nowrap">
                                {formatDate(r.order_date)}
                              </td>
                              <td className="py-2 pr-4 capitalize">
                                <Badge variant="outline">{r.status.replace(/_/g, ' ')}</Badge>
                              </td>
                              <td className="py-2 pr-4">{formatMoney(r.total)}</td>
                              <td className="py-2 pr-4">{formatMoney(r.paid)}</td>
                              <td className="py-2 font-semibold">{formatMoney(r.balance)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </CardContent>
                </Card>
              </>
            ) : null}
          </TabsContent>
        )}

        {/* EXPENSES TAB */}
        {allowedTabs.includes('expenses') && (
          <TabsContent value="expenses" className="space-y-6">
            {expensesQuery.isLoading ? (
              <PageSkeleton rows={5} />
            ) : expensesQuery.isError ? (
              <ReportErrorBlock
                err={expensesQuery.error}
                onRetry={() => expensesQuery.refetch()}
              />
            ) : expensesQuery.data ? (
              <>
                {expensesQuery.data.rows_truncated && <TruncationBanner />}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Total Expenses
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold">
                      <Money amount={expensesQuery.data.totals.total} formulaKey="expenses" />
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Active Count
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                      {expensesQuery.data.totals.count}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Voided Excluded
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-muted-foreground">
                      {expensesQuery.data.totals.voided_count}
                    </p>
                  </Card>
                </div>

                <Suspense fallback={<Skeleton className="h-64 w-full" />}>
                  <ReportsChart
                    title="Expenses by Category"
                    data={expensesQuery.data.by_category.map((c) => ({
                      name: c.category,
                      value: c.total,
                    }))}
                    dataKey="Expenses"
                  />
                </Suspense>

                <Card>
                  <CardHeader>
                    <CardTitle>Non-Voided Expenses</CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    {expensesQuery.data.rows.length === 0 ? (
                      <EmptyState title="No expenses in this period" />
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                          <tr>
                            <th className="py-2 pr-4">Date</th>
                            <th className="py-2 pr-4">Category</th>
                            <th className="py-2 pr-4">Note</th>
                            <th className="py-2 pr-4">Recorded By</th>
                            <th className="py-2">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {expensesQuery.data.rows.map((r) => (
                            <tr key={r.id}>
                              <td className="py-2 pr-4 text-xs whitespace-nowrap">
                                {formatDate(r.expense_date)}
                              </td>
                              <td className="py-2 pr-4">
                                <Badge variant="outline">{r.category}</Badge>
                              </td>
                              <td className="py-2 pr-4">{r.note || '—'}</td>
                              <td className="py-2 pr-4 text-xs">{r.recorded_by_name}</td>
                              <td className="py-2 font-semibold">{formatMoney(r.amount)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </CardContent>
                </Card>
              </>
            ) : null}
          </TabsContent>
        )}

        {/* PROFIT TAB */}
        {allowedTabs.includes('profit') && (
          <TabsContent value="profit" className="space-y-6">
            {profitQuery.isLoading ? (
              <PageSkeleton rows={5} />
            ) : profitQuery.isError ? (
              <ReportErrorBlock err={profitQuery.error} onRetry={() => profitQuery.refetch()} />
            ) : profitQuery.data ? (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Revenue
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold">
                      <Money amount={profitQuery.data.totals.revenue} formulaKey="revenue" />
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Cost of Bikes
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold">
                      <Money amount={profitQuery.data.totals.cost_of_bikes} />
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Gross Profit
                    </p>
                    <p
                      className={`mt-1 font-heading text-2xl font-bold ${
                        profitQuery.data.totals.gross_profit < 0
                          ? 'text-danger'
                          : 'text-success'
                      }`}
                    >
                      <Money
                        amount={profitQuery.data.totals.gross_profit}
                        formulaKey="grossProfit"
                      />
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Expenses
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold">
                      <Money amount={profitQuery.data.totals.expenses} formulaKey="expenses" />
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Net Profit
                    </p>
                    <p
                      className={`mt-1 font-heading text-2xl font-bold ${
                        profitQuery.data.totals.net_profit < 0 ? 'text-danger' : 'text-success'
                      }`}
                    >
                      <Money
                        amount={profitQuery.data.totals.net_profit}
                        formulaKey="netProfit"
                      />
                    </p>
                  </Card>
                </div>

                <Suspense fallback={<Skeleton className="h-64 w-full" />}>
                  <ReportsChart
                    title="Net Profit by Day"
                    data={profitQuery.data.by_day.map((d) => ({
                      name: d.date,
                      value: d.net_profit,
                    }))}
                    dataKey="Net Profit"
                    color="#12B76A"
                    colorBySign
                  />
                </Suspense>

                <Card>
                  <CardHeader>
                    <CardTitle>Daily Profit Breakdown</CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    {profitQuery.data.by_day.length === 0 ? (
                      <EmptyState title="No profit activity in this period" />
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                          <tr>
                            <th className="py-2 pr-4">Date</th>
                            <th className="py-2 pr-4">Revenue</th>
                            <th className="py-2 pr-4">Gross Profit</th>
                            <th className="py-2 pr-4">Expenses</th>
                            <th className="py-2">Net Profit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {profitQuery.data.by_day.map((d) => (
                            <tr key={d.date}>
                              <td className="py-2 pr-4 text-xs whitespace-nowrap">
                                {formatDate(d.date)}
                              </td>
                              <td className="py-2 pr-4">{formatMoney(d.revenue)}</td>
                              <td className="py-2 pr-4">{formatMoney(d.gross_profit)}</td>
                              <td className="py-2 pr-4">{formatMoney(d.expenses)}</td>
                              <td
                                className={`py-2 font-semibold ${
                                  d.net_profit < 0 ? 'text-danger' : 'text-success'
                                }`}
                              >
                                {formatMoney(d.net_profit)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </CardContent>
                </Card>
              </>
            ) : null}
          </TabsContent>
        )}

        {/* STOCK TAB */}
        {allowedTabs.includes('stock') && (
          <TabsContent value="stock" className="space-y-6">
            {stockQuery.isLoading ? (
              <PageSkeleton rows={5} />
            ) : stockQuery.isError ? (
              <ReportErrorBlock err={stockQuery.error} onRetry={() => stockQuery.refetch()} />
            ) : stockQuery.data ? (
              (() => {
                const stock = stockQuery.data;
                const showInventoryValue = stock.totals.inventory_value !== null;
                const showStatusValue = stock.by_status.some((s) => s.value !== null);
                const showAgingValue = stock.aging.some((a) => a.value !== null);
                const showListPrice = stock.rows.some((r) => r.list_price !== null);
                const showCost = stock.rows.some((r) => r.cost !== null);
                const showDaysInStock = stock.rows.some((r) => r.days_in_stock !== null);

                return (
                  <>
                    {stock.rows_truncated && <TruncationBanner />}
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-4">
                      <Card className="p-4">
                        <p className="text-xs font-semibold uppercase text-muted-foreground">
                          Total Bikes
                        </p>
                        <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                          {stock.totals.bikes}
                        </p>
                      </Card>
                      <Card className="p-4">
                        <p className="text-xs font-semibold uppercase text-muted-foreground">
                          In Stock
                        </p>
                        <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                          {stock.totals.in_stock}
                        </p>
                      </Card>
                      <Card className="p-4">
                        <p className="text-xs font-semibold uppercase text-muted-foreground">
                          Reserved
                        </p>
                        <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                          {stock.totals.reserved}
                        </p>
                      </Card>
                      <Card className="p-4">
                        <p className="text-xs font-semibold uppercase text-muted-foreground">
                          In Transit
                        </p>
                        <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                          {stock.totals.in_transit}
                        </p>
                      </Card>
                      <Card className="p-4">
                        <p className="text-xs font-semibold uppercase text-muted-foreground">
                          Ordered
                        </p>
                        <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                          {stock.totals.ordered}
                        </p>
                      </Card>
                      <Card className="p-4">
                        <p className="text-xs font-semibold uppercase text-muted-foreground">
                          Workshop
                        </p>
                        <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                          {stock.totals.workshop}
                        </p>
                      </Card>
                      <Card className="p-4">
                        <p className="text-xs font-semibold uppercase text-muted-foreground">
                          Returned
                        </p>
                        <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                          {stock.totals.returned}
                        </p>
                      </Card>
                      {showInventoryValue && stock.totals.inventory_value !== null && (
                        <Card className="p-4">
                          <p className="text-xs font-semibold uppercase text-muted-foreground">
                            Inventory Value
                          </p>
                          <p className="mt-1 font-heading text-2xl font-bold">
                            <Money
                              amount={stock.totals.inventory_value}
                              formulaKey="inventoryValue"
                            />
                          </p>
                        </Card>
                      )}
                    </div>

                    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
                      <ReportsChart
                        title="Units by Status"
                        data={stock.by_status.map((s) => ({
                          name: s.status.replace(/_/g, ' '),
                          value: s.count,
                        }))}
                        dataKey="Units"
                        isMoney={false}
                        color="#2F6FDE"
                      />
                    </Suspense>

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                      <Card>
                        <CardHeader>
                          <CardTitle>By Status</CardTitle>
                        </CardHeader>
                        <CardContent className="overflow-x-auto">
                          <table className="w-full text-left text-sm">
                            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                              <tr>
                                <th className="py-2 pr-4">Status</th>
                                <th className="py-2 pr-4">Units</th>
                                {showStatusValue && <th className="py-2">Value</th>}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {stock.by_status.map((s) => (
                                <tr key={s.status}>
                                  <td className="py-2 pr-4 capitalize">
                                    {s.status.replace(/_/g, ' ')}
                                  </td>
                                  <td className="py-2 pr-4 tabular-nums">{s.count}</td>
                                  {showStatusValue && (
                                    <td className="py-2">
                                      {s.value !== null ? formatMoney(s.value) : '—'}
                                    </td>
                                  )}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader>
                          <CardTitle>By Location</CardTitle>
                        </CardHeader>
                        <CardContent className="overflow-x-auto">
                          <table className="w-full text-left text-sm">
                            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                              <tr>
                                <th className="py-2 pr-4">Location</th>
                                <th className="py-2">Units</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {stock.by_location.map((l) => (
                                <tr key={l.location}>
                                  <td className="py-2 pr-4">{l.location}</td>
                                  <td className="py-2 tabular-nums">{l.count}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader>
                          <CardTitle>Aging Buckets</CardTitle>
                        </CardHeader>
                        <CardContent className="overflow-x-auto">
                          <table className="w-full text-left text-sm">
                            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                              <tr>
                                <th className="py-2 pr-4">Bucket</th>
                                <th className="py-2 pr-4">Units</th>
                                {showAgingValue && <th className="py-2">Value</th>}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {stock.aging.map((a) => (
                                <tr key={a.bucket}>
                                  <td className="py-2 pr-4">{a.bucket}</td>
                                  <td className="py-2 pr-4 tabular-nums">{a.count}</td>
                                  {showAgingValue && (
                                    <td className="py-2">
                                      {a.value !== null ? formatMoney(a.value) : '—'}
                                    </td>
                                  )}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </CardContent>
                      </Card>
                    </div>

                    <Card>
                      <CardHeader>
                        <CardTitle>Stock Detail & Aging</CardTitle>
                      </CardHeader>
                      <CardContent className="overflow-x-auto">
                        {stock.rows.length === 0 ? (
                          <EmptyState title="No motorcycles in stock report" />
                        ) : (
                          <table className="w-full text-left text-sm">
                            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                              <tr>
                                <th className="py-2 pr-4">VIN</th>
                                <th className="py-2 pr-4">Model</th>
                                <th className="py-2 pr-4">Status</th>
                                <th className="py-2 pr-4">Location</th>
                                <th className="py-2 pr-4">Arrived On</th>
                                {showDaysInStock && <th className="py-2 pr-4">Days in Stock</th>}
                                {showListPrice && <th className="py-2 pr-4">List Price</th>}
                                {showCost && <th className="py-2">Cost</th>}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {stock.rows.map((r) => (
                                <tr key={r.vin}>
                                  <td className="py-2 pr-4 font-mono text-xs">{r.vin}</td>
                                  <td className="py-2 pr-4">
                                    {r.brand} {r.model_name} ({r.color}, {r.year})
                                  </td>
                                  <td className="py-2 pr-4 capitalize">
                                    <Badge variant="outline">{r.status.replace(/_/g, ' ')}</Badge>
                                  </td>
                                  <td className="py-2 pr-4">{r.location}</td>
                                  <td className="py-2 pr-4 text-xs whitespace-nowrap">
                                    {formatDate(r.arrived_on)}
                                  </td>
                                  {showDaysInStock && (
                                    <td className="py-2 pr-4 tabular-nums">
                                      {r.days_in_stock !== null ? r.days_in_stock : '—'}
                                    </td>
                                  )}
                                  {showListPrice && (
                                    <td className="py-2 pr-4">
                                      {r.list_price !== null ? formatMoney(r.list_price) : '—'}
                                    </td>
                                  )}
                                  {showCost && (
                                    <td className="py-2">
                                      {r.cost !== null ? formatMoney(r.cost) : '—'}
                                    </td>
                                  )}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </CardContent>
                    </Card>
                  </>
                );
              })()
            ) : null}
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

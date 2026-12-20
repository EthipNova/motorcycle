import { lazy, Suspense, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { appConfig, isReportsSupabaseEnabled } from '@/config/app';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate, formatMoney, minorToMajor } from '@/lib/format';
import type { ExcelSheetInput } from '@/lib/export';
import { listMockModelsForMockModules, services } from '@/services';
import type { Model } from '@/types';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, PageSkeleton } from '@/components/common/StateViews';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DateRangeFilter, resolvePresetDates, type DatePreset } from '@/components/forms/DateRangeFilter';
import { ExportMenu } from '@/components/forms/ExportMenu';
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
import SupabaseReportsView from './SupabaseReportsView';

const ReportsChart = lazy(() => import('./ReportsChart'));

export default function ReportsPage() {
  if (isReportsSupabaseEnabled()) {
    return <SupabaseReportsView />;
  }
  return <MockReportsPage />;
}

function MockReportsPage() {
  const actor = usePortalUser();
  const scope = permissions.getReportScope(actor.role);
  const canSeePrices = permissions.canViewPrices(actor.role);

  const [dateRange, setDateRange] = useState<{
    preset: DatePreset;
    startDate?: string;
    endDate?: string;
  }>(() => ({ preset: 'month', ...resolvePresetDates('month') }));
  const [soldBy, setSoldBy] = useState<string>('all');
  const [brand, setBrand] = useState<string>('all');
  const [modelId, setModelId] = useState<string>('all');

  const { data: report, isLoading, isError, refetch } = useQuery({
    queryKey: ['reports', actor.id, actor.role, dateRange, soldBy, brand, modelId],
    queryFn: () =>
      services.reports.getReports(actor, {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        soldBy: soldBy === 'all' ? undefined : soldBy,
        brand: brand === 'all' ? undefined : brand,
        modelId: modelId === 'all' ? undefined : modelId,
      }),
  });

  const { data: models = [] } = useQuery({
    queryKey: ['mock-models', actor.id, actor.role],
    queryFn: () => listMockModelsForMockModules(actor),
  });

  const { data: reps = [] } = useQuery({
    queryKey: ['sales-reps', actor.id],
    queryFn: () => services.users.listSalesReps(actor),
    enabled: scope === 'all',
  });

  const brands = useMemo(
    () => Array.from(new Set((models as Model[]).map((m) => m.brand))).sort(),
    [models],
  );

  const buildExcelSheets = (): ExcelSheetInput[] => {
    if (!report) return [];
    const sheets: ExcelSheetInput[] = [];

    if (report.sales_rows) {
      sheets.push({
        name: 'Sales',
        rows: report.sales_rows.map((s) => ({
          SaleNo: s.sale_no,
          Date: formatDate(s.created_at),
          Customer: s.customer_name,
          Bike: s.bike_label,
          VIN: s.bike_vin,
          FinalPriceETB: minorToMajor(s.final_price),
          PaidETB: minorToMajor(s.paid_amount),
          BalanceETB: minorToMajor(s.balance_due),
          Status: s.status,
          ...('gross_profit' in s && s.gross_profit !== undefined
            ? { GrossProfitETB: minorToMajor(s.gross_profit) }
            : {}),
        })),
      });
    }
    if (report.payments_rows) {
      sheets.push({
        name: 'Payments',
        rows: report.payments_rows.map((p) => ({
          ReceiptNo: p.receipt_no,
          Date: formatDate(p.paid_at),
          SaleNo: p.sale_no,
          Customer: p.customer_name,
          AmountETB: minorToMajor(p.amount),
          Method: p.method,
          Reference: p.reference_no ?? '',
          Refund: p.is_refund,
        })),
      });
    }
    if (report.expenses_rows) {
      sheets.push({
        name: 'Expenses',
        rows: report.expenses_rows.map((e) => ({
          Date: e.date,
          Category: e.category,
          Description: e.note,
          AmountETB: minorToMajor(e.amount),
          RecordedBy: e.recorded_by_name,
        })),
      });
    }
    if (report.stock_rows) {
      sheets.push({
        name: 'Stock',
        rows: report.stock_rows.map((b) => ({
          VIN: b.vin,
          Brand: b.brand,
          Model: b.model_name,
          Color: b.color,
          Status: b.status,
          Location: b.location,
          AgeDays: b.age_days,
          ...(canSeePrices && 'list_price' in b && b.list_price !== undefined
            ? { ListPriceETB: minorToMajor(b.list_price) }
            : {}),
        })),
      });
    }
    return sheets;
  };

  if (isLoading) return <PageSkeleton rows={6} />;
  if (isError || !report) return <ErrorState onRetry={() => refetch()} />;

  return (
    <div className="space-y-6">
      <div className="print-only border-b border-gray-300 pb-3 mb-4">
        <h1 className="text-xl font-bold">{appConfig.brand.name} — Dealership Report</h1>
        <p className="text-xs text-gray-600">
          Scope: {scope.toUpperCase()} · Generated {new Date().toLocaleString()}
        </p>
      </div>

      <PageHeader
        title={
          scope === 'stock'
            ? 'Stock Report'
            : scope === 'financial'
              ? 'Financial Report'
              : scope === 'own'
                ? 'My Sales Report'
                : 'Dealership Reports'
        }
        description="Filterable operational and financial reporting with PDF print layout and Excel export."
        actions={
          <div className="no-print">
            <ExportMenu filename={`${appConfig.brand.exportPrefix}-report-${scope}`} getExcelSheets={buildExcelSheets} />
          </div>
        }
      />

      {/* Filter Bar */}
      <Card className="no-print p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          {scope !== 'stock' && (
            <DateRangeFilter
              preset={dateRange.preset}
              startDate={dateRange.startDate}
              endDate={dateRange.endDate}
              onChange={setDateRange}
            />
          )}

          {scope === 'all' && (
            <Select value={soldBy} onValueChange={setSoldBy}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="All Employees" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Employees</SelectItem>
                {reps.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {(scope === 'all' || scope === 'stock' || scope === 'own') && (
            <>
              <Select value={brand} onValueChange={setBrand}>
                <SelectTrigger className="w-[150px]">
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
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Models" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Models</SelectItem>
                  {(models as Model[]).map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.brand} {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
        </div>
      </Card>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {report.summary.bikes_sold !== undefined && (
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Bikes Sold</p>
            <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
              {report.summary.bikes_sold}
            </p>
          </Card>
        )}
        {report.summary.revenue !== undefined && (
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Revenue</p>
            <p className="mt-1 font-heading text-2xl font-bold">
              <Money amount={report.summary.revenue} formulaKey="revenue" />
            </p>
          </Card>
        )}
        {report.summary.cash_collected !== undefined && (
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Cash Collected</p>
            <p className="mt-1 font-heading text-2xl font-bold">
              <Money amount={report.summary.cash_collected} formulaKey="cashCollected" />
            </p>
          </Card>
        )}
        {report.summary.gross_profit !== undefined && (
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Gross Profit</p>
            <p className="mt-1 font-heading text-2xl font-bold text-success">
              <Money amount={report.summary.gross_profit} formulaKey="grossProfit" />
            </p>
          </Card>
        )}
        {report.summary.net_profit !== undefined && (
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Net Profit</p>
            <p className="mt-1 font-heading text-2xl font-bold">
              <Money amount={report.summary.net_profit} formulaKey="netProfit" />
            </p>
          </Card>
        )}
        {report.summary.expenses_total !== undefined && (
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Expenses</p>
            <p className="mt-1 font-heading text-2xl font-bold">
              <Money amount={report.summary.expenses_total} formulaKey="expenses" />
            </p>
          </Card>
        )}
        {report.summary.receivables_total !== undefined && (
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Receivables</p>
            <p className="mt-1 font-heading text-2xl font-bold">
              <Money amount={report.summary.receivables_total} formulaKey="customerOwes" />
            </p>
          </Card>
        )}
        {report.summary.payables_total !== undefined && (
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Supplier Payables</p>
            <p className="mt-1 font-heading text-2xl font-bold">
              <Money amount={report.summary.payables_total} formulaKey="weOweSupplier" />
            </p>
          </Card>
        )}
        {report.summary.stock_count !== undefined && (
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Total Tracked Units</p>
            <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
              {report.summary.stock_count}
            </p>
          </Card>
        )}
      </div>

      {/* Storekeeper Stock-Only View */}
      {scope === 'stock' && report.stock_rows && (
        <div className="space-y-6">
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <ReportsChart
              title="Units by Status"
              data={['Ordered', 'In Transit', 'In Stock', 'Reserved', 'Sold', 'Returned', 'Workshop'].map(
                (st) => ({
                  name: st,
                  value: report.stock_rows!.filter((b) => b.status === st).length,
                }),
              )}
              dataKey="Units"
              isMoney={false}
              color="#2F6FDE"
            />
          </Suspense>

          <Card>
            <CardHeader>
              <CardTitle>Stock Aging & Location Table</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-4">VIN</th>
                    <th className="py-2 pr-4">Model</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Location</th>
                    <th className="py-2">Age Since Arrival</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {report.stock_rows.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-4 font-mono text-xs">{b.vin}</td>
                      <td className="py-2.5 pr-4 font-medium">
                        {b.brand} {b.model_name} ({b.color})
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusBadge status={b.status} />
                      </td>
                      <td className="py-2.5 pr-4">{b.location}</td>
                      <td className="py-2.5 tabular-nums">{b.age_days} days</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Cashier Financial-Only View */}
      {scope === 'financial' && (
        <Tabs defaultValue="payments">
          <TabsList className="no-print">
            <TabsTrigger value="payments">Cash & Payments</TabsTrigger>
            <TabsTrigger value="receivables">Customer Receivables</TabsTrigger>
            <TabsTrigger value="payables">Supplier Payables</TabsTrigger>
            <TabsTrigger value="expenses">Expenses</TabsTrigger>
          </TabsList>

          <TabsContent value="payments" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Payments & Refunds in Period</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4">Receipt</th>
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Customer</th>
                      <th className="py-2 pr-4">Method</th>
                      <th className="py-2">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(report.payments_rows ?? []).map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 pr-4 font-mono text-xs">{p.receipt_no}</td>
                        <td className="py-2 pr-4 text-xs">{formatDate(p.paid_at)}</td>
                        <td className="py-2 pr-4">{p.customer_name}</td>
                        <td className="py-2 pr-4 capitalize">{p.method}</td>
                        <td className="py-2">
                          <Money amount={p.amount} highlightRefund className="font-semibold" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="receivables">
            <Card>
              <CardHeader>
                <CardTitle>Open Customer Receivables</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4">Sale</th>
                      <th className="py-2 pr-4">Customer</th>
                      <th className="py-2 pr-4">Final Price</th>
                      <th className="py-2 pr-4">Paid</th>
                      <th className="py-2">Balance Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(report.sales_rows ?? []).map((s) => (
                      <tr key={s.id}>
                        <td className="py-2 pr-4 font-mono text-xs">{s.sale_no}</td>
                        <td className="py-2 pr-4">{s.customer_name}</td>
                        <td className="py-2 pr-4">{formatMoney(s.final_price)}</td>
                        <td className="py-2 pr-4">{formatMoney(s.paid_amount)}</td>
                        <td className="py-2 font-semibold">{formatMoney(s.balance_due)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="payables">
            <Card>
              <CardHeader>
                <CardTitle>Supplier Payables</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4">Supplier</th>
                      <th className="py-2 pr-4">Total Ordered</th>
                      <th className="py-2 pr-4">Paid</th>
                      <th className="py-2">Balance Owed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(report.supplier_balances ?? []).map((sup) => (
                      <tr key={sup.id}>
                        <td className="py-2 pr-4 font-medium">{sup.name}</td>
                        <td className="py-2 pr-4">{formatMoney(sup.total_ordered)}</td>
                        <td className="py-2 pr-4">{formatMoney(sup.total_paid)}</td>
                        <td className="py-2 font-semibold">{formatMoney(sup.balance_owed)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="expenses">
            <Card>
              <CardHeader>
                <CardTitle>Active Expenses</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Category</th>
                      <th className="py-2 pr-4">Note</th>
                      <th className="py-2">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(report.expenses_rows ?? []).map((e) => (
                      <tr key={e.id}>
                        <td className="py-2 pr-4 text-xs">{formatDate(e.date)}</td>
                        <td className="py-2 pr-4">{e.category}</td>
                        <td className="py-2 pr-4">{e.note}</td>
                        <td className="py-2 font-semibold">{formatMoney(e.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      {/* Sales Own-Sales Report */}
      {scope === 'own' && report.sales_rows && (
        <Card>
          <CardHeader>
            <CardTitle>My Sales Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="py-2 pr-4">Sale</th>
                  <th className="py-2 pr-4">Customer</th>
                  <th className="py-2 pr-4">Motorcycle</th>
                  <th className="py-2 pr-4">Final Price</th>
                  <th className="py-2 pr-4">Paid</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.sales_rows.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2 pr-4 font-mono text-xs">{s.sale_no}</td>
                    <td className="py-2 pr-4">{s.customer_name}</td>
                    <td className="py-2 pr-4">{s.bike_label}</td>
                    <td className="py-2 pr-4">{formatMoney(s.final_price)}</td>
                    <td className="py-2 pr-4">{formatMoney(s.paid_amount)}</td>
                    <td className="py-2">
                      <StatusBadge status={s.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Owner / Manager Full Multi-Tab Reports */}
      {scope === 'all' && (
        <Tabs defaultValue="sales">
          <TabsList className="no-print">
            <TabsTrigger value="sales">Sales & Best Sellers</TabsTrigger>
            <TabsTrigger value="employees">Sales by Employee</TabsTrigger>
            <TabsTrigger value="financials">Cash, Receivables & Expenses</TabsTrigger>
            <TabsTrigger value="stock">Stock & Aging</TabsTrigger>
          </TabsList>

          <TabsContent value="sales" className="space-y-6">
            <Suspense fallback={<Skeleton className="h-64 w-full" />}>
              <ReportsChart
                title="Revenue by Best-Selling Model"
                data={(report.best_sellers ?? []).map((b) => ({
                  name: b.model_name,
                  value: b.revenue ?? 0,
                }))}
                dataKey="Revenue"
              />
            </Suspense>

            <Card>
              <CardHeader>
                <CardTitle>Best-Selling Models</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4">Model</th>
                      <th className="py-2 pr-4">Units Sold</th>
                      <th className="py-2 pr-4">Revenue</th>
                      {report.summary.gross_profit !== undefined && <th className="py-2">Gross Profit</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(report.best_sellers ?? []).map((row) => (
                      <tr key={row.model_id}>
                        <td className="py-2.5 pr-4 font-medium">{row.model_name}</td>
                        <td className="py-2.5 pr-4">{row.units}</td>
                        <td className="py-2.5 pr-4">{formatMoney(row.revenue ?? 0)}</td>
                        {row.gross_profit !== undefined && (
                          <td className="py-2.5 font-semibold text-success">
                            {formatMoney(row.gross_profit)}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="employees">
            <Card>
              <CardHeader>
                <CardTitle>Sales per Employee</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4">Employee</th>
                      <th className="py-2 pr-4">Units Sold</th>
                      <th className="py-2 pr-4">Revenue</th>
                      <th className="py-2 pr-4">Cash Collected</th>
                      {report.summary.gross_profit !== undefined && <th className="py-2">Gross Profit</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(report.sales_by_employee ?? []).map((emp) => (
                      <tr key={emp.user_id}>
                        <td className="py-2.5 pr-4 font-medium">{emp.user_name}</td>
                        <td className="py-2.5 pr-4">{emp.units}</td>
                        <td className="py-2.5 pr-4">{formatMoney(emp.revenue)}</td>
                        <td className="py-2.5 pr-4">{formatMoney(emp.collected)}</td>
                        {emp.gross_profit !== undefined && (
                          <td className="py-2.5 font-semibold text-success">
                            {formatMoney(emp.gross_profit)}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="financials" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Payments & Refunds in Period</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4">Receipt</th>
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Customer</th>
                      <th className="py-2 pr-4">Method</th>
                      <th className="py-2">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(report.payments_rows ?? []).map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 pr-4 font-mono text-xs">{p.receipt_no}</td>
                        <td className="py-2 pr-4 text-xs">{formatDate(p.paid_at)}</td>
                        <td className="py-2 pr-4">{p.customer_name}</td>
                        <td className="py-2 pr-4 capitalize">{p.method}</td>
                        <td className="py-2">
                          <Money amount={p.amount} highlightRefund className="font-semibold" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Supplier Payables</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4">Supplier</th>
                      <th className="py-2 pr-4">Ordered</th>
                      <th className="py-2 pr-4">Paid</th>
                      <th className="py-2">Balance Owed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(report.supplier_balances ?? []).map((sup) => (
                      <tr key={sup.id}>
                        <td className="py-2 pr-4 font-medium">{sup.name}</td>
                        <td className="py-2 pr-4">{formatMoney(sup.total_ordered)}</td>
                        <td className="py-2 pr-4">{formatMoney(sup.total_paid)}</td>
                        <td className="py-2 font-semibold">{formatMoney(sup.balance_owed)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Active Expenses in Period</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Category</th>
                      <th className="py-2 pr-4">Note</th>
                      <th className="py-2">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(report.expenses_rows ?? []).map((e) => (
                      <tr key={e.id}>
                        <td className="py-2 pr-4 text-xs">{formatDate(e.date)}</td>
                        <td className="py-2 pr-4">{e.category}</td>
                        <td className="py-2 pr-4">{e.note}</td>
                        <td className="py-2 font-semibold">{formatMoney(e.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="stock">
            <Card>
              <CardHeader>
                <CardTitle>Stock & Arrival Aging</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4">VIN</th>
                      <th className="py-2 pr-4">Model</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Location</th>
                      <th className="py-2 pr-4">List Price</th>
                      <th className="py-2">Age (Days)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(report.stock_rows ?? []).map((b) => (
                      <tr key={b.id}>
                        <td className="py-2 pr-4 font-mono text-xs">{b.vin}</td>
                        <td className="py-2 pr-4">
                          {b.brand} {b.model_name}
                        </td>
                        <td className="py-2 pr-4">
                          <StatusBadge status={b.status} />
                        </td>
                        <td className="py-2 pr-4">{b.location}</td>
                        <td className="py-2 pr-4">
                          {'list_price' in b && b.list_price !== undefined
                            ? formatMoney(b.list_price)
                            : '—'}
                        </td>
                        <td className="py-2 tabular-nums">{b.age_days}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

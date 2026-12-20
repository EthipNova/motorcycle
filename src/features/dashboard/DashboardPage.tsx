import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bike,
  CheckSquare,
  CreditCard,
  TrendingUp,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { usePortalUser } from '@/hooks/useAuth';
import { services } from '@/services';
import { ServiceError } from '@/services/mock/store';
import { Money, type FormulaKey } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, PageSkeleton } from '@/components/common/StateViews';
import { StatusBadge } from '@/components/common/StatusBadge';
import {
  DateRangeFilter,
  resolvePresetDates,
  validateDateRange,
  type DatePreset,
} from '@/components/forms/DateRangeFilter';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import ForbiddenPage from '@/features/auth/ForbiddenPage';
import { DASHBOARD_MAX_DAYS } from '@/services/supabase/dashboardService';

const DashboardCharts = lazy(() => import('./DashboardCharts'));

let hasAnimatedKpisOnce = false;

function useCountUpOnce(target: number, enabled: boolean) {
  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const shouldAnimate = enabled && !prefersReduced;

  const [val, setVal] = useState(shouldAnimate ? 0 : target);
  const ranRef = useRef(false);

  useEffect(() => {
    if (!shouldAnimate || ranRef.current) {
      setVal(target);
      return;
    }
    ranRef.current = true;
    const duration = 350;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      setVal(Math.round(target * progress));
      if (progress < 1) raf = requestAnimationFrame(tick);
      else hasAnimatedKpisOnce = true;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, shouldAnimate]);

  return val;
}

function CountUpMoney({
  amount,
  formulaKey,
  enabled,
  className,
}: {
  amount: number;
  formulaKey: FormulaKey;
  enabled: boolean;
  className?: string;
}) {
  const animated = useCountUpOnce(amount, enabled);
  return <Money amount={animated} formulaKey={formulaKey} className={className} />;
}

export default function DashboardPage() {
  const actor = usePortalUser();
  const [dateRange, setDateRange] = useState<{
    preset: DatePreset;
    startDate?: string;
    endDate?: string;
  }>(() => ({ preset: 'month', ...resolvePresetDates('month') }));

  const dateValidationError = validateDateRange(dateRange.startDate, dateRange.endDate, {
    maxDays: DASHBOARD_MAX_DAYS,
    requireBoth: true,
  });

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['dashboard', actor.id, actor.role, dateRange.startDate, dateRange.endDate],
    queryFn: () =>
      services.reports.getDashboardSummary(actor, {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      }),
    enabled: !dateValidationError,
  });

  const serverDateRangeError =
    error instanceof ServiceError && error.field === 'date_range' ? error.message : null;
  const displayedDateError = dateValidationError ?? serverDateRangeError;

  const firstLoadAnim = !hasAnimatedKpisOnce && Boolean(data);
  const animatedBikesSold = useCountUpOnce(data?.bikes_sold ?? 0, firstLoadAnim);

  if (error instanceof ServiceError && (error.status === 403 || error.code === '42501')) {
    return <ForbiddenPage />;
  }

  const headerNode = (
    <PageHeader
      title="Executive Dashboard"
      description="Real-time dealership performance matching Reports. Hover any info icon to inspect exact financial formulas."
      actions={
        <DateRangeFilter
          preset={dateRange.preset}
          startDate={dateRange.startDate}
          endDate={dateRange.endDate}
          hideAllTime
          maxDays={DASHBOARD_MAX_DAYS}
          error={displayedDateError}
          onChange={setDateRange}
        />
      }
    />
  );

  if (!dateValidationError && isLoading) {
    return (
      <div className="space-y-6">
        {headerNode}
        <PageSkeleton rows={4} />
      </div>
    );
  }

  if (isError && !serverDateRangeError) {
    return (
      <div className="space-y-6">
        {headerNode}
        <ErrorState
          message={error instanceof Error ? error.message : undefined}
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  if (!data) {
    return <div className="space-y-6">{headerNode}</div>;
  }

  const kpiCards: {
    label: string;
    value: React.ReactNode;
    sub?: React.ReactNode;
    icon: React.ReactNode;
  }[] = [
    {
      label: 'Bikes Sold',
      value: <span className="tabular-nums">{animatedBikesSold}</span>,
      sub: 'Completed sales dated by final payment',
      icon: <Bike className="h-4 w-4 text-ember" />,
    },
    {
      label: 'Revenue',
      value: <CountUpMoney amount={data.revenue} formulaKey="revenue" enabled={firstLoadAnim} />,
      sub: 'Completed, non-returned sales in period',
      icon: <TrendingUp className="h-4 w-4 text-info" />,
    },
    {
      label: 'Cash Collected',
      value: (
        <CountUpMoney
          amount={data.cash_collected}
          formulaKey="cashCollected"
          enabled={firstLoadAnim}
        />
      ),
      sub: 'Payments received minus refunds',
      icon: <CreditCard className="h-4 w-4 text-success" />,
    },
    ...(data.gross_profit !== undefined
      ? [
          {
            label: 'Gross Profit',
            value: (
              <CountUpMoney
                amount={data.gross_profit}
                formulaKey="grossProfit"
                enabled={firstLoadAnim}
                className={data.gross_profit < 0 ? 'text-danger' : 'text-success'}
              />
            ),
            sub: 'Final price minus bike cost at sale',
            icon: <TrendingUp className="h-4 w-4 text-success" />,
          },
        ]
      : []),
    ...(data.net_profit !== undefined
      ? [
          {
            label: 'Net Profit',
            value: (
              <CountUpMoney
                amount={data.net_profit}
                formulaKey="netProfit"
                enabled={firstLoadAnim}
                className={data.net_profit < 0 ? 'text-danger' : 'text-success'}
              />
            ),
            sub: 'Gross profit minus non-voided expenses',
            icon: <TrendingUp className="h-4 w-4 text-success" />,
          },
        ]
      : []),
    {
      label: 'Expenses',
      value: <CountUpMoney amount={data.expenses} formulaKey="expenses" enabled={firstLoadAnim} />,
      sub: 'Non-voided expenses in period',
      icon: <Wallet className="h-4 w-4 text-warning" />,
    },
    {
      label: 'Customer Balances Owed (As of today)',
      value: (
        <CountUpMoney
          amount={data.outstanding_customer_balances}
          formulaKey="customerOwes"
          enabled={firstLoadAnim}
        />
      ),
      sub: (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <span>
            {data.overdue_sales_count !== undefined
              ? `${data.overdue_sales_count} overdue sale(s) · `
              : ''}
            {data.overdue_installments_count} overdue installment(s)
          </span>
          {data.overdue_installments_count > 0 && <StatusBadge status="Overdue" />}
        </span>
      ),
      icon: <AlertTriangle className="h-4 w-4 text-danger" />,
    },
    {
      label: 'Supplier Balances Owed (As of today)',
      value: (
        <CountUpMoney
          amount={data.supplier_balances_owed}
          formulaKey="weOweSupplier"
          enabled={firstLoadAnim}
        />
      ),
      sub: 'Non-cancelled unpaid purchase orders',
      icon: <Wallet className="h-4 w-4 text-muted-foreground" />,
    },
    ...(data.inventory_value_at_cost !== undefined
      ? [
          {
            label: 'Inventory Value at Cost (As of today)',
            value: (
              <CountUpMoney
                amount={data.inventory_value_at_cost}
                formulaKey="inventoryValue"
                enabled={firstLoadAnim}
              />
            ),
            sub: 'In Stock, Reserved & In Transit',
            icon: <Bike className="h-4 w-4 text-graphite-800" />,
          },
        ]
      : []),
  ];

  const hasAlerts =
    data.pending_discount_approvals > 0 ||
    data.pending_return_approvals > 0 ||
    data.followups_due_count > 0;

  return (
    <div className="space-y-6">
      {headerNode}

      {hasAlerts && (
        <Card className="border-ember/30 bg-ember-tint/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              {(data.pending_discount_approvals > 0 || data.pending_return_approvals > 0) && (
                <Link
                  to="/portal/approvals"
                  className="inline-flex items-center gap-1.5 font-semibold text-ember hover:underline"
                >
                  <CheckSquare className="h-4 w-4" />
                  {data.pending_discount_approvals} discount & {data.pending_return_approvals} return
                  approval(s) waiting
                </Link>
              )}
              {data.followups_due_count > 0 && (
                <Link
                  to="/portal/leads"
                  className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:underline"
                >
                  <UserPlus className="h-4 w-4 text-ember" />
                  {data.followups_due_count} lead follow-up(s) due
                </Link>
              )}
            </div>
            <Button asChild size="sm" variant="outline" className="bg-white">
              <Link to="/portal/approvals">Review Queue</Link>
            </Button>
          </div>
        </Card>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpiCards.map((kpi) => (
          <Card key={kpi.label} className="card-hover">
            <CardContent className="pt-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {kpi.label}
                </span>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-input bg-slate-100">
                  {kpi.icon}
                </div>
              </div>
              <div className="font-heading text-2xl font-bold text-foreground">{kpi.value}</div>
              {kpi.sub && <div className="text-xs text-muted-foreground">{kpi.sub}</div>}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Lazy-loaded Recharts */}
      <Suspense
        fallback={
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Skeleton className="h-72 lg:col-span-6" />
            <Skeleton className="h-72 lg:col-span-3" />
            <Skeleton className="h-72 lg:col-span-3" />
          </div>
        }
      >
        <DashboardCharts data={data} />
      </Suspense>
    </div>
  );
}

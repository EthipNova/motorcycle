import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { Plus, Search } from 'lucide-react';
import { appConfig } from '@/config/app';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { calcCashCollected, calcRevenue, getCompletedSoldSales } from '@/lib/finance';
import { formatDate, minorToMajor } from '@/lib/format';
import { services } from '@/services';
import type { SaleDTO, SaleSortField, SaleStatus } from '@/types';
import { useSalesList, useSalesReps } from './hooks';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { PermissionGate } from '@/components/common/PermissionGate';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import {
  DateRangeFilter,
  validateDateRange,
  type DatePreset,
} from '@/components/forms/DateRangeFilter';
import { ExportMenu } from '@/components/forms/ExportMenu';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const PAGE_SIZE = 15;

const SORT_COLUMN_MAP: Record<string, SaleSortField> = {
  sale_no: 'sale_no',
  customer: 'customer_name',
  final_price: 'final_price',
  paid_amount: 'paid_amount',
  balance_due: 'balance_due',
  status: 'status',
};

export default function SalesListPage({ onlyMine = false }: { onlyMine?: boolean }) {
  const actor = usePortalUser();
  const navigate = useNavigate();

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [soldByFilter, setSoldByFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState<{
    preset: DatePreset;
    startDate?: string;
    endDate?: string;
  }>({ preset: 'all' });
  const [pageIndex, setPageIndex] = useState(0);
  const [sorting, setSorting] = useState<SortingState>([]);

  const isSalesRole = actor.role === 'sales' || onlyMine;
  const isReadOnlyCashier = actor.role === 'cashier';
  const canCreateSale = permissions.canCreateSale(actor.role);

  const activeSort = sorting[0];
  const sortBy: SaleSortField = activeSort
    ? SORT_COLUMN_MAP[activeSort.id] ?? 'created_at'
    : 'created_at';
  const sortDir: 'asc' | 'desc' = activeSort ? (activeSort.desc ? 'desc' : 'asc') : 'desc';

  const dateRangeError = validateDateRange(dateRange.startDate, dateRange.endDate);

  const {
    data: pagedResult,
    isLoading,
    isError,
    error,
    refetch,
  } = useSalesList(
    {
      onlyMine: isSalesRole ? true : undefined,
      status: statusFilter === 'all' ? undefined : (statusFilter as SaleStatus),
      soldBy: !isSalesRole && soldByFilter !== 'all' ? soldByFilter : undefined,
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
      search: search.trim() || undefined,
      sortBy,
      sortDir,
      page: pageIndex,
      pageSize: PAGE_SIZE,
    },
    !dateRangeError,
  );

  const sales = pagedResult?.items ?? [];
  const totalCount = pagedResult?.totalCount ?? 0;

  const { data: reps = [] } = useSalesReps(!isSalesRole);

  const { data: ownSummarySales = [] } = useQuery({
    queryKey: ['sales', 'own-summary', actor.id, actor.role, dateRange.startDate, dateRange.endDate],
    queryFn: () =>
      services.sales.list(actor, {
        onlyMine: true,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      }),
    enabled: isSalesRole && !dateRangeError,
  });

  // For own-sales summary strip
  const { data: ownPayments = [] } = useQuery({
    queryKey: ['payments', 'own-summary', actor.id, actor.role, dateRange.startDate, dateRange.endDate],
    queryFn: () =>
      services.payments.list(actor, {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      }),
    enabled: isSalesRole && !dateRangeError,
  });

  const ownMetrics = useMemo(() => {
    if (!isSalesRole) return null;
    const rawLike = ownSummarySales.map((s) => ({
      ...s,
      plan_type: s.plan_type ?? ('full' as const),
      bike_cost_at_sale: 0,
    }));
    const soldCount = getCompletedSoldSales(rawLike, []).length;
    const revenue = calcRevenue(rawLike, []);
    const collected = calcCashCollected(ownPayments);
    return { soldCount, revenue, collected };
  }, [isSalesRole, ownSummarySales, ownPayments]);

  const columns: ColumnDef<SaleDTO, unknown>[] = [
    {
      accessorKey: 'sale_no',
      header: 'Sale No.',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold text-foreground">{row.original.sale_no}</p>
          <p className="text-xs text-muted-foreground">{formatDate(row.original.created_at)}</p>
        </div>
      ),
    },
    {
      id: 'customer',
      header: 'Customer',
      enableSorting: true,
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.customer_name}</p>
          <p className="text-xs text-muted-foreground">{row.original.customer_phone}</p>
        </div>
      ),
    },
    {
      id: 'bike',
      header: 'Motorcycle',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.bike_label}</p>
          <p className="font-mono text-xs text-muted-foreground">{row.original.bike_vin}</p>
        </div>
      ),
    },
    {
      accessorKey: 'final_price',
      header: 'Final Price',
      cell: ({ row }) => <Money amount={row.original.final_price} className="font-medium" />,
    },
    {
      accessorKey: 'paid_amount',
      header: 'Paid',
      cell: ({ row }) => <Money amount={row.original.paid_amount} className="text-success" />,
    },
    {
      accessorKey: 'balance_due',
      header: 'Balance',
      cell: ({ row }) => (
        <Money
          amount={row.original.balance_due}
          className={row.original.balance_due > 0 ? 'font-semibold' : 'text-muted-foreground'}
        />
      ),
    },
    {
      id: 'status',
      header: 'Status',
      enableSorting: true,
      cell: ({ row }) => {
        const awaitingFirstPayment =
          row.original.status === 'Active' &&
          !row.original.plan_type &&
          row.original.paid_amount === 0 &&
          row.original.discount_approval_status !== 'Pending';
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge status={row.original.status} />
            {row.original.discount_approval_status === 'Pending' && (
              <StatusBadge status="Pending" label="Awaiting discount approval" />
            )}
            {awaitingFirstPayment && (
              <StatusBadge status="Due" label="Awaiting first payment" />
            )}
            {row.original.has_overdue_installment && <StatusBadge status="Overdue" />}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isSalesRole ? 'My Sales' : 'All Sales'}
        description={
          isReadOnlyCashier
            ? 'Read-only view of dealership sales and payment balances.'
            : isSalesRole
              ? 'Your personal sales pipeline, deposits, and customer balances.'
              : 'Manage reservations, installment plans, discount approvals, and completed sales.'
        }
        actions={
          <>
            {isSalesRole && (
              <ExportMenu
                filename={`${appConfig.brand.exportPrefix}-my-sales`}
                getExcelSheets={() => [
                  {
                    name: 'My Sales',
                    rows: (ownSummarySales.length > 0 ? ownSummarySales : sales).map((s) => ({
                      SaleNo: s.sale_no,
                      Date: formatDate(s.created_at),
                      Customer: s.customer_name,
                      Bike: s.bike_label,
                      VIN: s.bike_vin,
                      FinalPriceETB: minorToMajor(s.final_price),
                      PaidETB: minorToMajor(s.paid_amount),
                      BalanceETB: minorToMajor(s.balance_due),
                      Status: s.status,
                    })),
                  },
                ]}
              />
            )}
            <PermissionGate allowed={canCreateSale}>
              <Button asChild className="min-h-[44px] sm:min-h-[40px]">
                <Link to="/portal/sales/new">
                  <Plus className="h-4 w-4" />
                  New Sale
                </Link>
              </Button>
            </PermissionGate>
          </>
        }
      />

      {/* Sales Rep Own-Sales Summary */}
      {ownMetrics && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              My Completed Bikes Sold
            </p>
            <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
              {ownMetrics.soldCount}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              My Sales Revenue
            </p>
            <p className="mt-1 font-heading text-2xl font-bold">
              <Money amount={ownMetrics.revenue} formulaKey="revenue" />
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              Cash Collected on My Sales
            </p>
            <p className="mt-1 font-heading text-2xl font-bold">
              <Money amount={ownMetrics.collected} formulaKey="cashCollected" />
            </p>
          </Card>
        </div>
      )}

      {/* Filters */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <DateRangeFilter
            preset={dateRange.preset}
            startDate={dateRange.startDate}
            endDate={dateRange.endDate}
            showYear
            error={dateRangeError}
            onChange={(next) => {
              setDateRange(next);
              setPageIndex(0);
            }}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search customer, VIN, sale or receipt..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPageIndex(0);
              }}
              className="pl-9"
            />
          </div>

          <Select
            value={statusFilter}
            onValueChange={(val) => {
              setStatusFilter(val);
              setPageIndex(0);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="Reserved">Reserved</SelectItem>
              <SelectItem value="Active">Active</SelectItem>
              <SelectItem value="Completed">Completed</SelectItem>
              <SelectItem value="Cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>

          {!isSalesRole && (
            <Select
              value={soldByFilter}
              onValueChange={(val) => {
                setSoldByFilter(val);
                setPageIndex(0);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="All sales reps" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sales Staff</SelectItem>
                {reps.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={sales}
        pageSize={PAGE_SIZE}
        isLoading={isLoading}
        isError={isError}
        errorMessage={error instanceof Error ? error.message : undefined}
        onRetry={() => refetch()}
        serverPagination={{
          pageIndex,
          totalCount,
          onPageChange: setPageIndex,
        }}
        serverSorting={{
          sorting,
          onSortingChange: (next) => {
            setSorting(next);
            setPageIndex(0);
          },
        }}
        onRowClick={(s) => navigate(`/portal/sales/${s.id}`)}
        emptyTitle={isSalesRole ? 'No sales found' : 'No sales match your filters'}
        emptyDescription={
          isSalesRole
            ? 'Start a new sale or adjust your search and filters.'
            : 'Try adjusting your search or filters.'
        }
        emptyAction={
          canCreateSale ? (
            <Button asChild className="min-h-[44px] sm:min-h-[40px]">
              <Link to="/portal/sales/new">
                <Plus className="h-4 w-4" />
                New Sale
              </Link>
            </Button>
          ) : undefined
        }
        renderMobileCard={(s) => (
          <Card className="p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono font-semibold text-sm">{s.sale_no}</p>
                <p className="text-sm font-medium">{s.customer_name}</p>
                <p className="text-xs text-muted-foreground">
                  {s.bike_label} · {s.bike_vin}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <StatusBadge status={s.status} />
                {s.discount_approval_status === 'Pending' && (
                  <StatusBadge status="Pending" label="Awaiting discount approval" />
                )}
                {s.status === 'Active' &&
                  !s.plan_type &&
                  s.paid_amount === 0 &&
                  s.discount_approval_status !== 'Pending' && (
                    <StatusBadge status="Due" label="Awaiting first payment" />
                  )}
                {s.has_overdue_installment && <StatusBadge status="Overdue" />}
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
              <span>
                Final: <Money amount={s.final_price} className="font-semibold" />
              </span>
              <span>
                Balance: <Money amount={s.balance_due} className="font-semibold" />
              </span>
            </div>
          </Card>
        )}
      />
    </div>
  );
}

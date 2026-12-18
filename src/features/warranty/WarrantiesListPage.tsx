import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { Search, ShieldCheck } from 'lucide-react';
import { formatDate } from '@/lib/format';
import type { WarrantyEnrichedDTO, WarrantySortField, WarrantyStatus } from '@/types';
import { useWarrantiesList } from './hooks';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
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

const SORT_COLUMN_MAP: Record<string, WarrantySortField> = {
  customer: 'customer_name',
  period: 'end_date',
  status: 'effective_status',
};

export default function WarrantiesListPage() {
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | WarrantyStatus>('all');
  const [pageIndex, setPageIndex] = useState(0);
  const [sorting, setSorting] = useState<SortingState>([]);

  const activeSort = sorting[0];
  const sortBy: WarrantySortField = activeSort
    ? SORT_COLUMN_MAP[activeSort.id] ?? 'created_at'
    : 'created_at';
  const sortDir: 'asc' | 'desc' = activeSort ? (activeSort.desc ? 'desc' : 'asc') : 'desc';

  const {
    data: pagedResult,
    isLoading,
    isError,
    error,
    refetch,
  } = useWarrantiesList({
    status: statusFilter === 'all' ? undefined : statusFilter,
    search: search.trim() || undefined,
    sortBy,
    sortDir,
    page: pageIndex,
    pageSize: PAGE_SIZE,
  });

  const warranties = pagedResult?.items ?? [];
  const totalCount = pagedResult?.totalCount ?? 0;

  const columns: ColumnDef<WarrantyEnrichedDTO, unknown>[] = [
    {
      id: 'bike',
      header: 'Motorcycle',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <p className="font-semibold">{row.original.bike_label}</p>
          <p className="font-mono text-xs text-muted-foreground">{row.original.bike_vin}</p>
        </div>
      ),
    },
    {
      id: 'customer',
      accessorKey: 'customer_name',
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
      accessorKey: 'sale_no',
      header: 'Sale',
      enableSorting: false,
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.sale_no}</span>,
    },
    {
      id: 'period',
      accessorKey: 'end_date',
      header: 'Coverage Period',
      enableSorting: true,
      cell: ({ row }) => (
        <div className="text-xs">
          <p>
            {formatDate(row.original.start_date)} → {formatDate(row.original.end_date)}
          </p>
          <p className="text-muted-foreground">
            {row.original.status === 'Active'
              ? `${row.original.days_remaining} days remaining`
              : row.original.status}
          </p>
        </div>
      ),
    },
    {
      id: 'claims',
      header: 'Claims',
      enableSorting: false,
      cell: ({ row }) => (
        <span className="font-medium">
          {row.original.claims_count ?? row.original.claims.length}
        </span>
      ),
    },
    {
      id: 'status',
      accessorKey: 'status',
      header: 'Status',
      enableSorting: true,
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Warranty Registry"
        description="Warranties are activated automatically when a sale is fully paid and voided automatically upon approved returns."
        badge={
          <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
            <ShieldCheck className="h-4 w-4" />
            Auto-managed
          </span>
        }
      />

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by VIN, customer name, or phone..."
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
            onValueChange={(v) => {
              setStatusFilter(v as 'all' | WarrantyStatus);
              setPageIndex(0);
            }}
          >
            <SelectTrigger className="w-full sm:w-[220px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="Active">Active</SelectItem>
              <SelectItem value="Expired">Expired</SelectItem>
              <SelectItem value="Voided">Voided</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={warranties}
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
        onRowClick={(w) => navigate(`/portal/warranty/${w.id}`)}
        emptyTitle="No warranties match your filters"
        renderMobileCard={(w) => (
          <Card className="p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-sm">{w.bike_label}</p>
                <p className="font-mono text-xs text-muted-foreground">{w.bike_vin}</p>
                <p className="text-xs text-muted-foreground">
                  {w.customer_name} · {w.sale_no}
                </p>
              </div>
              <StatusBadge status={w.status} />
            </div>
            <div className="flex items-center justify-between border-t border-border pt-2 text-xs text-muted-foreground">
              <span>
                {formatDate(w.start_date)} → {formatDate(w.end_date)}
              </span>
              <span>Claims: {w.claims_count ?? w.claims.length}</span>
            </div>
          </Card>
        )}
      />
    </div>
  );
}

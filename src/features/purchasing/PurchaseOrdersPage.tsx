import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { Plus, Search } from 'lucide-react';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate } from '@/lib/format';
import type {
  POStatus,
  PurchaseOrderEnrichedDTO,
  PurchaseOrderSortField,
} from '@/types';
import { useAllSuppliers, usePurchaseOrdersList } from './hooks';
import { PurchaseOrderFormDialog } from './PurchaseOrderFormDialog';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { PermissionGate } from '@/components/common/PermissionGate';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { DateRangeFilter, type DatePreset } from '@/components/forms/DateRangeFilter';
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

const PO_STATUSES: POStatus[] = [
  'Ordered',
  'In Transit',
  'Partially Received',
  'Received',
  'Cancelled',
];

const SORT_COLUMN_MAP: Record<string, PurchaseOrderSortField> = {
  po_number: 'po_number',
  supplier_name: 'supplier_name',
  status: 'status',
  total_amount: 'total',
  paid_amount: 'paid',
  balance_owed: 'balance',
};

export default function PurchaseOrdersPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();

  const canEdit = permissions.canEditPurchaseOrders(actor.role);

  const [createOpen, setCreateOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | POStatus>('all');
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [dateRange, setDateRange] = useState<{
    preset: DatePreset;
    startDate?: string;
    endDate?: string;
  }>({ preset: 'all' });
  const [pageIndex, setPageIndex] = useState(0);
  const [sorting, setSorting] = useState<SortingState>([]);

  const activeSort = sorting[0];
  const sortBy: PurchaseOrderSortField = activeSort
    ? SORT_COLUMN_MAP[activeSort.id] ?? 'order_date'
    : 'order_date';
  const sortDir: 'asc' | 'desc' = activeSort ? (activeSort.desc ? 'desc' : 'asc') : 'desc';

  const {
    data: pagedResult,
    isLoading,
    isError,
    error,
    refetch,
  } = usePurchaseOrdersList({
    status: statusFilter === 'all' ? undefined : statusFilter,
    supplierId: supplierFilter === 'all' ? undefined : supplierFilter,
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    search: search.trim() || undefined,
    sortBy,
    sortDir,
    page: pageIndex,
    pageSize: PAGE_SIZE,
  });

  const { data: suppliers = [] } = useAllSuppliers(true);

  const pos = pagedResult?.items ?? [];
  const totalCount = pagedResult?.totalCount ?? 0;

  const columns: ColumnDef<PurchaseOrderEnrichedDTO, unknown>[] = [
    {
      accessorKey: 'po_number',
      header: 'PO Number',
      enableSorting: true,
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold">{row.original.po_number}</p>
          <p className="text-xs text-muted-foreground">{formatDate(row.original.ordered_at)}</p>
        </div>
      ),
    },
    {
      accessorKey: 'supplier_name',
      header: 'Supplier',
      enableSorting: true,
      cell: ({ row }) => <span className="font-medium">{row.original.supplier_name}</span>,
    },
    {
      id: 'received',
      header: 'Receiving Progress',
      enableSorting: false,
      cell: ({ row }) => (
        <span className="text-xs font-medium">
          Received {row.original.received_units} of {row.original.total_units}
        </span>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      enableSorting: true,
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      accessorKey: 'total_amount',
      header: 'PO Total',
      enableSorting: true,
      cell: ({ row }) => <Money amount={row.original.total_amount} className="font-medium" />,
    },
    {
      accessorKey: 'paid_amount',
      header: 'Paid',
      enableSorting: true,
      cell: ({ row }) => <Money amount={row.original.paid_amount} className="text-success" />,
    },
    {
      accessorKey: 'balance_owed',
      header: 'Balance Owed',
      enableSorting: true,
      cell: ({ row }) => (
        <Money
          amount={row.original.balance_owed}
          formulaKey="weOweSupplier"
          className={row.original.balance_owed > 0 ? 'font-semibold text-warning' : ''}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Orders"
        description={
          canEdit
            ? 'Track supplier orders, unit receiving progress, invoices, and payments.'
            : 'Read-only view of purchase orders and supplier payables.'
        }
        actions={
          <PermissionGate allowed={canEdit}>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              New Purchase Order
            </Button>
          </PermissionGate>
        }
      />

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search PO number or supplier..."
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
              setStatusFilter(v as 'all' | POStatus);
              setPageIndex(0);
            }}
          >
            <SelectTrigger aria-label="Filter PO status" className="w-[180px]">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {PO_STATUSES.map((st) => (
                <SelectItem key={st} value={st}>
                  {st}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={supplierFilter}
            onValueChange={(v) => {
              setSupplierFilter(v);
              setPageIndex(0);
            }}
          >
            <SelectTrigger aria-label="Filter by supplier" className="w-[190px]">
              <SelectValue placeholder="All Suppliers" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Suppliers</SelectItem>
              {suppliers.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <DateRangeFilter
          preset={dateRange.preset}
          startDate={dateRange.startDate}
          endDate={dateRange.endDate}
          onChange={(next) => {
            setDateRange(next);
            setPageIndex(0);
          }}
        />
      </Card>

      <DataTable
        columns={columns}
        data={pos}
        isLoading={isLoading}
        isError={isError}
        errorMessage={error instanceof Error ? error.message : undefined}
        onRetry={() => refetch()}
        onRowClick={(po) => navigate(`/portal/purchase-orders/${po.id}`)}
        pageSize={PAGE_SIZE}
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
        emptyTitle="No purchase orders match your filters"
        renderMobileCard={(po) => (
          <Card className="p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono font-semibold">{po.po_number}</p>
                <p className="text-xs text-muted-foreground">
                  {po.supplier_name} · {formatDate(po.ordered_at)}
                </p>
              </div>
              <StatusBadge status={po.status} />
            </div>
            <div className="flex items-center justify-between text-xs pt-2 border-t border-border">
              <span>
                Received {po.received_units} of {po.total_units}
              </span>
              <span>
                Balance: <Money amount={po.balance_owed} className="font-semibold text-warning" />
              </span>
            </div>
          </Card>
        )}
      />

      {canEdit && (
        <PurchaseOrderFormDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          mode="create"
          onCreated={(created) => navigate(`/portal/purchase-orders/${created.id}`)}
        />
      )}
    </div>
  );
}

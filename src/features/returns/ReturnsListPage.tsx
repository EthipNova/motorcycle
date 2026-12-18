import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { AlertTriangle, ClipboardCheck, Plus, Search } from 'lucide-react';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate } from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import { getReturnStatusDisplayLabel } from '@/services/supabase/returnsAndWarrantyMapper';
import type {
  ReturnDTO,
  ReturnFullDTO,
  ReturnSortField,
  ReturnStatus,
  ReturnStorekeeperDTO,
} from '@/types';
import { useReturnMutations, useReturnsList } from './hooks';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { PermissionGate } from '@/components/common/PermissionGate';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { DateRangeFilter, type DatePreset } from '@/components/forms/DateRangeFilter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

const PAGE_SIZE = 15;

const SORT_COLUMN_MAP: Record<string, ReturnSortField> = {
  created_at: 'created_at',
  status: 'status',
  refund_amount: 'refund_amount',
  customer: 'customer_name',
  return_no: 'sale_no',
};

export default function ReturnsListPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();

  const isStorekeeper = actor.role === 'storekeeper';
  const [statusFilter, setStatusFilter] = useState<'all' | ReturnStatus>('all');
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState<{
    preset: DatePreset;
    startDate?: string;
    endDate?: string;
  }>({ preset: 'all' });
  const [pageIndex, setPageIndex] = useState(0);
  const [sorting, setSorting] = useState<SortingState>([]);

  const [inspectTarget, setInspectTarget] = useState<ReturnDTO | null>(null);
  const [outcome, setOutcome] = useState<'In Stock' | 'Workshop'>('In Stock');
  const [inspectNote, setInspectNote] = useState('');
  const [inspectFieldErrors, setInspectFieldErrors] = useState<Record<string, string>>({});
  const [inspectFormError, setInspectFormError] = useState<string | null>(null);

  const activeSort = sorting[0];
  const sortBy: ReturnSortField = activeSort
    ? SORT_COLUMN_MAP[activeSort.id] ?? 'created_at'
    : 'created_at';
  const sortDir: 'asc' | 'desc' = activeSort ? (activeSort.desc ? 'desc' : 'asc') : 'desc';

  const {
    data: pagedResult,
    isLoading,
    isError,
    error,
    refetch,
  } = useReturnsList({
    status: statusFilter === 'all' ? undefined : statusFilter,
    startDate: isStorekeeper ? undefined : dateRange.startDate,
    endDate: isStorekeeper ? undefined : dateRange.endDate,
    search: search.trim() || undefined,
    sortBy,
    sortDir,
    page: pageIndex,
    pageSize: PAGE_SIZE,
  });

  const returns = pagedResult?.items ?? [];
  const totalCount = pagedResult?.totalCount ?? 0;

  const { completeInspection } = useReturnMutations({ returnId: inspectTarget?.id });

  const openInspectModal = (ret: ReturnDTO) => {
    setInspectTarget(ret);
    setOutcome('In Stock');
    setInspectNote('');
    setInspectFieldErrors({});
    setInspectFormError(null);
  };

  const handleInspectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectTarget || completeInspection.isPending) return;
    setInspectFieldErrors({});
    setInspectFormError(null);

    if (outcome === 'Workshop' && !inspectNote.trim()) {
      setInspectFieldErrors({
        note: 'An inspection note is required when routing a bike to Workshop.',
      });
      return;
    }

    try {
      await completeInspection.mutateAsync({
        returnId: inspectTarget.id,
        outcome,
        note: inspectNote.trim() || undefined,
      });
      setInspectTarget(null);
      setInspectNote('');
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        setInspectFieldErrors({ [err.field]: err.message });
      } else {
        setInspectFormError(err instanceof Error ? err.message : 'Inspection failed.');
      }
    }
  };

  const storeColumns: ColumnDef<ReturnStorekeeperDTO, unknown>[] = [
    {
      id: 'return_no',
      header: 'Return Ref',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold">{row.original.return_no}</p>
          <p className="text-xs text-muted-foreground">
            {formatDate(row.original.approved_at ?? row.original.created_at)}
          </p>
        </div>
      ),
    },
    {
      id: 'bike',
      header: 'Motorcycle & VIN',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <p className="font-medium">
            {row.original.bike_label}
            {row.original.bike_color ? ` (${row.original.bike_color})` : ''}
            {row.original.bike_year ? ` · ${row.original.bike_year}` : ''}
          </p>
          <p className="font-mono text-xs text-muted-foreground">{row.original.bike_vin}</p>
        </div>
      ),
    },
    {
      accessorKey: 'condition',
      header: 'Reported Condition',
      enableSorting: false,
      cell: ({ row }) => <p className="max-w-xs text-sm">{row.original.condition}</p>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge
            status={row.original.status}
            label={getReturnStatusDisplayLabel(row.original.status)}
          />
          {row.original.inspection_outcome && (
            <StatusBadge status={row.original.inspection_outcome} />
          )}
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'Inspection',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.status === 'Approved' ? (
          <Button
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              openInspectModal(row.original);
            }}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            Inspect & Route
          </Button>
        ) : (
          <div className="text-xs text-muted-foreground">
            <p>
              {row.original.inspection_outcome
                ? `Routed to ${row.original.inspection_outcome}`
                : 'Completed'}
            </p>
            {row.original.inspection_note && (
              <p className="max-w-[200px] truncate">{row.original.inspection_note}</p>
            )}
          </div>
        ),
    },
  ];

  const managerColumns: ColumnDef<ReturnFullDTO, unknown>[] = [
    {
      id: 'return_no',
      accessorKey: 'sale_no',
      header: 'Return / Sale',
      enableSorting: true,
      cell: ({ row }) => (
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono font-semibold">{row.original.return_no}</span>
            {row.original.is_exchange && <Badge variant="ember">Exchange</Badge>}
          </div>
          <p className="text-xs text-muted-foreground">
            {row.original.sale_no} · {formatDate(row.original.created_at)}
          </p>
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
      accessorKey: 'refund_amount',
      header: 'Refund',
      enableSorting: true,
      cell: ({ row }) => (
        <Money amount={-row.original.refund_amount} highlightRefund className="font-semibold" />
      ),
    },
    {
      id: 'status',
      accessorKey: 'status',
      header: 'Status',
      enableSorting: true,
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge
            status={row.original.status}
            label={getReturnStatusDisplayLabel(row.original.status)}
          />
          {row.original.inspection_outcome && (
            <StatusBadge status={row.original.inspection_outcome} />
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isStorekeeper ? 'Return Inspection Queue' : 'Returns & Exchanges'}
        description={
          isStorekeeper
            ? 'Inspect returned motorcycles and route them back to In Stock or Workshop.'
            : 'Manage customer return requests, manager approvals, warranty voiding, and exchanges.'
        }
        actions={
          <PermissionGate allowed={permissions.canRequestReturn(actor.role) && !isStorekeeper}>
            <Button asChild>
              <Link to="/portal/returns/new">
                <Plus className="h-4 w-4" />
                New Return
              </Link>
            </Button>
          </PermissionGate>
        }
      />

      {/* Filters */}
      <Card className="p-4 space-y-3">
        {!isStorekeeper && (
          <DateRangeFilter
            preset={dateRange.preset}
            startDate={dateRange.startDate}
            endDate={dateRange.endDate}
            onChange={(next) => {
              setDateRange(next);
              setPageIndex(0);
            }}
          />
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={
                isStorekeeper
                  ? 'Search by VIN or motorcycle...'
                  : 'Search customer, phone, VIN, or digits of sale no...'
              }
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
              setStatusFilter(val as 'all' | ReturnStatus);
              setPageIndex(0);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {!isStorekeeper && <SelectItem value="Pending">Pending approval</SelectItem>}
              <SelectItem value="Approved">Approved: awaiting inspection</SelectItem>
              <SelectItem value="Completed">Completed</SelectItem>
              {!isStorekeeper && <SelectItem value="Rejected">Rejected</SelectItem>}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {isStorekeeper ? (
        <DataTable
          columns={storeColumns}
          data={returns as ReturnStorekeeperDTO[]}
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
          onRowClick={(r) => navigate(`/portal/returns/${r.id}`)}
          emptyTitle="No returned bikes awaiting inspection"
          renderMobileCard={(r) => (
            <Card className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono font-semibold text-sm">{r.return_no}</p>
                  <p className="text-sm font-medium">{r.bike_label}</p>
                  <p className="font-mono text-xs text-muted-foreground">{r.bike_vin}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusBadge
                    status={r.status}
                    label={getReturnStatusDisplayLabel(r.status)}
                  />
                  {r.inspection_outcome && <StatusBadge status={r.inspection_outcome} />}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{r.condition}</p>
              {r.status === 'Approved' && (
                <div className="pt-1">
                  <Button
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      openInspectModal(r);
                    }}
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Inspect & Route
                  </Button>
                </div>
              )}
            </Card>
          )}
        />
      ) : (
        <DataTable
          columns={managerColumns}
          data={returns as ReturnFullDTO[]}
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
          onRowClick={(r) => navigate(`/portal/returns/${r.id}`)}
          emptyTitle="No return records yet"
          renderMobileCard={(r) => (
            <Card className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-semibold text-sm">{r.return_no}</span>
                    {r.is_exchange && <Badge variant="ember">Exchange</Badge>}
                  </div>
                  <p className="text-sm font-medium">{r.customer_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.sale_no} · {r.bike_label}
                  </p>
                </div>
                <StatusBadge
                  status={r.status}
                  label={getReturnStatusDisplayLabel(r.status)}
                />
              </div>
              <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
                <span className="font-mono text-muted-foreground">{r.bike_vin}</span>
                <Money amount={-r.refund_amount} highlightRefund className="font-semibold" />
              </div>
            </Card>
          )}
        />
      )}

      {/* Inspection Modal */}
      <Dialog open={Boolean(inspectTarget)} onOpenChange={(o) => !o && setInspectTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Inspect Returned Motorcycle</DialogTitle>
            <DialogDescription>
              {inspectTarget?.bike_label} (VIN: {inspectTarget?.bike_vin})
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleInspectSubmit} noValidate className="space-y-4">
            {inspectFormError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs text-danger"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{inspectFormError}</span>
              </div>
            )}

            <div className="space-y-2">
              <Label>Destination Status *</Label>
              <div className="grid grid-cols-2 gap-3">
                {(['In Stock', 'Workshop'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={outcome === opt}
                    onClick={() => {
                      setOutcome(opt);
                      setInspectFieldErrors((p) => ({ ...p, note: '', result: '' }));
                    }}
                    className={`rounded-input border p-3 text-left text-sm transition ${
                      outcome === opt
                        ? 'border-ember bg-ember-tint/60 font-semibold'
                        : 'border-border hover:bg-muted/40'
                    }`}
                  >
                    <p>{opt}</p>
                    <p className="text-[11px] font-normal text-muted-foreground mt-0.5">
                      {opt === 'In Stock' ? 'Clean & ready for resale' : 'Needs prep or repair'}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="insp-note">
                Inspection Note {outcome === 'Workshop' ? '*' : '(Optional)'}
              </Label>
              <Textarea
                id="insp-note"
                rows={3}
                value={inspectNote}
                aria-invalid={Boolean(inspectFieldErrors.note)}
                onChange={(e) => {
                  setInspectNote(e.target.value);
                  setInspectFieldErrors((p) => ({ ...p, note: '' }));
                }}
                placeholder="Document physical condition, mileage, and destination reason..."
                required={outcome === 'Workshop'}
              />
              {inspectFieldErrors.note && (
                <p role="alert" className="text-xs text-danger">
                  {inspectFieldErrors.note}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInspectTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={completeInspection.isPending}>
                {completeInspection.isPending ? 'Saving...' : `Move to ${outcome}`}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

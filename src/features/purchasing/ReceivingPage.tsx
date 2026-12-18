import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { PackageCheck, Search, Truck } from 'lucide-react';
import { isPurchasingSupabaseEnabled } from '@/config/app';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatAddisAbabaDateISO, formatDate } from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import type { ReceivingBikeDTO, ReceivingSortField } from '@/types';
import {
  usePurchasingMutations,
  useReceivingFilterOptions,
  useReceivingQueue,
} from './hooks';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

const PAGE_SIZE = 15;

const SORT_COLUMN_MAP: Record<string, ReceivingSortField> = {
  model: 'model_name',
  vin: 'vin',
  po: 'po_number',
  status: 'status',
  created_at: 'created_at',
};

export default function ReceivingPage() {
  const actor = usePortalUser();
  const isSupabasePurchasing = isPurchasingSupabaseEnabled();
  const canToggleWeb = !isSupabasePurchasing && permissions.canToggleWebsite(actor.role);
  const canViewPOs = permissions.canViewPurchaseOrders(actor.role);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Ordered' | 'In Transit'>('all');
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [pageIndex, setPageIndex] = useState(0);
  const [sorting, setSorting] = useState<SortingState>([]);

  const activeSort = sorting[0];
  const sortBy: ReceivingSortField = activeSort
    ? SORT_COLUMN_MAP[activeSort.id] ?? 'created_at'
    : 'created_at';
  const sortDir: 'asc' | 'desc' = activeSort ? (activeSort.desc ? 'desc' : 'asc') : 'desc';

  const {
    data: pagedResult,
    isLoading,
    isError,
    error,
    refetch,
  } = useReceivingQueue({
    status: statusFilter === 'all' ? undefined : statusFilter,
    supplierId: supplierFilter === 'all' ? undefined : supplierFilter,
    search: search.trim() || undefined,
    sortBy,
    sortDir,
    page: pageIndex,
    pageSize: PAGE_SIZE,
  });

  const { data: filterOptions } = useReceivingFilterOptions();
  const { markBikeInTransit, receiveBike } = usePurchasingMutations();

  const queue = pagedResult?.items ?? [];
  const totalCount = pagedResult?.totalCount ?? 0;
  const suppliers = filterOptions?.suppliers ?? [];

  const today = formatAddisAbabaDateISO();
  const [receiveTarget, setReceiveTarget] = useState<ReceivingBikeDTO | null>(null);
  const [formState, setFormState] = useState({
    vin: '',
    engine_no: '',
    location: 'Main Showroom',
    condition_note: '',
    arrived_on: today,
    show_on_website: true,
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const clearFieldError = (field: string) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const openReceiveDialog = (bike: ReceivingBikeDTO) => {
    setReceiveTarget(bike);
    setFieldErrors({});
    setFormError(null);
    const defaultLoc =
      !bike.location || bike.location === 'Supplier Dispatch' || bike.location === 'In Transit'
        ? 'Main Showroom'
        : bike.location;
    setFormState({
      vin: bike.vin,
      engine_no: bike.engine_no,
      location: defaultLoc,
      condition_note: bike.condition_note ?? '',
      arrived_on: formatAddisAbabaDateISO(),
      show_on_website: true,
    });
  };

  const handleReceiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveTarget || receiveBike.isPending) return;
    setFieldErrors({});
    setFormError(null);

    const nextErrors: Record<string, string> = {};
    if (!formState.vin.trim()) {
      nextErrors.vin = 'VIN is required.';
    }
    if (!formState.engine_no.trim()) {
      nextErrors.engine_no = 'Engine number is required.';
    }
    if (!formState.location.trim()) {
      nextErrors.location = 'Storage location is required.';
    }
    if (!formState.arrived_on) {
      nextErrors.arrived_on = 'Arrival date is required.';
    } else if (formState.arrived_on > formatAddisAbabaDateISO()) {
      nextErrors.arrived_on = 'Arrival date cannot be in the future.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    try {
      await receiveBike.mutateAsync({
        bikeId: receiveTarget.id,
        input: {
          vin: formState.vin.trim().toUpperCase(),
          engine_no: formState.engine_no.trim().toUpperCase(),
          location: formState.location.trim(),
          condition_note: formState.condition_note.trim() || undefined,
          arrived_on: formState.arrived_on,
          ...(canToggleWeb ? { show_on_website: formState.show_on_website } : {}),
        },
      });
      setReceiveTarget(null);
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        setFieldErrors({ [err.field]: err.message });
      } else {
        setFormError(err instanceof Error ? err.message : 'Unable to receive motorcycle.');
      }
    }
  };

  const columns: ColumnDef<ReceivingBikeDTO, unknown>[] = [
    {
      id: 'model',
      accessorKey: 'model_name',
      header: 'Unit',
      enableSorting: true,
      cell: ({ row }) => (
        <div>
          <p className="font-semibold">
            {row.original.brand} {row.original.model_name}
          </p>
          <p className="text-xs text-muted-foreground">
            {row.original.color} · {row.original.year}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'vin',
      header: 'VIN / Engine No.',
      enableSorting: true,
      cell: ({ row }) => (
        <div>
          <p className="font-mono text-xs font-medium">{row.original.vin}</p>
          <p className="font-mono text-[11px] text-muted-foreground">
            {row.original.engine_no}
          </p>
        </div>
      ),
    },
    {
      id: 'po',
      accessorKey: 'po_number',
      header: 'Purchase Order',
      enableSorting: true,
      cell: ({ row }) => (
        <div>
          {canViewPOs && row.original.po_id && row.original.po_number ? (
            <Link
              to={`/portal/purchase-orders/${row.original.po_id}`}
              className="font-mono text-xs font-medium text-ember hover:underline"
            >
              {row.original.po_number}
            </Link>
          ) : (
            <p className="font-mono text-xs">{row.original.po_number ?? 'Standalone'}</p>
          )}
          <p className="text-xs text-muted-foreground">
            {row.original.supplier_name ?? '—'}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      enableSorting: true,
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      accessorKey: 'created_at',
      header: 'Ordered',
      enableSorting: true,
      cell: ({ row }) => <span className="text-xs">{formatDate(row.original.created_at)}</span>,
    },
    {
      id: 'actions',
      header: 'Actions',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-2">
          {row.original.status === 'Ordered' && (
            <Button
              size="sm"
              variant="outline"
              disabled={markBikeInTransit.isPending}
              onClick={() =>
                markBikeInTransit.mutate({
                  bikeId: row.original.id,
                  note: 'Marked In Transit via Receiving queue',
                })
              }
            >
              <Truck className="h-3.5 w-3.5" />
              Mark In Transit
            </Button>
          )}
          <Button size="sm" onClick={() => openReceiveDialog(row.original)}>
            <PackageCheck className="h-3.5 w-3.5" />
            Receive
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Receiving Queue"
        description="Track Ordered and In Transit units. Confirm VIN, engine number, storage location, arrival date, and optional notes to move units In Stock."
      />

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search VIN, engine number, or PO..."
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
              setStatusFilter(v as 'all' | 'Ordered' | 'In Transit');
              setPageIndex(0);
            }}
          >
            <SelectTrigger aria-label="Filter status" className="w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Pending</SelectItem>
              <SelectItem value="Ordered">Ordered</SelectItem>
              <SelectItem value="In Transit">In Transit</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={supplierFilter}
            onValueChange={(v) => {
              setSupplierFilter(v);
              setPageIndex(0);
            }}
          >
            <SelectTrigger aria-label="Filter supplier" className="w-[190px]">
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
      </Card>

      <DataTable
        columns={columns}
        data={queue}
        isLoading={isLoading}
        isError={isError}
        errorMessage={error instanceof Error ? error.message : undefined}
        onRetry={() => refetch()}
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
        emptyTitle="No pending deliveries"
        emptyDescription="All ordered and in-transit motorcycles have been received into stock."
        renderMobileCard={(b) => (
          <Card className="p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold">
                  {b.brand} {b.model_name}
                </p>
                <p className="font-mono text-xs text-muted-foreground">{b.vin}</p>
                <p className="text-xs text-muted-foreground">
                  {b.po_number ?? 'Standalone'} · {b.supplier_name ?? '—'}
                </p>
              </div>
              <StatusBadge status={b.status} />
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
              {b.status === 'Ordered' && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={markBikeInTransit.isPending}
                  onClick={() =>
                    markBikeInTransit.mutate({
                      bikeId: b.id,
                      note: 'Marked In Transit via Receiving queue',
                    })
                  }
                >
                  <Truck className="h-3.5 w-3.5" />
                  Mark In Transit
                </Button>
              )}
              <Button size="sm" onClick={() => openReceiveDialog(b)}>
                <PackageCheck className="h-3.5 w-3.5" />
                Receive
              </Button>
            </div>
          </Card>
        )}
      />

      <Dialog open={Boolean(receiveTarget)} onOpenChange={(o) => !o && setReceiveTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Motorcycle Arrival</DialogTitle>
            <DialogDescription>
              {receiveTarget?.brand} {receiveTarget?.model_name} ({receiveTarget?.color})
            </DialogDescription>
          </DialogHeader>
          <form noValidate onSubmit={handleReceiveSubmit} className="space-y-4">
            {formError && (
              <p
                role="alert"
                className="rounded-input border border-danger/40 bg-danger/10 px-3 py-2 text-xs font-medium text-danger"
              >
                {formError}
              </p>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="rcv-vin">Confirmed Unique VIN *</Label>
              <Input
                id="rcv-vin"
                aria-invalid={Boolean(fieldErrors.vin)}
                value={formState.vin}
                onChange={(e) => {
                  setFormState((p) => ({ ...p, vin: e.target.value }));
                  clearFieldError('vin');
                }}
                className="font-mono uppercase"
              />
              {fieldErrors.vin && (
                <p role="alert" className="text-xs text-danger">
                  {fieldErrors.vin}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rcv-eng">Confirmed Engine Number *</Label>
              <Input
                id="rcv-eng"
                aria-invalid={Boolean(fieldErrors.engine_no)}
                value={formState.engine_no}
                onChange={(e) => {
                  setFormState((p) => ({ ...p, engine_no: e.target.value }));
                  clearFieldError('engine_no');
                }}
                className="font-mono uppercase"
              />
              {fieldErrors.engine_no && (
                <p role="alert" className="text-xs text-danger">
                  {fieldErrors.engine_no}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="rcv-loc">Storage Location *</Label>
                <Input
                  id="rcv-loc"
                  aria-invalid={Boolean(fieldErrors.location)}
                  value={formState.location}
                  onChange={(e) => {
                    setFormState((p) => ({ ...p, location: e.target.value }));
                    clearFieldError('location');
                  }}
                />
                {fieldErrors.location && (
                  <p role="alert" className="text-xs text-danger">
                    {fieldErrors.location}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rcv-date">Arrival Date *</Label>
                <Input
                  id="rcv-date"
                  type="date"
                  max={today}
                  aria-invalid={Boolean(fieldErrors.arrived_on)}
                  value={formState.arrived_on}
                  onChange={(e) => {
                    setFormState((p) => ({ ...p, arrived_on: e.target.value }));
                    clearFieldError('arrived_on');
                  }}
                />
                {fieldErrors.arrived_on && (
                  <p role="alert" className="text-xs text-danger">
                    {fieldErrors.arrived_on}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rcv-cond">Condition Inspection Note (Optional)</Label>
              <Textarea
                id="rcv-cond"
                rows={2}
                value={formState.condition_note}
                onChange={(e) => setFormState((p) => ({ ...p, condition_note: e.target.value }))}
                placeholder="Crate condition, accessories, minor marks..."
              />
            </div>

            {canToggleWeb && (
              <div className="flex items-center justify-between rounded-input border border-border p-3">
                <span className="text-sm font-medium">Publish on Website</span>
                <Switch
                  checked={formState.show_on_website}
                  onCheckedChange={(v) => setFormState((p) => ({ ...p, show_on_website: v }))}
                />
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReceiveTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={receiveBike.isPending}>
                {receiveBike.isPending ? 'Receiving...' : 'Confirm & Move In Stock'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

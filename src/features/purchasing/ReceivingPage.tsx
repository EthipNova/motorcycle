import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { PackageCheck, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate } from '@/lib/format';
import { services } from '@/services';
import type { ReceivingBikeDTO } from '@/types';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { Button } from '@/components/ui/button';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

export default function ReceivingPage() {
  const actor = usePortalUser();
  const qc = useQueryClient();
  const canToggleWeb = permissions.canToggleWebsite(actor.role);

  const [receiveTarget, setReceiveTarget] = useState<ReceivingBikeDTO | null>(null);
  const [formState, setFormState] = useState({
    vin: '',
    engine_no: '',
    location: 'Main Showroom',
    condition_note: 'Inspected upon arrival — showroom ready',
    show_on_website: true,
  });

  const { data: queue = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['receiving', actor.id],
    queryFn: () => services.purchasing.listReceivingQueue(actor),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['receiving'] });
    qc.invalidateQueries({ queryKey: ['motorcycles'] });
    qc.invalidateQueries({ queryKey: ['public-motorcycles'] });
    qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const transitMut = useMutation({
    mutationFn: (bikeId: string) =>
      services.purchasing.markBikeInTransit(actor, bikeId, 'Marked In Transit via Receiving queue'),
    onSuccess: () => {
      invalidate();
      toast.success('Motorcycle marked In Transit.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Action failed.'),
  });

  const receiveMut = useMutation({
    mutationFn: () =>
      services.purchasing.receiveBike(actor, receiveTarget!.id, {
        vin: formState.vin,
        engine_no: formState.engine_no,
        location: formState.location,
        condition_note: formState.condition_note,
        ...(canToggleWeb ? { show_on_website: formState.show_on_website } : {}),
      }),
    onSuccess: (bike) => {
      invalidate();
      setReceiveTarget(null);
      toast.success(`Received ${bike.vin} into In Stock.`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Receiving failed.'),
  });

  const columns: ColumnDef<ReceivingBikeDTO, unknown>[] = [
    {
      id: 'model',
      header: 'Unit',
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
      header: 'Purchase Order',
      cell: ({ row }) => (
        <div>
          <p className="font-mono text-xs">{row.original.po_number ?? 'Standalone'}</p>
          <p className="text-xs text-muted-foreground">
            {row.original.supplier_name ?? '—'}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      accessorKey: 'created_at',
      header: 'Ordered',
      cell: ({ row }) => <span className="text-xs">{formatDate(row.original.created_at)}</span>,
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-2">
          {row.original.status === 'Ordered' && (
            <Button
              size="sm"
              variant="outline"
              disabled={transitMut.isPending}
              onClick={() => transitMut.mutate(row.original.id)}
            >
              <Truck className="h-3.5 w-3.5" />
              Mark In Transit
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => {
              setReceiveTarget(row.original);
              setFormState({
                vin: row.original.vin,
                engine_no: row.original.engine_no,
                location: 'Main Showroom',
                condition_note: row.original.condition_note ?? 'Inspected on arrival — ready',
                show_on_website: true,
              });
            }}
          >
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
        description="Track Ordered and In Transit units. Confirm VIN, engine number, storage location, and physical condition to move units In Stock."
      />

      <DataTable
        columns={columns}
        data={queue}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        emptyTitle="No pending deliveries"
        emptyDescription="All ordered and in-transit motorcycles have been received into stock."
      />

      <Dialog open={Boolean(receiveTarget)} onOpenChange={(o) => !o && setReceiveTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Motorcycle Arrival</DialogTitle>
            <DialogDescription>
              {receiveTarget?.brand} {receiveTarget?.model_name} ({receiveTarget?.color})
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              receiveMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="rcv-vin">Confirmed Unique VIN *</Label>
              <Input
                id="rcv-vin"
                value={formState.vin}
                onChange={(e) => setFormState((p) => ({ ...p, vin: e.target.value }))}
                className="font-mono uppercase"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rcv-eng">Confirmed Engine Number *</Label>
              <Input
                id="rcv-eng"
                value={formState.engine_no}
                onChange={(e) => setFormState((p) => ({ ...p, engine_no: e.target.value }))}
                className="font-mono uppercase"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rcv-loc">Storage Location *</Label>
              <Input
                id="rcv-loc"
                value={formState.location}
                onChange={(e) => setFormState((p) => ({ ...p, location: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rcv-cond">Condition Inspection Note *</Label>
              <Textarea
                id="rcv-cond"
                rows={2}
                value={formState.condition_note}
                onChange={(e) => setFormState((p) => ({ ...p, condition_note: e.target.value }))}
                required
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
              <Button type="submit" disabled={receiveMut.isPending}>
                {receiveMut.isPending ? 'Receiving...' : 'Confirm & Move In Stock'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

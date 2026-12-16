import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ClipboardCheck, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate } from '@/lib/format';
import { services } from '@/services';
import type { ReturnDTO, ReturnFullDTO, ReturnStorekeeperDTO } from '@/types';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { PermissionGate } from '@/components/common/PermissionGate';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export default function ReturnsListPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const isStorekeeper = actor.role === 'storekeeper';
  const [inspectTarget, setInspectTarget] = useState<ReturnDTO | null>(null);
  const [outcome, setOutcome] = useState<'In Stock' | 'Workshop'>('In Stock');
  const [inspectNote, setInspectNote] = useState('');

  const { data: returns = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['returns', actor.id, actor.role],
    queryFn: () => services.returns.list(actor),
  });

  const inspectMut = useMutation({
    mutationFn: () =>
      services.returns.completeInspection(actor, inspectTarget!.id, outcome, inspectNote),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['returns'] });
      qc.invalidateQueries({ queryKey: ['motorcycles'] });
      qc.invalidateQueries({ queryKey: ['public-motorcycles'] });
      qc.invalidateQueries({ queryKey: ['audit-logs'] });
      setInspectTarget(null);
      setInspectNote('');
      toast.success(`Inspection completed — motorcycle moved to ${outcome}.`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Inspection failed.'),
  });

  const storeColumns: ColumnDef<ReturnStorekeeperDTO, unknown>[] = [
    {
      accessorKey: 'return_no',
      header: 'Return No.',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold">{row.original.return_no}</p>
          <p className="text-xs text-muted-foreground">{formatDate(row.original.created_at)}</p>
        </div>
      ),
    },
    {
      id: 'bike',
      header: 'Motorcycle & VIN',
      cell: ({ row }) => (
        <div>
          <p className="font-medium">
            {row.original.bike_label} ({row.original.bike_color})
          </p>
          <p className="font-mono text-xs text-muted-foreground">{row.original.bike_vin}</p>
        </div>
      ),
    },
    {
      accessorKey: 'condition',
      header: 'Reported Condition',
      cell: ({ row }) => <p className="max-w-xs text-sm">{row.original.condition}</p>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <StatusBadge status={row.original.status} />
          {row.original.inspection_outcome && (
            <StatusBadge status={row.original.inspection_outcome} />
          )}
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'Inspection',
      cell: ({ row }) =>
        row.original.status === 'Approved' ? (
          <Button
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              setInspectTarget(row.original);
            }}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            Inspect & Route
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">
            {row.original.inspection_outcome
              ? `Routed to ${row.original.inspection_outcome}`
              : 'Completed'}
          </span>
        ),
    },
  ];

  const managerColumns: ColumnDef<ReturnFullDTO, unknown>[] = [
    {
      accessorKey: 'return_no',
      header: 'Return No.',
      cell: ({ row }) => (
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-mono font-semibold">{row.original.return_no}</span>
            {row.original.is_exchange && <Badge variant="ember">Exchange</Badge>}
          </div>
          <p className="text-xs text-muted-foreground">{formatDate(row.original.created_at)}</p>
        </div>
      ),
    },
    {
      id: 'customer',
      header: 'Customer / Sale',
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.customer_name}</p>
          <p className="font-mono text-xs text-muted-foreground">{row.original.sale_no}</p>
        </div>
      ),
    },
    {
      id: 'bike',
      header: 'Motorcycle',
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
      cell: ({ row }) => (
        <Money amount={-row.original.refund_amount} highlightRefund className="font-semibold" />
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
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

      {isStorekeeper ? (
        <DataTable
          columns={storeColumns}
          data={returns as ReturnStorekeeperDTO[]}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
          onRowClick={(r) => navigate(`/portal/returns/${r.id}`)}
          emptyTitle="No returned bikes awaiting inspection"
        />
      ) : (
        <DataTable
          columns={managerColumns}
          data={returns as ReturnFullDTO[]}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
          onRowClick={(r) => navigate(`/portal/returns/${r.id}`)}
          emptyTitle="No return records yet"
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
          <form
            onSubmit={(e) => {
              e.preventDefault();
              inspectMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label>Destination Status *</Label>
              <div className="grid grid-cols-2 gap-3">
                {(['In Stock', 'Workshop'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={outcome === opt}
                    onClick={() => setOutcome(opt)}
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
              <Label htmlFor="insp-note">Inspection Note *</Label>
              <Textarea
                id="insp-note"
                rows={3}
                value={inspectNote}
                onChange={(e) => setInspectNote(e.target.value)}
                placeholder="Document physical condition, mileage, and destination reason..."
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInspectTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={inspectMut.isPending}>
                {inspectMut.isPending ? 'Saving...' : `Move to ${outcome}`}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

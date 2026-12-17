import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate, majorToMinor, minorToMajor } from '@/lib/format';
import { listMockModelsForMockModules, services } from '@/services';
import type { Model, PurchaseOrderEnrichedDTO } from '@/types';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { PermissionGate } from '@/components/common/PermissionGate';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

interface LineDraft {
  model_id: string;
  quantity: number;
  unit_cost_major: number;
  color: string;
}

export default function PurchaseOrdersPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const canEdit = permissions.canEditPurchaseOrders(actor.role);

  const [createOpen, setCreateOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [expectedAt, setExpectedAt] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([
    { model_id: '', quantity: 1, unit_cost_major: 350000, color: 'Matte Graphite' },
  ]);

  const { data: pos = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['purchase-orders', actor.id],
    queryFn: () => services.purchasing.listPOs(actor),
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ['suppliers', actor.id],
    queryFn: () => services.purchasing.listSuppliers(actor),
    enabled: canEdit,
  });

  const { data: models = [] } = useQuery({
    queryKey: ['mock-models', actor.id, actor.role],
    queryFn: () => listMockModelsForMockModules(actor),
    enabled: canEdit,
  });

  const activeModels = (models as Model[]).filter((m) => m.is_active);
  const activeSuppliers = suppliers.filter((s) => s.is_active);

  const createMut = useMutation({
    mutationFn: () =>
      services.purchasing.createPO(actor, {
        supplier_id: supplierId,
        expected_at: expectedAt || undefined,
        notes: notes || undefined,
        lines: lines.map((l) => ({
          model_id: l.model_id,
          quantity: Number(l.quantity),
          unit_cost: majorToMinor(Number(l.unit_cost_major)),
          color: l.color,
        })),
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      qc.invalidateQueries({ queryKey: ['motorcycles'] });
      qc.invalidateQueries({ queryKey: ['receiving'] });
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['audit-logs'] });
      setCreateOpen(false);
      toast.success(`PO ${created.po_number} created with ${created.total_units} ordered unit(s).`);
      navigate(`/portal/purchase-orders/${created.id}`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to create PO.'),
  });

  const columns: ColumnDef<PurchaseOrderEnrichedDTO, unknown>[] = [
    {
      accessorKey: 'po_number',
      header: 'PO Number',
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
      cell: ({ row }) => <span className="font-medium">{row.original.supplier_name}</span>,
    },
    {
      id: 'received',
      header: 'Receiving Progress',
      cell: ({ row }) => (
        <span className="text-xs font-medium">
          Received {row.original.received_units} of {row.original.total_units}
        </span>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      accessorKey: 'total_amount',
      header: 'PO Total',
      cell: ({ row }) => <Money amount={row.original.total_amount} className="font-medium" />,
    },
    {
      accessorKey: 'paid_amount',
      header: 'Paid',
      cell: ({ row }) => <Money amount={row.original.paid_amount} className="text-success" />,
    },
    {
      accessorKey: 'balance_owed',
      header: 'Balance Owed',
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

      <DataTable
        columns={columns}
        data={pos}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        onRowClick={(po) => navigate(`/portal/purchase-orders/${po.id}`)}
        emptyTitle="No purchase orders yet"
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create Purchase Order</DialogTitle>
            <DialogDescription>
              Each unit ordered spawns an individual motorcycle record awaiting VIN confirmation in Receiving.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Supplier *</Label>
                <Select value={supplierId} onValueChange={setSupplierId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose supplier..." />
                  </SelectTrigger>
                  <SelectContent>
                    {activeSuppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Expected Arrival</Label>
                <Input
                  type="date"
                  value={expectedAt}
                  onChange={(e) => setExpectedAt(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Order Lines</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      { model_id: '', quantity: 1, unit_cost_major: 350000, color: 'Ember Orange' },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Line
                </Button>
              </div>
              {lines.map((line, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-input border border-border p-3 sm:grid-cols-12 sm:items-end"
                >
                  <div className="sm:col-span-5 space-y-1">
                    <Label>Model</Label>
                    <Select
                      value={line.model_id}
                      onValueChange={(val) => {
                        const mdl = activeModels.find((m) => m.id === val);
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  model_id: val,
                                  unit_cost_major: mdl
                                    ? Math.round(minorToMajor(mdl.default_price) * 0.78)
                                    : row.unit_cost_major,
                                }
                              : row,
                          ),
                        );
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Model..." />
                      </SelectTrigger>
                      <SelectContent>
                        {activeModels.map((m) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.brand} {m.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <Label>Qty</Label>
                    <Input
                      type="number"
                      min={1}
                      max={20}
                      value={line.quantity}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, quantity: Number(e.target.value) } : row,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <Label>Unit Cost (ETB)</Label>
                    <Input
                      type="number"
                      min={1}
                      value={line.unit_cost_major}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, unit_cost_major: Number(e.target.value) } : row,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Remove order line"
                      disabled={lines.length === 1}
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <X className="h-4 w-4 text-danger" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!supplierId || lines.some((l) => !l.model_id) || createMut.isPending}
              >
                {createMut.isPending ? 'Creating...' : 'Create Purchase Order'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

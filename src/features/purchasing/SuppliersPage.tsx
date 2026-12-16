import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Ban, Plus, RotateCcw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { isValidEthiopianPhone } from '@/lib/format';
import { services } from '@/services';
import type { SupplierListDTO } from '@/types';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { PermissionGate } from '@/components/common/PermissionGate';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export default function SuppliersPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierListDTO | null>(null);
  const [toggleTarget, setToggleTarget] = useState<{
    supplier: SupplierListDTO;
    action: 'deactivate' | 'reactivate';
  } | null>(null);
  const [formState, setFormState] = useState({
    name: '',
    contact_person: '',
    phone: '+251',
    email: '',
    address: '',
    notes: '',
  });

  const canManage = permissions.canManageSuppliers(actor.role);

  const { data: suppliers = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['suppliers', actor.id],
    queryFn: () => services.purchasing.listSuppliers(actor),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['suppliers'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const saveMut = useMutation({
    mutationFn: () => {
      if (!isValidEthiopianPhone(formState.phone)) {
        throw new Error('Enter a valid Ethiopian phone number (+251...)');
      }
      const payload = {
        name: formState.name.trim(),
        contact_person: formState.contact_person.trim(),
        phone: formState.phone.trim(),
        email: formState.email.trim() || undefined,
        address: formState.address.trim(),
        notes: formState.notes.trim() || undefined,
      };
      return editing
        ? services.purchasing.updateSupplier(actor, editing.id, payload)
        : services.purchasing.createSupplier(actor, payload);
    },
    onSuccess: () => {
      invalidate();
      setModalOpen(false);
      toast.success(editing ? 'Supplier updated.' : 'Supplier created.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Save failed.'),
  });

  const toggleMut = useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: 'deactivate' | 'reactivate'; reason: string }) =>
      action === 'deactivate'
        ? services.purchasing.deactivateSupplier(actor, id, reason)
        : services.purchasing.reactivateSupplier(actor, id, reason),
    onSuccess: () => {
      invalidate();
      setToggleTarget(null);
      toast.success('Supplier status updated.');
    },
  });

  const filtered = suppliers.filter((s) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.contact_person.toLowerCase().includes(q) ||
      s.phone.toLowerCase().includes(q)
    );
  });

  const columns: ColumnDef<SupplierListDTO, unknown>[] = [
    {
      id: 'name',
      header: 'Supplier',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-foreground">{row.original.name}</p>
          <p className="text-xs text-muted-foreground">
            {row.original.contact_person} · {row.original.phone}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'po_count',
      header: 'Purchase Orders',
      cell: ({ row }) => <span>{row.original.po_count}</span>,
    },
    {
      accessorKey: 'total_ordered',
      header: 'Total Ordered',
      cell: ({ row }) => <Money amount={row.original.total_ordered} />,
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
    {
      accessorKey: 'is_active',
      header: 'Status',
      cell: ({ row }) => (
        <StatusBadge status={row.original.is_active ? 'Active' : 'Deactivated'} />
      ),
    },
    ...(canManage
      ? [
          {
            id: 'actions',
            header: 'Actions',
            cell: ({ row }: { row: { original: SupplierListDTO } }) => (
              <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditing(row.original);
                    setFormState({
                      name: row.original.name,
                      contact_person: row.original.contact_person,
                      phone: row.original.phone,
                      email: row.original.email ?? '',
                      address: row.original.address,
                      notes: row.original.notes ?? '',
                    });
                    setModalOpen(true);
                  }}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className={row.original.is_active ? 'text-danger' : ''}
                  onClick={() =>
                    setToggleTarget({
                      supplier: row.original,
                      action: row.original.is_active ? 'deactivate' : 'reactivate',
                    })
                  }
                >
                  {row.original.is_active ? (
                    <>
                      <Ban className="h-3.5 w-3.5" />
                      Deactivate
                    </>
                  ) : (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reactivate
                    </>
                  )}
                </Button>
              </div>
            ),
          } satisfies ColumnDef<SupplierListDTO, unknown>,
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers"
        description="Manage motorcycle suppliers, purchase balances owed, and documents."
        actions={
          <PermissionGate allowed={canManage}>
            <Button
              onClick={() => {
                setEditing(null);
                setFormState({
                  name: '',
                  contact_person: '',
                  phone: '+251',
                  email: '',
                  address: '',
                  notes: '',
                });
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              New Supplier
            </Button>
          </PermissionGate>
        }
      />

      <Card className="p-4">
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search suppliers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={filtered}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        onRowClick={(s) => navigate(`/portal/suppliers/${s.id}`)}
        emptyTitle="No suppliers found"
      />

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Supplier' : 'New Supplier'}</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate();
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label>Company Name *</Label>
              <Input
                value={formState.name}
                onChange={(e) => setFormState((p) => ({ ...p, name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Contact Person *</Label>
              <Input
                value={formState.contact_person}
                onChange={(e) => setFormState((p) => ({ ...p, contact_person: e.target.value }))}
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Phone (+251) *</Label>
                <Input
                  value={formState.phone}
                  onChange={(e) => setFormState((p) => ({ ...p, phone: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Email</Label>
                <Input
                  type="email"
                  value={formState.email}
                  onChange={(e) => setFormState((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Address *</Label>
              <Input
                value={formState.address}
                onChange={(e) => setFormState((p) => ({ ...p, address: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Notes</Label>
              <Textarea
                rows={2}
                value={formState.notes}
                onChange={(e) => setFormState((p) => ({ ...p, notes: e.target.value }))}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMut.isPending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={Boolean(toggleTarget)}
        onOpenChange={(o) => !o && setToggleTarget(null)}
        title={
          toggleTarget?.action === 'deactivate'
            ? `Deactivate ${toggleTarget.supplier.name}`
            : `Reactivate ${toggleTarget?.supplier.name ?? ''}`
        }
        description="Suppliers are deactivated with an audit reason rather than deleted."
        confirmLabel={toggleTarget?.action === 'deactivate' ? 'Deactivate' : 'Reactivate'}
        confirmVariant={toggleTarget?.action === 'deactivate' ? 'destructive' : 'default'}
        isLoading={toggleMut.isPending}
        onConfirm={async (reason) => {
          if (!toggleTarget) return;
          await toggleMut.mutateAsync({
            id: toggleTarget.supplier.id,
            action: toggleTarget.action,
            reason,
          });
        }}
      />
    </div>
  );
}

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { Ban, Plus, RotateCcw, Search } from 'lucide-react';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate, isValidEthiopianPhone } from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import type { SupplierListDTO, SupplierSortField } from '@/types';
import { usePurchasingMutations, useSuppliersList } from './hooks';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

const PAGE_SIZE = 15;

const SORT_COLUMN_MAP: Record<string, SupplierSortField> = {
  name: 'name',
  po_count: 'po_count',
  total_ordered: 'total_ordered',
  balance_owed: 'balance_owed',
  is_active: 'is_active',
};

export default function SuppliersPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'deactivated'>('all');
  const [pageIndex, setPageIndex] = useState(0);
  const [sorting, setSorting] = useState<SortingState>([]);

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
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const canManage = permissions.canManageSuppliers(actor.role);

  const activeSort = sorting[0];
  const sortBy: SupplierSortField = activeSort
    ? SORT_COLUMN_MAP[activeSort.id] ?? 'name'
    : 'name';
  const sortDir: 'asc' | 'desc' = activeSort ? (activeSort.desc ? 'desc' : 'asc') : 'asc';

  const {
    data: pagedResult,
    isLoading,
    isError,
    error,
    refetch,
  } = useSuppliersList({
    search: search.trim() || undefined,
    status: statusFilter,
    sortBy,
    sortDir,
    page: pageIndex,
    pageSize: PAGE_SIZE,
  });

  const suppliers = pagedResult?.items ?? [];
  const totalCount = pagedResult?.totalCount ?? 0;

  const {
    createSupplier,
    updateSupplier,
    deactivateSupplier,
    reactivateSupplier,
  } = usePurchasingMutations();

  const clearFieldError = (field: string) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const openCreateModal = () => {
    setEditing(null);
    setFormState({
      name: '',
      contact_person: '',
      phone: '+251',
      email: '',
      address: '',
      notes: '',
    });
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (supplier: SupplierListDTO) => {
    setEditing(supplier);
    setFormState({
      name: supplier.name,
      contact_person: supplier.contact_person,
      phone: supplier.phone,
      email: supplier.email ?? '',
      address: supplier.address,
      notes: supplier.notes ?? '',
    });
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  };

  const isSaving = createSupplier.isPending || updateSupplier.isPending;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setFieldErrors({});
    setFormError(null);

    const nextErrors: Record<string, string> = {};
    if (!formState.name.trim()) {
      nextErrors.name = 'Company name is required.';
    }
    if (!formState.contact_person.trim()) {
      nextErrors.contact_person = 'Contact person is required.';
    }
    if (!formState.phone.trim() || !isValidEthiopianPhone(formState.phone)) {
      nextErrors.phone = 'Enter a valid Ethiopian phone number (+251...).';
    }
    if (formState.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formState.email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!formState.address.trim()) {
      nextErrors.address = 'Address is required.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    const payload = {
      name: formState.name.trim(),
      contact_person: formState.contact_person.trim(),
      phone: formState.phone.trim(),
      email: formState.email.trim() || undefined,
      address: formState.address.trim(),
      notes: formState.notes.trim() || undefined,
    };

    try {
      if (editing) {
        await updateSupplier.mutateAsync({ id: editing.id, patch: payload });
      } else {
        await createSupplier.mutateAsync(payload);
      }
      setModalOpen(false);
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        setFieldErrors({ [err.field]: err.message });
      } else {
        setFormError(err instanceof Error ? err.message : 'Unable to save supplier.');
      }
    }
  };

  const columns: ColumnDef<SupplierListDTO, unknown>[] = [
    {
      id: 'name',
      accessorKey: 'name',
      header: 'Supplier',
      enableSorting: true,
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-foreground">{row.original.name}</p>
          <p className="text-xs text-muted-foreground">
            {row.original.contact_person} · {row.original.phone}
            {row.original.email ? ` · ${row.original.email}` : ''}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'po_count',
      header: 'Purchase Orders',
      enableSorting: true,
      cell: ({ row }) => (
        <div>
          <span className="font-medium">{row.original.po_count}</span>
          {row.original.last_order_date && (
            <p className="text-[11px] text-muted-foreground">
              Last: {formatDate(row.original.last_order_date)}
            </p>
          )}
        </div>
      ),
    },
    {
      accessorKey: 'total_ordered',
      header: 'Total Ordered',
      enableSorting: true,
      cell: ({ row }) => <Money amount={row.original.total_ordered} />,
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
    {
      accessorKey: 'is_active',
      header: 'Status',
      enableSorting: true,
      cell: ({ row }) => (
        <StatusBadge status={row.original.is_active ? 'Active' : 'Deactivated'} />
      ),
    },
    ...(canManage
      ? [
          {
            id: 'actions',
            header: 'Actions',
            enableSorting: false,
            cell: ({ row }: { row: { original: SupplierListDTO } }) => (
              <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openEditModal(row.original)}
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
        description={
          canManage
            ? 'Manage motorcycle suppliers, purchase balances owed, and documents.'
            : 'Read-only supplier directory and payables balances.'
        }
        actions={
          <PermissionGate allowed={canManage}>
            <Button onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              New Supplier
            </Button>
          </PermissionGate>
        }
      />

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search name, contact, phone, email..."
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
              setStatusFilter(v as 'all' | 'active' | 'deactivated');
              setPageIndex(0);
            }}
          >
            <SelectTrigger aria-label="Filter supplier status" className="w-[170px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Suppliers</SelectItem>
              <SelectItem value="active">Active Only</SelectItem>
              <SelectItem value="deactivated">Deactivated Only</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={suppliers}
        isLoading={isLoading}
        isError={isError}
        errorMessage={error instanceof Error ? error.message : undefined}
        onRetry={() => refetch()}
        onRowClick={(s) => navigate(`/portal/suppliers/${s.id}`)}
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
        emptyTitle="No suppliers found"
        renderMobileCard={(s) => (
          <Card className="p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-foreground">{s.name}</p>
                <p className="text-xs text-muted-foreground">
                  {s.contact_person} · {s.phone}
                </p>
              </div>
              <StatusBadge status={s.is_active ? 'Active' : 'Deactivated'} />
            </div>
            <div className="flex items-center justify-between text-xs pt-1 border-t border-border">
              <span>{s.po_count} PO(s)</span>
              <span>
                Owes: <Money amount={s.balance_owed} className="font-semibold text-warning" />
              </span>
            </div>
          </Card>
        )}
      />

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Supplier' : 'New Supplier'}</DialogTitle>
          </DialogHeader>
          <form noValidate onSubmit={handleSave} className="space-y-3">
            {formError && (
              <p
                role="alert"
                className="rounded-input border border-danger/40 bg-danger/10 px-3 py-2 text-xs font-medium text-danger"
              >
                {formError}
              </p>
            )}
            <div className="space-y-1">
              <Label htmlFor="sup-name">Company Name *</Label>
              <Input
                id="sup-name"
                aria-invalid={Boolean(fieldErrors.name)}
                value={formState.name}
                onChange={(e) => {
                  setFormState((p) => ({ ...p, name: e.target.value }));
                  clearFieldError('name');
                }}
              />
              {fieldErrors.name && (
                <p role="alert" className="text-xs text-danger">
                  {fieldErrors.name}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="sup-contact">Contact Person *</Label>
              <Input
                id="sup-contact"
                aria-invalid={Boolean(fieldErrors.contact_person)}
                value={formState.contact_person}
                onChange={(e) => {
                  setFormState((p) => ({ ...p, contact_person: e.target.value }));
                  clearFieldError('contact_person');
                }}
              />
              {fieldErrors.contact_person && (
                <p role="alert" className="text-xs text-danger">
                  {fieldErrors.contact_person}
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="sup-phone">Phone (+251) *</Label>
                <Input
                  id="sup-phone"
                  aria-invalid={Boolean(fieldErrors.phone)}
                  value={formState.phone}
                  onChange={(e) => {
                    setFormState((p) => ({ ...p, phone: e.target.value }));
                    clearFieldError('phone');
                  }}
                />
                {fieldErrors.phone && (
                  <p role="alert" className="text-xs text-danger">
                    {fieldErrors.phone}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="sup-email">Email</Label>
                <Input
                  id="sup-email"
                  type="email"
                  aria-invalid={Boolean(fieldErrors.email)}
                  value={formState.email}
                  onChange={(e) => {
                    setFormState((p) => ({ ...p, email: e.target.value }));
                    clearFieldError('email');
                  }}
                />
                {fieldErrors.email && (
                  <p role="alert" className="text-xs text-danger">
                    {fieldErrors.email}
                  </p>
                )}
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sup-address">Address *</Label>
              <Input
                id="sup-address"
                aria-invalid={Boolean(fieldErrors.address)}
                value={formState.address}
                onChange={(e) => {
                  setFormState((p) => ({ ...p, address: e.target.value }));
                  clearFieldError('address');
                }}
              />
              {fieldErrors.address && (
                <p role="alert" className="text-xs text-danger">
                  {fieldErrors.address}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="sup-notes">Notes</Label>
              <Textarea
                id="sup-notes"
                rows={2}
                value={formState.notes}
                onChange={(e) => setFormState((p) => ({ ...p, notes: e.target.value }))}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save'}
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
        description={
          toggleTarget?.action === 'deactivate'
            ? 'Deactivating blocks new purchase orders for this supplier without altering existing orders.'
            : 'Reactivate this supplier for future purchase orders.'
        }
        confirmLabel={toggleTarget?.action === 'deactivate' ? 'Deactivate' : 'Reactivate'}
        confirmVariant={toggleTarget?.action === 'deactivate' ? 'destructive' : 'default'}
        reasonRequired={toggleTarget?.action === 'deactivate'}
        isLoading={deactivateSupplier.isPending || reactivateSupplier.isPending}
        onConfirm={async (reason) => {
          if (!toggleTarget) return;
          if (toggleTarget.action === 'deactivate') {
            await deactivateSupplier.mutateAsync({ id: toggleTarget.supplier.id, reason });
          } else {
            await reactivateSupplier.mutateAsync({
              id: toggleTarget.supplier.id,
              reason: reason || undefined,
            });
          }
          setToggleTarget(null);
        }}
      />
    </div>
  );
}

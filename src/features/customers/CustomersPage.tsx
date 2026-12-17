import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { Lock, Plus, Search, Upload } from 'lucide-react';
import { appConfig } from '@/config/app';
import { formatDate, isValidEthiopianPhone } from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import type { CustomerListDTO, CustomerSortField } from '@/types';
import { useCustomerMutations, useCustomersList } from './hooks';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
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

const customerSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name is required'),
  phone: z.string().trim().refine(isValidEthiopianPhone, 'Enter a valid +251 phone number'),
  email: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  address: z.string().trim().min(2, 'Address is required'),
  national_id_number: z.string().trim().min(4, 'National ID number is required'),
  follow_up_date: z.string().optional(),
  follow_up_note: z.string().optional(),
});

type CustomerFormValues = z.infer<typeof customerSchema>;
type FormFieldName = keyof CustomerFormValues;

const SORT_COLUMN_MAP: Record<string, CustomerSortField> = {
  name: 'full_name',
  balance_owed: 'balance_owed',
  follow_up_date: 'follow_up_date',
  created_at: 'created_at',
};

const PAGE_SIZE = 15;

export default function CustomersPage() {
  const navigate = useNavigate();
  const isSupabaseCustomers = appConfig.dataSources.customers === 'supabase';

  const [search, setSearch] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [formServerError, setFormServerError] = useState<string | null>(null);
  const [idPhotoData, setIdPhotoData] = useState<string | undefined>(undefined);

  const activeSort = sorting[0];
  const sortBy: CustomerSortField = activeSort
    ? SORT_COLUMN_MAP[activeSort.id] ?? 'created_at'
    : 'created_at';
  const sortDir: 'asc' | 'desc' = activeSort ? (activeSort.desc ? 'desc' : 'asc') : 'desc';

  const {
    data: pagedResult,
    isLoading,
    isError,
    error,
    refetch,
  } = useCustomersList({
    search: search.trim() || undefined,
    sortBy,
    sortDir,
    page: pageIndex,
    pageSize: PAGE_SIZE,
  });

  const { createCustomer } = useCustomerMutations();
  const customers = pagedResult?.items ?? [];
  const totalCount = pagedResult?.totalCount ?? 0;

  const form = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      full_name: '',
      phone: '+251',
      email: '',
      address: '',
      national_id_number: '',
      follow_up_date: '',
      follow_up_note: '',
    },
  });

  const openModal = () => {
    setFormServerError(null);
    setIdPhotoData(undefined);
    form.reset({
      full_name: '',
      phone: '+251',
      email: '',
      address: '',
      national_id_number: '',
      follow_up_date: '',
      follow_up_note: '',
    });
    setModalOpen(true);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isSupabaseCustomers) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setIdPhotoData(String(reader.result));
    reader.readAsDataURL(file);
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setFormServerError(null);
    try {
      await createCustomer.mutateAsync({
        full_name: values.full_name.trim(),
        phone: values.phone.trim(),
        email: values.email?.trim() || undefined,
        address: values.address.trim(),
        national_id_number: values.national_id_number.trim(),
        ...(isSupabaseCustomers
          ? {}
          : {
              id_photo: idPhotoData,
              follow_up_date: values.follow_up_date || undefined,
              follow_up_note: values.follow_up_note || undefined,
            }),
      });
      setModalOpen(false);
      setIdPhotoData(undefined);
      form.reset();
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        const knownFields: FormFieldName[] = [
          'full_name',
          'phone',
          'email',
          'address',
          'national_id_number',
        ];
        if (knownFields.includes(err.field as FormFieldName)) {
          form.setError(err.field as FormFieldName, { type: 'server', message: err.message });
          return;
        }
      }
      setFormServerError(
        err instanceof Error ? err.message : 'Unable to create customer. Please try again.',
      );
    }
  });

  const columns: ColumnDef<CustomerListDTO, unknown>[] = [
    {
      id: 'name',
      accessorKey: 'full_name',
      header: 'Customer',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-foreground">{row.original.full_name}</p>
          <p className="text-xs text-muted-foreground">{row.original.phone}</p>
        </div>
      ),
    },
    {
      accessorKey: 'national_id_number',
      header: 'National ID',
      enableSorting: false,
      cell: ({ row }) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.national_id_number}
        </span>
      ),
    },
    ...(!isSupabaseCustomers
      ? [
          {
            accessorKey: 'purchases_count',
            header: 'Purchases',
            enableSorting: false,
            cell: ({ row }: { row: { original: CustomerListDTO } }) => (
              <span className="font-medium">{row.original.purchases_count ?? 0}</span>
            ),
          } satisfies ColumnDef<CustomerListDTO, unknown>,
        ]
      : []),
    {
      accessorKey: 'balance_owed',
      header: 'Balance Owed',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <Money
            amount={row.original.balance_owed}
            className={row.original.balance_owed > 0 ? 'font-semibold' : 'text-muted-foreground'}
          />
          {!isSupabaseCustomers && row.original.has_overdue && <StatusBadge status="Overdue" />}
        </div>
      ),
    },
    {
      id: 'follow_up_date',
      accessorKey: 'follow_up_date',
      header: 'Next Follow-up',
      cell: ({ row }) => (
        <div>
          <span className="text-xs text-muted-foreground">
            {formatDate(row.original.follow_up_date)}
          </span>
          {row.original.follow_up_note && (
            <p
              className="max-w-[200px] truncate text-[11px] text-muted-foreground"
              title={row.original.follow_up_note}
            >
              {row.original.follow_up_note}
            </p>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        description="Search customers by name, phone, email, or purchased VIN. National ID photos are kept private."
        actions={
          <Button onClick={openModal}>
            <Plus className="h-4 w-4" />
            New Customer
          </Button>
        }
      />

      <Card className="p-4">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name, phone, email, or VIN..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPageIndex(0);
            }}
            className="pl-9"
          />
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={customers}
        pageSize={PAGE_SIZE}
        isLoading={isLoading}
        isError={isError}
        errorMessage={error instanceof Error ? error.message : undefined}
        onRetry={() => refetch()}
        onRowClick={(c) => navigate(`/portal/customers/${c.id}`)}
        emptyTitle="No customers found"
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
        renderMobileCard={(c) => (
          <Card className="p-4 space-y-2">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-semibold">{c.full_name}</p>
                <p className="text-xs text-muted-foreground">{c.phone}</p>
                <p className="font-mono text-[11px] text-muted-foreground">{c.national_id_number}</p>
              </div>
              {!isSupabaseCustomers && c.has_overdue && <StatusBadge status="Overdue" />}
            </div>
            <div className="flex items-center justify-between text-xs pt-1 border-t border-border">
              <span>
                {!isSupabaseCustomers
                  ? `${c.purchases_count ?? 0} purchase(s)`
                  : c.follow_up_date
                    ? `Follow-up: ${formatDate(c.follow_up_date)}`
                    : 'No follow-up'}
              </span>
              <Money amount={c.balance_owed} className="font-semibold" />
            </div>
          </Card>
        )}
      />

      <Dialog
        open={modalOpen}
        onOpenChange={(open) => {
          if (!open) setFormServerError(null);
          setModalOpen(open);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Customer</DialogTitle>
            <DialogDescription>
              Customer ID documents are kept private and never exposed publicly.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onSubmit} className="space-y-4">
            {formServerError && (
              <div
                role="alert"
                className="rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs font-medium text-danger"
              >
                {formServerError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="cust-name">Full Name *</Label>
                <Input
                  id="cust-name"
                  aria-invalid={Boolean(form.formState.errors.full_name)}
                  {...form.register('full_name')}
                />
                {form.formState.errors.full_name && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.full_name.message}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="cust-phone">Phone (+251) *</Label>
                <Input
                  id="cust-phone"
                  aria-invalid={Boolean(form.formState.errors.phone)}
                  {...form.register('phone')}
                />
                {form.formState.errors.phone && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.phone.message}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="cust-email">Email (Optional)</Label>
                <Input
                  id="cust-email"
                  type="email"
                  aria-invalid={Boolean(form.formState.errors.email)}
                  {...form.register('email')}
                />
                {form.formState.errors.email && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.email.message}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="cust-nid">National ID No. *</Label>
                <Input
                  id="cust-nid"
                  aria-invalid={Boolean(form.formState.errors.national_id_number)}
                  {...form.register('national_id_number')}
                  placeholder="ETH-AA-..."
                />
                {form.formState.errors.national_id_number && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.national_id_number.message}
                  </p>
                )}
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="cust-addr">Address *</Label>
                <Input
                  id="cust-addr"
                  aria-invalid={Boolean(form.formState.errors.address)}
                  {...form.register('address')}
                />
                {form.formState.errors.address && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.address.message}
                  </p>
                )}
              </div>

              {!isSupabaseCustomers && (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="cust-fdate">Follow-up Date</Label>
                    <Input id="cust-fdate" type="date" {...form.register('follow_up_date')} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="cust-fnote">Follow-up Note</Label>
                    <Input id="cust-fnote" {...form.register('follow_up_note')} />
                  </div>
                </>
              )}
            </div>

            <div className="space-y-1.5 rounded-input border border-border bg-slate-50/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <Label className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-ember" />
                  National ID Photo
                </Label>
                <Badge variant="ember">Private</Badge>
              </div>

              {isSupabaseCustomers ? (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button type="button" size="sm" variant="outline" disabled>
                    <Upload className="h-3.5 w-3.5" />
                    Upload ID Photo
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    ID photo storage is not connected yet
                  </p>
                </div>
              ) : (
                <div className="flex items-center gap-3 pt-1">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-input border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-muted">
                    <Upload className="h-3.5 w-3.5" />
                    {idPhotoData ? 'Replace ID Photo' : 'Upload ID Photo'}
                    <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
                  </label>
                  {idPhotoData && <span className="text-xs text-success">Photo attached</span>}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createCustomer.isPending}>
                {createCustomer.isPending ? 'Creating...' : 'Save Customer'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

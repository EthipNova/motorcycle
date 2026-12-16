import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, Search, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate, isValidEthiopianPhone } from '@/lib/format';
import { services } from '@/services';
import type { CustomerListDTO } from '@/types';
import { Money } from '@/components/common/Money';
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

const customerSchema = z.object({
  full_name: z.string().min(2, 'Full name is required'),
  phone: z.string().refine(isValidEthiopianPhone, 'Enter a valid +251 phone number'),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  address: z.string().min(2, 'Address is required'),
  national_id_number: z.string().min(4, 'National ID number is required'),
  follow_up_date: z.string().optional(),
  follow_up_note: z.string().optional(),
});

type CustomerFormValues = z.infer<typeof customerSchema>;

export default function CustomersPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [idPhotoData, setIdPhotoData] = useState<string | undefined>(undefined);

  const { data: customers = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['customers', actor.id, search],
    queryFn: () => services.customers.list(actor, search),
  });

  const createMut = useMutation({
    mutationFn: (input: {
      full_name: string;
      phone: string;
      email?: string;
      address: string;
      national_id_number: string;
      id_photo?: string;
      follow_up_date?: string;
      follow_up_note?: string;
    }) => services.customers.create(actor, input),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['audit-logs'] });
      setModalOpen(false);
      setIdPhotoData(undefined);
      form.reset();
      toast.success(`Customer ${created.full_name} created.`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to create customer.'),
  });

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

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setIdPhotoData(String(reader.result));
    reader.readAsDataURL(file);
  };

  const onSubmit = form.handleSubmit(async (values) => {
    await createMut.mutateAsync({
      full_name: values.full_name,
      phone: values.phone,
      email: values.email || undefined,
      address: values.address,
      national_id_number: values.national_id_number,
      id_photo: idPhotoData,
      follow_up_date: values.follow_up_date || undefined,
      follow_up_note: values.follow_up_note || undefined,
    });
  });

  const columns: ColumnDef<CustomerListDTO, unknown>[] = [
    {
      id: 'name',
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
      cell: ({ row }) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.national_id_number}
        </span>
      ),
    },
    {
      accessorKey: 'purchases_count',
      header: 'Purchases',
      cell: ({ row }) => <span className="font-medium">{row.original.purchases_count}</span>,
    },
    {
      accessorKey: 'balance_owed',
      header: 'Balance Owed',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <Money
            amount={row.original.balance_owed}
            className={row.original.balance_owed > 0 ? 'font-semibold' : 'text-muted-foreground'}
          />
          {row.original.has_overdue && <StatusBadge status="Overdue" />}
        </div>
      ),
    },
    {
      accessorKey: 'follow_up_date',
      header: 'Next Follow-up',
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {formatDate(row.original.follow_up_date)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        description="Search customers by name, phone, or purchased VIN. National ID photos are kept private."
        actions={
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            New Customer
          </Button>
        }
      />

      <Card className="p-4">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name, phone, ID, or VIN..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={customers}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        onRowClick={(c) => navigate(`/portal/customers/${c.id}`)}
        emptyTitle="No customers found"
        renderMobileCard={(c) => (
          <Card className="p-4 space-y-2">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-semibold">{c.full_name}</p>
                <p className="text-xs text-muted-foreground">{c.phone}</p>
              </div>
              {c.has_overdue && <StatusBadge status="Overdue" />}
            </div>
            <div className="flex items-center justify-between text-xs pt-1 border-t border-border">
              <span>{c.purchases_count} purchase(s)</span>
              <Money amount={c.balance_owed} className="font-semibold" />
            </div>
          </Card>
        )}
      />

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Customer</DialogTitle>
            <DialogDescription>
              Customer ID documents are stored privately and never exposed publicly.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="cust-name">Full Name *</Label>
                <Input id="cust-name" {...form.register('full_name')} />
                {form.formState.errors.full_name && (
                  <p role="alert" className="text-xs text-danger">{form.formState.errors.full_name.message}</p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="cust-phone">Phone (+251) *</Label>
                <Input id="cust-phone" {...form.register('phone')} />
                {form.formState.errors.phone && (
                  <p role="alert" className="text-xs text-danger">{form.formState.errors.phone.message}</p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="cust-email">Email (Optional)</Label>
                <Input id="cust-email" type="email" {...form.register('email')} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cust-nid">National ID No. *</Label>
                <Input id="cust-nid" {...form.register('national_id_number')} placeholder="ETH-AA-..." />
                {form.formState.errors.national_id_number && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.national_id_number.message}
                  </p>
                )}
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="cust-addr">Address *</Label>
                <Input id="cust-addr" {...form.register('address')} />
                {form.formState.errors.address && (
                  <p role="alert" className="text-xs text-danger">{form.formState.errors.address.message}</p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="cust-fdate">Follow-up Date</Label>
                <Input id="cust-fdate" type="date" {...form.register('follow_up_date')} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cust-fnote">Follow-up Note</Label>
                <Input id="cust-fnote" {...form.register('follow_up_note')} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>National ID Photo (Private)</Label>
              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-input border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-muted">
                  <Upload className="h-3.5 w-3.5" />
                  {idPhotoData ? 'Replace ID Photo' : 'Upload ID Photo'}
                  <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
                </label>
                {idPhotoData && <span className="text-xs text-success">Photo attached</span>}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMut.isPending}>
                {createMut.isPending ? 'Creating...' : 'Save Customer'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

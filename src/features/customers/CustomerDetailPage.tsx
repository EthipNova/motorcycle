import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  Lock,
  Plus,
  ShoppingBag,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { appConfig, isReturnsSupabaseEnabled } from '@/config/app';
import { permissions } from '@/config/permissions';
import { strings } from '@/config/strings';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate, formatDateTime, isValidEthiopianPhone } from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import { buildUpdateCustomerChanges } from '@/services/supabase/customersMapper';
import { formatLocalDateISO } from '@/services/supabase/leadsMapper';
import { useCustomerDetail, useCustomerMutations } from './hooks';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { PermissionGate } from '@/components/common/PermissionGate';
import { ErrorState, PageSkeleton } from '@/components/common/StateViews';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

type EditFieldName = 'full_name' | 'phone' | 'email' | 'address' | 'national_id_number';

export default function CustomerDetailPage() {
  const { id } = useParams();
  const actor = usePortalUser();
  const navigate = useNavigate();
  const isSupabaseCustomers = appConfig.dataSources.customers === 'supabase';
  const localToday = formatLocalDateISO();

  const [revealIdPhoto, setRevealIdPhoto] = useState(false);
  useEffect(() => {
    setRevealIdPhoto(false);
  }, [id]);

  const [followUpNote, setFollowUpNote] = useState('');
  const [followUpDate, setFollowUpDate] = useState(() =>
    isSupabaseCustomers ? formatLocalDateISO() : '',
  );
  const [editOpen, setEditOpen] = useState(false);
  const [editFields, setEditFields] = useState({
    full_name: '',
    phone: '',
    email: '',
    address: '',
    national_id_number: '',
  });
  const [editFieldErrors, setEditFieldErrors] = useState<Partial<Record<EditFieldName, string>>>(
    {},
  );
  const [editServerError, setEditServerError] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useCustomerDetail(id);
  const {
    updateCustomer,
    addFollowUp,
    completeFollowUp,
    toggleFollowUpDone,
  } = useCustomerMutations(id);

  if (isLoading) return <PageSkeleton rows={5} />;
  if (isError) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Unable to load customer details.'}
        onRetry={() => refetch()}
      />
    );
  }
  if (!data) {
    return (
      <ErrorState
        title="Customer not found"
        onRetry={() => refetch()}
      />
    );
  }

  const { customer, sales, payments, warranties } = data;

  const openEditModal = () => {
    setEditFieldErrors({});
    setEditServerError(null);
    setEditFields({
      full_name: customer.full_name,
      phone: customer.phone,
      email: customer.email ?? '',
      address: customer.address,
      national_id_number: customer.national_id_number,
    });
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditFieldErrors({});
    setEditServerError(null);

    const nextFieldErrors: Partial<Record<EditFieldName, string>> = {};
    if (editFields.full_name.trim().length < 2) {
      nextFieldErrors.full_name = 'Full name is required';
    }
    if (!isValidEthiopianPhone(editFields.phone.trim())) {
      nextFieldErrors.phone = 'Enter a valid +251 phone number';
    }
    if (
      editFields.email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editFields.email.trim())
    ) {
      nextFieldErrors.email = 'Invalid email';
    }
    if (editFields.address.trim().length < 2) {
      nextFieldErrors.address = 'Address is required';
    }
    if (editFields.national_id_number.trim().length < 4) {
      nextFieldErrors.national_id_number = 'National ID number is required';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setEditFieldErrors(nextFieldErrors);
      return;
    }

    const trimmedPatch = {
      full_name: editFields.full_name.trim(),
      phone: editFields.phone.trim(),
      email: editFields.email.trim() || undefined,
      address: editFields.address.trim(),
      national_id_number: editFields.national_id_number.trim(),
    };

    if (isSupabaseCustomers) {
      const diff = buildUpdateCustomerChanges(customer, {
        ...trimmedPatch,
        email: editFields.email.trim(),
      });
      if (Object.keys(diff).length === 0) {
        toast.info('No changes to save.');
        setEditOpen(false);
        return;
      }
    }

    try {
      await updateCustomer.mutateAsync({
        id: customer.id,
        patch: {
          ...trimmedPatch,
          ...(isSupabaseCustomers ? { email: editFields.email.trim() } : {}),
        },
      });
      setEditOpen(false);
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        const known: EditFieldName[] = [
          'full_name',
          'phone',
          'email',
          'address',
          'national_id_number',
        ];
        if (known.includes(err.field as EditFieldName)) {
          setEditFieldErrors({ [err.field]: err.message });
          return;
        }
      }
      setEditServerError(
        err instanceof Error ? err.message : 'Unable to save customer profile.',
      );
    }
  };

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link to="/portal/customers">
          <ArrowLeft className="h-4 w-4" />
          Customers
        </Link>
      </Button>

      <PageHeader
        title={customer.full_name}
        description={`${customer.phone} · National ID: ${customer.national_id_number}`}
        badge={
          !isSupabaseCustomers && customer.has_overdue ? (
            <StatusBadge status="Overdue" />
          ) : undefined
        }
        actions={
          <>
            <Button variant="outline" onClick={openEditModal}>
              Edit Profile
            </Button>
            <PermissionGate allowed={permissions.canCreateSale(actor.role)}>
              {appConfig.dataSources.customers !== appConfig.dataSources.sales ? (
                <Tooltip delayDuration={120}>
                  <TooltipTrigger asChild>
                    <span tabIndex={0} className="inline-flex cursor-not-allowed">
                      <Button disabled>
                        <ShoppingBag className="h-4 w-4" />
                        New Sale
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    {isSupabaseCustomers
                      ? 'Sales is not connected to the database yet'
                      : 'Customers and Sales use different data sources'}
                  </TooltipContent>
                </Tooltip>
              ) : (
                <Button onClick={() => navigate(`/portal/sales/new?customerId=${customer.id}`)}>
                  <ShoppingBag className="h-4 w-4" />
                  New Sale
                </Button>
              )}
            </PermissionGate>
          </>
        }
      />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="purchases">Purchases ({sales.length})</TabsTrigger>
          <TabsTrigger value="payments">Payments ({payments.length})</TabsTrigger>
          <TabsTrigger value="followups">
            Follow-ups ({customer.follow_up_history.length})
          </TabsTrigger>
          <TabsTrigger value="warranty">Warranty ({warranties.length})</TabsTrigger>
        </TabsList>

        {/* Overview + Private ID Photo */}
        <TabsContent value="overview">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Contact & Financial Summary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-semibold uppercase text-muted-foreground">Phone</dt>
                    <dd className="mt-0.5 font-medium">{customer.phone}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase text-muted-foreground">Email</dt>
                    <dd className="mt-0.5">{customer.email ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase text-muted-foreground">Address</dt>
                    <dd className="mt-0.5">{customer.address}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase text-muted-foreground">
                      National ID
                    </dt>
                    <dd className="mt-0.5 font-mono">{customer.national_id_number}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase text-muted-foreground">
                      Total Balance Owed
                    </dt>
                    <dd className="mt-0.5 text-lg font-bold">
                      <Money amount={customer.balance_owed} formulaKey="customerOwes" />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase text-muted-foreground">
                      Next Follow-up
                    </dt>
                    <dd className="mt-0.5">
                      {formatDate(customer.follow_up_date)}
                      {customer.follow_up_note && (
                        <p className="text-xs text-muted-foreground">{customer.follow_up_note}</p>
                      )}
                    </dd>
                  </div>
                </dl>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Lock className="h-4 w-4 text-ember" />
                  National ID Photo
                </CardTitle>
                <Badge variant="ember">Private</Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                {isSupabaseCustomers ? (
                  <>
                    <div className="flex flex-col items-center justify-center rounded-input border border-border bg-graphite-900/90 p-6 text-center text-white">
                      <Lock className="mb-2 h-6 w-6 text-ember" />
                      <p className="text-xs font-medium">Private Identification Document</p>
                      <p className="mt-1 text-[11px] text-slate-300">
                        ID photo storage is not connected yet
                      </p>
                      <div className="mt-3 flex flex-wrap justify-center gap-2">
                        <Button type="button" size="sm" variant="secondary" disabled>
                          <Eye className="h-3.5 w-3.5" />
                          {strings.common.privatePhotoLock}
                        </Button>
                        <Button type="button" size="sm" variant="outline" disabled>
                          <Upload className="h-3.5 w-3.5" />
                          Upload ID Photo
                        </Button>
                      </div>
                    </div>
                  </>
                ) : customer.id_photo ? (
                  <>
                    <div className="relative overflow-hidden rounded-input border border-border bg-graphite-900">
                      <img
                        src={customer.id_photo}
                        alt="Customer National ID"
                        className={`w-full transition duration-200 ${
                          revealIdPhoto ? 'blur-0 opacity-100' : 'blur-lg opacity-35 scale-105'
                        }`}
                      />
                      {!revealIdPhoto && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-graphite-900/65 p-4 text-center text-white">
                          <Lock className="mb-2 h-6 w-6 text-ember" />
                          <p className="text-xs font-medium">
                            Private Identification Document
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            className="mt-3"
                            onClick={() => setRevealIdPhoto(true)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            {strings.common.privatePhotoLock}
                          </Button>
                        </div>
                      )}
                    </div>
                    {revealIdPhoto && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={() => setRevealIdPhoto(false)}
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                        {strings.common.hidePhoto}
                      </Button>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">No ID photo uploaded.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Purchases */}
        <TabsContent value="purchases">
          <Card className="divide-y divide-border">
            {sales.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                No purchases recorded for this customer.
              </p>
            ) : (
              sales.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold">{s.sale_no}</span>
                      <StatusBadge status={s.status} />
                      {!isSupabaseCustomers && s.has_overdue_installment && (
                        <StatusBadge status="Overdue" />
                      )}
                    </div>
                    <p className="mt-1 text-sm text-foreground">
                      {s.bike_label} · <span className="font-mono text-xs">{s.bike_vin}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">{formatDate(s.created_at)}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right text-sm">
                      <p className="font-semibold">
                        <Money amount={s.final_price} />
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Balance: <Money amount={s.balance_due} />
                      </p>
                    </div>
                    {(actor.role !== 'sales' || isSupabaseCustomers || s.sold_by === actor.id) &&
                      (appConfig.dataSources.customers !== appConfig.dataSources.sales ? (
                        <Tooltip delayDuration={120}>
                          <TooltipTrigger asChild>
                            <span tabIndex={0} className="inline-flex cursor-not-allowed">
                              <Button size="sm" variant="outline" disabled>
                                Open
                              </Button>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>Sales is not connected to the database yet</TooltipContent>
                        </Tooltip>
                      ) : (
                        <Button asChild size="sm" variant="outline">
                          <Link to={`/portal/sales/${s.id}`}>Open</Link>
                        </Button>
                      ))}
                  </div>
                </div>
              ))
            )}
          </Card>
        </TabsContent>

        {/* Payments */}
        <TabsContent value="payments">
          <Card className="divide-y divide-border">
            {payments.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">No payments yet.</p>
            ) : (
              payments.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold">{p.receipt_no}</span>
                      {p.is_refund && <StatusBadge status="Refund" />}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {[p.sale_no, p.bike_label, formatDateTime(p.paid_at)]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <Money amount={p.amount} highlightRefund className="font-semibold" />
                </div>
              ))
            )}
          </Card>
        </TabsContent>

        {/* Follow-ups */}
        <TabsContent value="followups" className="space-y-4">
          <Card className="p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!followUpNote.trim()) return;
                if (isSupabaseCustomers && !followUpDate) return;
                addFollowUp.mutate(
                  {
                    id: customer.id,
                    note: followUpNote.trim(),
                    due_date: followUpDate || (isSupabaseCustomers ? localToday : undefined),
                  },
                  {
                    onSuccess: () => {
                      setFollowUpNote('');
                      setFollowUpDate(isSupabaseCustomers ? formatLocalDateISO() : '');
                    },
                  },
                );
              }}
              className="grid grid-cols-1 gap-3 sm:grid-cols-12"
            >
              <Input
                placeholder="Add follow-up reminder or call note..."
                value={followUpNote}
                onChange={(e) => setFollowUpNote(e.target.value)}
                className="sm:col-span-7"
                required
              />
              <Input
                type="date"
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
                className="sm:col-span-3"
                required={isSupabaseCustomers}
              />
              <Button
                type="submit"
                className="sm:col-span-2"
                disabled={addFollowUp.isPending || !followUpNote.trim()}
              >
                <Plus className="h-4 w-4" />
                Add
              </Button>
            </form>
          </Card>

          <Card className="divide-y divide-border">
            {customer.follow_up_history.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                No follow-ups scheduled yet.
              </p>
            ) : (
              customer.follow_up_history.map((f) => {
                const isDone = f.done;
                const canToggle = !isSupabaseCustomers || !isDone;
                return (
                  <div key={f.id} className="flex items-center justify-between gap-3 p-4">
                    <div className="flex items-start gap-3 text-left">
                      {isDone ? (
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                      ) : (
                        <Circle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                      )}
                      <div>
                        <p
                          className={`text-sm font-medium ${
                            isDone ? 'line-through text-muted-foreground' : 'text-foreground'
                          }`}
                        >
                          {f.note}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {f.due_date ? `Due ${formatDate(f.due_date)}` : 'No due date'}
                          {isDone && f.done_at
                            ? ` · Done ${formatDateTime(f.done_at)}${
                                f.done_by_name ? ` by ${f.done_by_name}` : ''
                              }`
                            : ''}
                        </p>
                      </div>
                    </div>
                    {canToggle && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={completeFollowUp.isPending || toggleFollowUpDone.isPending}
                        onClick={() =>
                          isSupabaseCustomers
                            ? completeFollowUp.mutate({ id: customer.id, entryId: f.id })
                            : toggleFollowUpDone.mutate({ id: customer.id, entryId: f.id })
                        }
                      >
                        {isDone ? 'Reopen' : 'Mark done'}
                      </Button>
                    )}
                  </div>
                );
              })
            )}
          </Card>
        </TabsContent>

        {/* Warranty */}
        <TabsContent value="warranty">
          <Card className="divide-y divide-border">
            {warranties.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Warranties are created automatically once a sale is fully paid.
              </p>
            ) : (
              warranties.map((w) => (
                <div
                  key={w.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{w.bike_label}</span>
                      <StatusBadge status={w.status} />
                    </div>
                    <p className="font-mono text-xs text-muted-foreground">
                      VIN: {w.bike_vin} · {formatDate(w.start_date)} to {formatDate(w.end_date)}
                    </p>
                  </div>
                  {permissions.canManageWarranty(actor.role) &&
                    (isSupabaseCustomers && !isReturnsSupabaseEnabled() ? (
                      <Tooltip delayDuration={120}>
                        <TooltipTrigger asChild>
                          <span tabIndex={0} className="inline-flex cursor-not-allowed">
                            <Button size="sm" variant="outline" disabled>
                              View Warranty
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>Warranty is not connected to the database yet</TooltipContent>
                      </Tooltip>
                    ) : (
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/portal/warranty/${w.id}`}>View Warranty</Link>
                      </Button>
                    ))}
                </div>
              ))
            )}
          </Card>
        </TabsContent>
      </Tabs>

      {/* Edit Modal */}
      <Dialog
        open={editOpen}
        onOpenChange={(open) => {
          if (!open) {
            setEditFieldErrors({});
            setEditServerError(null);
          }
          setEditOpen(open);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Customer Profile</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-3">
            {editServerError && (
              <div
                role="alert"
                className="rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs font-medium text-danger"
              >
                {editServerError}
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="edit-cust-name">Full Name</Label>
              <Input
                id="edit-cust-name"
                aria-invalid={Boolean(editFieldErrors.full_name)}
                value={editFields.full_name}
                onChange={(e) => {
                  setEditFields((p) => ({ ...p, full_name: e.target.value }));
                  setEditFieldErrors((p) => ({ ...p, full_name: undefined }));
                }}
                required
              />
              {editFieldErrors.full_name && (
                <p role="alert" className="text-xs text-danger">
                  {editFieldErrors.full_name}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-cust-phone">Phone</Label>
              <Input
                id="edit-cust-phone"
                aria-invalid={Boolean(editFieldErrors.phone)}
                value={editFields.phone}
                onChange={(e) => {
                  setEditFields((p) => ({ ...p, phone: e.target.value }));
                  setEditFieldErrors((p) => ({ ...p, phone: undefined }));
                }}
                required
              />
              {editFieldErrors.phone && (
                <p role="alert" className="text-xs text-danger">
                  {editFieldErrors.phone}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-cust-email">Email</Label>
              <Input
                id="edit-cust-email"
                type="email"
                aria-invalid={Boolean(editFieldErrors.email)}
                value={editFields.email}
                onChange={(e) => {
                  setEditFields((p) => ({ ...p, email: e.target.value }));
                  setEditFieldErrors((p) => ({ ...p, email: undefined }));
                }}
              />
              {editFieldErrors.email && (
                <p role="alert" className="text-xs text-danger">
                  {editFieldErrors.email}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-cust-addr">Address</Label>
              <Input
                id="edit-cust-addr"
                aria-invalid={Boolean(editFieldErrors.address)}
                value={editFields.address}
                onChange={(e) => {
                  setEditFields((p) => ({ ...p, address: e.target.value }));
                  setEditFieldErrors((p) => ({ ...p, address: undefined }));
                }}
                required
              />
              {editFieldErrors.address && (
                <p role="alert" className="text-xs text-danger">
                  {editFieldErrors.address}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-cust-nid">National ID No.</Label>
              <Input
                id="edit-cust-nid"
                aria-invalid={Boolean(editFieldErrors.national_id_number)}
                value={editFields.national_id_number}
                onChange={(e) => {
                  setEditFields((p) => ({ ...p, national_id_number: e.target.value }));
                  setEditFieldErrors((p) => ({ ...p, national_id_number: undefined }));
                }}
                required
              />
              {editFieldErrors.national_id_number && (
                <p role="alert" className="text-xs text-danger">
                  {editFieldErrors.national_id_number}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateCustomer.isPending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

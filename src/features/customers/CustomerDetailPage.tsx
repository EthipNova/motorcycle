import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  Lock,
  Plus,
  ShoppingBag,
} from 'lucide-react';
import { toast } from 'sonner';
import { strings } from '@/config/strings';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate, formatDateTime } from '@/lib/format';
import { services } from '@/services';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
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

export default function CustomerDetailPage() {
  const { id } = useParams();
  const actor = usePortalUser();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [revealIdPhoto, setRevealIdPhoto] = useState(false);
  useEffect(() => {
    setRevealIdPhoto(false);
  }, [id]);
  const [followUpNote, setFollowUpNote] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [editFields, setEditFields] = useState({
    full_name: '',
    phone: '',
    email: '',
    address: '',
    national_id_number: '',
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['customer', id, actor.id],
    queryFn: () => services.customers.getById(actor, id!),
    enabled: Boolean(id),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['customer', id] });
    qc.invalidateQueries({ queryKey: ['customers'] });
  };

  const addFollowUpMut = useMutation({
    mutationFn: () =>
      services.customers.addFollowUp(actor, id!, {
        note: followUpNote,
        due_date: followUpDate || undefined,
      }),
    onSuccess: () => {
      invalidate();
      setFollowUpNote('');
      setFollowUpDate('');
      toast.success('Follow-up added.');
    },
  });

  const toggleFollowUpMut = useMutation({
    mutationFn: (entryId: string) =>
      services.customers.toggleFollowUpDone(actor, id!, entryId),
    onSuccess: () => invalidate(),
  });

  const editMut = useMutation({
    mutationFn: () =>
      services.customers.update(actor, id!, {
        ...editFields,
        email: editFields.email || undefined,
      }),
    onSuccess: () => {
      invalidate();
      setEditOpen(false);
      toast.success('Customer updated.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Update failed.'),
  });

  if (isLoading) return <PageSkeleton rows={5} />;
  if (isError || !data) {
    return (
      <ErrorState
        title="Customer not found"
        onRetry={() => refetch()}
      />
    );
  }

  const { customer, sales, payments, warranties } = data;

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
        badge={customer.has_overdue ? <StatusBadge status="Overdue" /> : undefined}
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setEditFields({
                  full_name: customer.full_name,
                  phone: customer.phone,
                  email: customer.email ?? '',
                  address: customer.address,
                  national_id_number: customer.national_id_number,
                });
                setEditOpen(true);
              }}
            >
              Edit Profile
            </Button>
            <Button onClick={() => navigate(`/portal/sales/new?customerId=${customer.id}`)}>
              <ShoppingBag className="h-4 w-4" />
              New Sale
            </Button>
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
                    <dd className="mt-0.5">{formatDate(customer.follow_up_date)}</dd>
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
                {customer.id_photo ? (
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
                      {s.has_overdue_installment && <StatusBadge status="Overdue" />}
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
                    {(actor.role !== 'sales' || s.sold_by === actor.id) && (
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/portal/sales/${s.id}`}>Open</Link>
                      </Button>
                    )}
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
                      {p.sale_no} · {p.bike_label} · {formatDateTime(p.paid_at)}
                    </p>
                  </div>
                  <Money
                    amount={p.amount}
                    highlightRefund
                    className="font-semibold"
                  />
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
                addFollowUpMut.mutate();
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
              />
              <Button type="submit" className="sm:col-span-2" disabled={addFollowUpMut.isPending}>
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
              customer.follow_up_history.map((f) => (
                <div key={f.id} className="flex items-center justify-between gap-3 p-4">
                  <button
                    type="button"
                    onClick={() => toggleFollowUpMut.mutate(f.id)}
                    className="flex items-start gap-3 text-left"
                  >
                    {f.done ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                    ) : (
                      <Circle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                    )}
                    <div>
                      <p
                        className={`text-sm font-medium ${
                          f.done ? 'line-through text-muted-foreground' : 'text-foreground'
                        }`}
                      >
                        {f.note}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {f.due_date ? `Due ${formatDate(f.due_date)}` : 'No due date'}
                      </p>
                    </div>
                  </button>
                </div>
              ))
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
                  {actor.role !== 'sales' && (
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/portal/warranty/${w.id}`}>View Warranty</Link>
                    </Button>
                  )}
                </div>
              ))
            )}
          </Card>
        </TabsContent>
      </Tabs>

      {/* Edit Modal */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Customer Profile</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              editMut.mutate();
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label>Full Name</Label>
              <Input
                value={editFields.full_name}
                onChange={(e) => setEditFields((p) => ({ ...p, full_name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Phone</Label>
              <Input
                value={editFields.phone}
                onChange={(e) => setEditFields((p) => ({ ...p, phone: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Email</Label>
              <Input
                type="email"
                value={editFields.email}
                onChange={(e) => setEditFields((p) => ({ ...p, email: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Address</Label>
              <Input
                value={editFields.address}
                onChange={(e) => setEditFields((p) => ({ ...p, address: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1">
              <Label>National ID No.</Label>
              <Input
                value={editFields.national_id_number}
                onChange={(e) =>
                  setEditFields((p) => ({ ...p, national_id_number: e.target.value }))
                }
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={editMut.isPending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

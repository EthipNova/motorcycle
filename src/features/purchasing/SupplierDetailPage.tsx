import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CreditCard, FileText, Paperclip } from 'lucide-react';
import { isPurchasingSupabaseEnabled } from '@/config/app';
import { permissions } from '@/config/permissions';
import ForbiddenPage from '@/features/auth/ForbiddenPage';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate, formatFileSize } from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import { usePurchasingMutations, useSupplierDetail } from './hooks';
import { SupplierPaymentDialog } from './SupplierPaymentDialog';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, PageSkeleton } from '@/components/common/StateViews';
import { StatusBadge } from '@/components/common/StatusBadge';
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

export default function SupplierDetailPage() {
  const { id } = useParams();
  const actor = usePortalUser();
  const isSupabasePurchasing = isPurchasingSupabaseEnabled();

  const [payOpen, setPayOpen] = useState(false);
  const [docOpen, setDocOpen] = useState(false);
  const [docName, setDocName] = useState('');

  const { data, isLoading, isError, error, refetch } = useSupplierDetail(id);
  const { addSupplierAttachment } = usePurchasingMutations();

  if (isLoading) return <PageSkeleton rows={4} />;
  if (error instanceof ServiceError && error.status === 403) {
    return <ForbiddenPage />;
  }
  if (isError) {
    return (
      <ErrorState
        title="Unable to load supplier"
        message={error instanceof Error ? error.message : 'Unable to load supplier profile.'}
        onRetry={() => refetch()}
      />
    );
  }
  if (!data) {
    return (
      <ErrorState
        title="Supplier not found"
        message="This supplier record could not be found."
        onRetry={() => refetch()}
      />
    );
  }

  const { supplier, purchase_orders, payments } = data;
  const payablePOs = purchase_orders.filter((p) => p.status !== 'Cancelled' && p.balance_owed > 0);
  const canPay = permissions.canRecordSupplierPayment(actor.role);
  const canManage = permissions.canManageSuppliers(actor.role);

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link to="/portal/suppliers">
          <ArrowLeft className="h-4 w-4" />
          Suppliers
        </Link>
      </Button>

      <PageHeader
        title={supplier.name}
        description={`${supplier.contact_person} · ${supplier.phone} · ${supplier.address}`}
        badge={<StatusBadge status={supplier.is_active ? 'Active' : 'Deactivated'} />}
        actions={
          canPay && payablePOs.length > 0 ? (
            <Button onClick={() => setPayOpen(true)}>
              <CreditCard className="h-4 w-4" />
              Record Supplier Payment
            </Button>
          ) : undefined
        }
      />

      {!supplier.is_active && supplier.deactivation_reason && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-input border border-danger/30 bg-danger/5 px-4 py-3 text-sm"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
          <div>
            <p className="font-semibold text-foreground">Supplier Deactivated</p>
            <p className="text-xs text-muted-foreground">{supplier.deactivation_reason}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Total Ordered</p>
          <p className="mt-1 font-heading text-2xl font-bold">
            <Money amount={supplier.total_ordered} />
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Total Paid</p>
          <p className="mt-1 font-heading text-2xl font-bold text-success">
            <Money amount={supplier.total_paid} />
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Balance Owed</p>
          <p className="mt-1 font-heading text-2xl font-bold text-warning">
            <Money amount={supplier.balance_owed} formulaKey="weOweSupplier" />
          </p>
        </Card>
      </div>

      {/* Contact Details & Notes */}
      <Card>
        <CardHeader>
          <CardTitle>Supplier Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs font-semibold uppercase text-muted-foreground">Contact Person</dt>
              <dd className="mt-0.5 font-medium">{supplier.contact_person}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-muted-foreground">Phone</dt>
              <dd className="mt-0.5 font-mono">{supplier.phone}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-muted-foreground">Email</dt>
              <dd className="mt-0.5">{supplier.email ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-muted-foreground">Last Order</dt>
              <dd className="mt-0.5">{formatDate(supplier.last_order_date)}</dd>
            </div>
          </dl>
          {supplier.notes && (
            <div className="mt-4 rounded-input border border-border bg-slate-50 p-3 text-sm">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Notes</p>
              <p className="mt-1 text-foreground whitespace-pre-wrap">{supplier.notes}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Purchase Orders ({purchase_orders.length})</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {purchase_orders.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">No purchase orders recorded.</p>
            ) : (
              purchase_orders.map((po) => (
                <div key={po.id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/portal/purchase-orders/${po.id}`}
                        className="font-mono font-semibold text-ember hover:underline"
                      >
                        {po.po_number}
                      </Link>
                      <StatusBadge status={po.status} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Received {po.received_units} of {po.total_units} · {formatDate(po.ordered_at)}
                    </p>
                  </div>
                  <div className="text-right">
                    <Money amount={po.total_amount} className="font-semibold" />
                    <p className="text-xs text-muted-foreground">
                      Owed: <Money amount={po.balance_owed} />
                    </p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Supplier Payments ({payments.length})</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {payments.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">No supplier payments recorded.</p>
            ) : (
              payments.map((sp) => (
                <div key={sp.id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <Link
                      to={`/portal/purchase-orders/${sp.po_id}`}
                      className="font-mono font-semibold text-ember hover:underline"
                    >
                      {sp.po_number}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(sp.paid_at)} · <span className="capitalize">{sp.method}</span>{' '}
                      {sp.reference_no ? `(${sp.reference_no})` : ''} · By {sp.recorded_by_name}
                    </p>
                  </div>
                  <Money amount={sp.amount} className="font-semibold text-success" />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle>Attachments ({supplier.attachments.length})</CardTitle>
            {isSupabasePurchasing && (
              <p className="mt-1 text-xs text-muted-foreground">
                File uploads are not connected yet
              </p>
            )}
          </div>
          {canManage &&
            (isSupabasePurchasing ? (
              <Button size="sm" variant="outline" disabled>
                <Paperclip className="h-3.5 w-3.5" />
                Add Attachment
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setDocOpen(true)}>
                <Paperclip className="h-3.5 w-3.5" />
                Add Attachment
              </Button>
            ))}
        </CardHeader>
        <CardContent>
          {supplier.attachments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No documents attached.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {supplier.attachments.map((att) => (
                <li key={att.id} className="flex items-center gap-3 py-2.5">
                  <FileText className="h-4 w-4 text-ember" />
                  <span>{att.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatFileSize(att.size_bytes)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {canPay && (
        <SupplierPaymentDialog
          open={payOpen}
          onOpenChange={setPayOpen}
          supplierId={supplier.id}
          payablePOs={payablePOs}
        />
      )}

      {!isSupabasePurchasing && (
        <Dialog open={docOpen} onOpenChange={setDocOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Attach Document</DialogTitle>
            </DialogHeader>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await addSupplierAttachment.mutateAsync({
                  id: supplier.id,
                  attachment: {
                    name: docName.trim(),
                    category: 'other',
                    mime_type: 'application/pdf',
                    size_bytes: 210000,
                    url: `doc:${docName.trim()}`,
                  },
                });
                setDocOpen(false);
                setDocName('');
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label>Document Name</Label>
                <Input
                  value={docName}
                  onChange={(e) => setDocName(e.target.value)}
                  placeholder="Trade_Agreement.pdf"
                  required
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDocOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={addSupplierAttachment.isPending}>
                  Attach
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

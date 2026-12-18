import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CreditCard,
  Edit,
  FileText,
  Paperclip,
  Truck,
} from 'lucide-react';
import { isPurchasingSupabaseEnabled } from '@/config/app';
import { permissions } from '@/config/permissions';
import ForbiddenPage from '@/features/auth/ForbiddenPage';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate, formatFileSize } from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import type { Attachment } from '@/types';
import { usePurchaseOrderDetail, usePurchasingMutations } from './hooks';
import { PurchaseOrderFormDialog } from './PurchaseOrderFormDialog';
import { SupplierPaymentDialog } from './SupplierPaymentDialog';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { ErrorState, PageSkeleton } from '@/components/common/StateViews';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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

export default function PurchaseOrderDetailPage() {
  const { id } = useParams();
  const actor = usePortalUser();
  const isSupabasePurchasing = isPurchasingSupabaseEnabled();

  const [payOpen, setPayOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [transitOpen, setTransitOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const [docOpen, setDocOpen] = useState(false);
  const [docName, setDocName] = useState('');
  const [docCat, setDocCat] = useState<Attachment['category']>('invoice');

  const { data: po, isLoading, isError, error, refetch } = usePurchaseOrderDetail(id);
  const { markPOInTransit, cancelPO, addPOAttachment } = usePurchasingMutations();

  if (isLoading) return <PageSkeleton rows={5} />;
  if (error instanceof ServiceError && error.status === 403) {
    return <ForbiddenPage />;
  }
  if (isError) {
    return (
      <ErrorState
        title="Unable to load purchase order"
        message={error instanceof Error ? error.message : 'Unable to load purchase order details.'}
        onRetry={() => refetch()}
      />
    );
  }
  if (!po) {
    return (
      <ErrorState
        title="Purchase order not found"
        message="This purchase order could not be found."
        onRetry={() => refetch()}
      />
    );
  }

  const canPay =
    permissions.canRecordSupplierPayment(actor.role) &&
    po.status !== 'Cancelled' &&
    po.balance_owed > 0;
  const canEdit = permissions.canEditPurchaseOrders(actor.role);
  const canCancel = canEdit && (po.status === 'Ordered' || po.status === 'In Transit');
  const canMarkTransit = canEdit && po.status === 'Ordered';
  const canOpenEdit = canEdit && po.status !== 'Cancelled';

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link to="/portal/purchase-orders">
          <ArrowLeft className="h-4 w-4" />
          Purchase Orders
        </Link>
      </Button>

      <PageHeader
        title={po.po_number}
        description={`${po.supplier_name} · Received ${po.received_units} of ${po.total_units} units`}
        badge={<StatusBadge status={po.status} />}
        actions={
          <>
            {canOpenEdit && (
              <Button variant="outline" onClick={() => setEditOpen(true)}>
                <Edit className="h-4 w-4" />
                {po.status === 'Received' ? 'Edit Notes' : 'Edit PO'}
              </Button>
            )}
            {canMarkTransit && (
              <Button variant="outline" onClick={() => setTransitOpen(true)}>
                <Truck className="h-4 w-4" />
                Mark In Transit
              </Button>
            )}
            {canPay && (
              <Button onClick={() => setPayOpen(true)}>
                <CreditCard className="h-4 w-4" />
                Record Supplier Payment
              </Button>
            )}
            {canCancel && (
              <Button
                variant="outline"
                className="text-danger"
                onClick={() => setCancelOpen(true)}
              >
                <Ban className="h-4 w-4" />
                Cancel PO
              </Button>
            )}
          </>
        }
      />

      {po.status === 'Cancelled' && po.cancel_reason && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-input border border-danger/30 bg-danger/5 px-4 py-3 text-sm"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
          <div>
            <p className="font-semibold text-foreground">Purchase Order Cancelled</p>
            <p className="text-xs text-muted-foreground">{po.cancel_reason}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">PO Total</p>
          <p className="mt-1 font-heading text-2xl font-bold">
            <Money amount={po.total_amount} />
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Paid</p>
          <p className="mt-1 font-heading text-2xl font-bold text-success">
            <Money amount={po.paid_amount} />
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">We Owe Supplier</p>
          <p className="mt-1 font-heading text-2xl font-bold text-warning">
            <Money amount={po.balance_owed} formulaKey="weOweSupplier" />
          </p>
        </Card>
      </div>

      {/* Header Metadata */}
      <Card>
        <CardHeader>
          <CardTitle>Order Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs font-semibold uppercase text-muted-foreground">Supplier</dt>
              <dd className="mt-0.5">
                <Link
                  to={`/portal/suppliers/${po.supplier_id}`}
                  className="font-medium text-ember hover:underline"
                >
                  {po.supplier_name}
                </Link>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-muted-foreground">Order Date</dt>
              <dd className="mt-0.5">{formatDate(po.ordered_at)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-muted-foreground">Units Progress</dt>
              <dd className="mt-0.5 font-medium">
                Received {po.received_units} of {po.total_units}
                {po.registered_units !== undefined ? ` (${po.registered_units} registered)` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-muted-foreground">Created By</dt>
              <dd className="mt-0.5">{po.created_by_name ?? 'Staff'}</dd>
            </div>
          </dl>
          {po.notes && (
            <div className="mt-4 rounded-input border border-border bg-slate-50 p-3 text-sm">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Notes</p>
              <p className="mt-1 text-foreground whitespace-pre-wrap">{po.notes}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* PO Lines */}
      <Card>
        <CardHeader>
          <CardTitle>Order Lines</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
              <tr>
                <th className="py-2 pr-4">Model</th>
                <th className="py-2 pr-4">Quantity</th>
                <th className="py-2 pr-4">Registered</th>
                <th className="py-2 pr-4">Received</th>
                <th className="py-2 pr-4">Unit Cost</th>
                <th className="py-2">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {po.lines.map((line) => (
                <tr key={line.id}>
                  <td className="py-2.5 pr-4 font-medium">
                    {line.brand} {line.model_name}
                  </td>
                  <td className="py-2.5 pr-4">{line.quantity}</td>
                  <td className="py-2.5 pr-4">
                    {line.registered_units !== undefined
                      ? `${line.registered_units} of ${line.quantity}`
                      : '—'}
                  </td>
                  <td className="py-2.5 pr-4">
                    {line.received_units} of {line.quantity}
                  </td>
                  <td className="py-2.5 pr-4">
                    <Money amount={line.unit_cost} />
                  </td>
                  <td className="py-2.5 font-semibold">
                    <Money amount={line.line_total ?? line.unit_cost * line.quantity} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Linked Bikes (no cost column) */}
        <Card>
          <CardHeader>
            <CardTitle>Linked Bikes ({po.linked_bikes.length})</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {po.linked_bikes.length === 0 ? (
              <p className="py-3 text-sm text-muted-foreground">
                No motorcycles registered for this purchase order yet.
              </p>
            ) : (
              po.linked_bikes.map((b) => (
                <div key={b.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <Link
                      to={`/portal/inventory/${b.id}`}
                      className="font-mono font-semibold text-ember hover:underline"
                    >
                      {b.vin}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {b.brand} {b.model_name} · {b.color} · {b.year}
                      {b.location ? ` · ${b.location}` : ''}
                    </p>
                  </div>
                  <StatusBadge status={b.status} />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Supplier Payments & Attachments */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Supplier Payments ({po.payments.length})</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-border">
              {po.payments.length === 0 ? (
                <p className="py-3 text-sm text-muted-foreground">No payments recorded yet.</p>
              ) : (
                po.payments.map((sp) => (
                  <div key={sp.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <p className="font-medium capitalize">
                        {sp.method} {sp.reference_no ? `· ${sp.reference_no}` : ''}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(sp.paid_at)} · By {sp.recorded_by_name}
                      </p>
                    </div>
                    <Money amount={sp.amount} className="font-semibold text-success" />
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <div>
                <CardTitle>Invoices & Customs Papers ({po.attachments.length})</CardTitle>
                {isSupabasePurchasing && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    File uploads are not connected yet
                  </p>
                )}
              </div>
              {canEdit &&
                (isSupabasePurchasing ? (
                  <Button size="sm" variant="outline" disabled>
                    <Paperclip className="h-3.5 w-3.5" />
                    Add File
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => setDocOpen(true)}>
                    <Paperclip className="h-3.5 w-3.5" />
                    Add File
                  </Button>
                ))}
            </CardHeader>
            <CardContent>
              {po.attachments.length === 0 ? (
                <p className="text-sm text-muted-foreground">No documents uploaded.</p>
              ) : (
                <ul className="divide-y divide-border text-sm">
                  {po.attachments.map((att) => (
                    <li key={att.id} className="flex items-center justify-between py-2.5">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-ember" />
                        <span>{att.name}</span>
                      </div>
                      <span className="text-xs capitalize text-muted-foreground">
                        {att.category} · {formatFileSize(att.size_bytes)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {canOpenEdit && (
        <PurchaseOrderFormDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          mode="edit"
          po={po}
        />
      )}

      {canPay && (
        <SupplierPaymentDialog
          open={payOpen}
          onOpenChange={setPayOpen}
          supplierId={po.supplier_id}
          payablePOs={[po]}
          defaultPoId={po.id}
        />
      )}

      <Dialog open={transitOpen} onOpenChange={setTransitOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Mark {po.po_number} In Transit?</DialogTitle>
            <DialogDescription>
              This marks the purchase order as In Transit and moves any Ordered motorcycles linked to it into In Transit.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setTransitOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={markPOInTransit.isPending}
              onClick={async () => {
                await markPOInTransit.mutateAsync(po.id);
                setTransitOpen(false);
              }}
            >
              {markPOInTransit.isPending ? 'Updating...' : 'Confirm In Transit'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!isSupabasePurchasing && (
        <Dialog open={docOpen} onOpenChange={setDocOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Attach PO Document</DialogTitle>
            </DialogHeader>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await addPOAttachment.mutateAsync({
                  poId: po.id,
                  attachment: {
                    name: docName.trim(),
                    category: docCat,
                    mime_type: 'application/pdf',
                    size_bytes: 240000,
                    url: `doc:${docName.trim()}`,
                  },
                });
                setDocOpen(false);
                setDocName('');
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label>Filename</Label>
                <Input
                  value={docName}
                  onChange={(e) => setDocName(e.target.value)}
                  placeholder="Commercial_Invoice.pdf"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={docCat}
                  onValueChange={(v) => setDocCat(v as Attachment['category'])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="invoice">Invoice</SelectItem>
                    <SelectItem value="customs">Customs Papers</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDocOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={addPOAttachment.isPending}>
                  Attach
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      <ReasonDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={`Cancel ${po.po_number}`}
        description="Only purchase orders without payments or linked motorcycles can be cancelled."
        confirmLabel="Cancel PO"
        isLoading={cancelPO.isPending}
        onConfirm={async (reason) => {
          await cancelPO.mutateAsync({ id: po.id, reason });
          setCancelOpen(false);
        }}
      />
    </div>
  );
}

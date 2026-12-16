import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Ban, CreditCard, FileText, Paperclip } from 'lucide-react';
import { toast } from 'sonner';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate, formatFileSize, majorToMinor, minorToMajor } from '@/lib/format';
import { services } from '@/services';
import type { Attachment, PaymentMethod } from '@/types';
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
  const qc = useQueryClient();

  const [payOpen, setPayOpen] = useState(false);
  const [payMajor, setPayMajor] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('bank');
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);

  const [docOpen, setDocOpen] = useState(false);
  const [docName, setDocName] = useState('');
  const [docCat, setDocCat] = useState<Attachment['category']>('invoice');

  const { data: po, isLoading, isError, refetch } = useQuery({
    queryKey: ['purchase-order', id, actor.id],
    queryFn: () => services.purchasing.getPOById(actor, id!),
    enabled: Boolean(id),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['purchase-order', id] });
    qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    qc.invalidateQueries({ queryKey: ['suppliers'] });
    qc.invalidateQueries({ queryKey: ['receiving'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const payMut = useMutation({
    mutationFn: () =>
      services.purchasing.recordSupplierPayment(actor, {
        supplier_id: po!.supplier_id,
        po_id: po!.id,
        amount: majorToMinor(Number(payMajor)),
        method: payMethod,
        reference_no: payRef.trim() || undefined,
        note: payNote.trim() || undefined,
      }),
    onSuccess: () => {
      invalidate();
      setPayOpen(false);
      setPayRef('');
      setPayNote('');
      toast.success('Supplier payment recorded.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Payment failed.'),
  });

  const cancelMut = useMutation({
    mutationFn: (reason: string) => services.purchasing.cancelPO(actor, id!, reason),
    onSuccess: () => {
      invalidate();
      setCancelOpen(false);
      toast.success('Purchase order cancelled.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Cannot cancel PO.'),
  });

  const addDocMut = useMutation({
    mutationFn: () =>
      services.purchasing.addPOAttachment(actor, id!, {
        name: docName.trim(),
        category: docCat,
        mime_type: 'application/pdf',
        size_bytes: 240000,
        url: `doc:${docName.trim()}`,
      }),
    onSuccess: () => {
      invalidate();
      setDocOpen(false);
      setDocName('');
      toast.success('Document attached.');
    },
  });

  if (isLoading) return <PageSkeleton rows={5} />;
  if (isError || !po) return <ErrorState title="Purchase order not found" onRetry={() => refetch()} />;

  const canPay =
    permissions.canRecordSupplierPayment(actor.role) &&
    po.status !== 'Cancelled' &&
    po.balance_owed > 0;
  const canEdit = permissions.canEditPurchaseOrders(actor.role);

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
            {canPay && (
              <Button
                onClick={() => {
                  setPayMajor(String(minorToMajor(po.balance_owed)));
                  setPayOpen(true);
                }}
              >
                <CreditCard className="h-4 w-4" />
                Record Supplier Payment
              </Button>
            )}
            {canEdit && po.status === 'Ordered' && (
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
                    {line.received_units} of {line.quantity}
                  </td>
                  <td className="py-2.5 pr-4">
                    <Money amount={line.unit_cost} />
                  </td>
                  <td className="py-2.5 font-semibold">
                    <Money amount={line.unit_cost * line.quantity} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Linked Bikes */}
        <Card>
          <CardHeader>
            <CardTitle>Linked Bikes ({po.linked_bikes.length})</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {po.linked_bikes.map((b) => (
              <div key={b.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <Link
                    to={`/portal/inventory/${b.id}`}
                    className="font-mono font-semibold text-ember hover:underline"
                  >
                    {b.vin}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {b.brand} {b.model_name} · {b.color}
                  </p>
                </div>
                <StatusBadge status={b.status} />
              </div>
            ))}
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
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Invoices & Customs Papers ({po.attachments.length})</CardTitle>
              {canEdit && (
                <Button size="sm" variant="outline" onClick={() => setDocOpen(true)}>
                  <Paperclip className="h-3.5 w-3.5" />
                  Add File
                </Button>
              )}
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

      {/* Record Supplier Payment Dialog */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Payment for {po.po_number}</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              payMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label>Amount (ETB) *</Label>
              <Input
                type="number"
                min={1}
                max={minorToMajor(po.balance_owed)}
                value={payMajor}
                onChange={(e) => setPayMajor(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Method *</Label>
              <Select value={payMethod} onValueChange={(v) => setPayMethod(v as PaymentMethod)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bank">Bank Transfer</SelectItem>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="mobile">Mobile Money</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {(payMethod === 'bank' || payMethod === 'mobile') && (
              <div className="space-y-1.5">
                <Label>Reference No. *</Label>
                <Input value={payRef} onChange={(e) => setPayRef(e.target.value)} required />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Note</Label>
              <Input value={payNote} onChange={(e) => setPayNote(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPayOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={payMut.isPending}>
                Save Payment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={docOpen} onOpenChange={setDocOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Attach PO Document</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addDocMut.mutate();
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
              <Button type="submit" disabled={addDocMut.isPending}>
                Attach
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={`Cancel ${po.po_number}`}
        description="Cancelling a PO requires a reason for the audit log."
        confirmLabel="Cancel PO"
        isLoading={cancelMut.isPending}
        onConfirm={async (reason) => {
          await cancelMut.mutateAsync(reason);
        }}
      />
    </div>
  );
}

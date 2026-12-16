import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CreditCard, FileText, Paperclip } from 'lucide-react';
import { toast } from 'sonner';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate, formatFileSize, majorToMinor, minorToMajor } from '@/lib/format';
import { services } from '@/services';
import type { PaymentMethod } from '@/types';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export default function SupplierDetailPage() {
  const { id } = useParams();
  const actor = usePortalUser();
  const qc = useQueryClient();

  const [payOpen, setPayOpen] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('bank');
  const [refNo, setRefNo] = useState('');
  const [note, setNote] = useState('');

  const [docOpen, setDocOpen] = useState(false);
  const [docName, setDocName] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['supplier', id, actor.id],
    queryFn: () => services.purchasing.getSupplierById(actor, id!),
    enabled: Boolean(id),
  });

  const payMut = useMutation({
    mutationFn: () =>
      services.purchasing.recordSupplierPayment(actor, {
        supplier_id: id!,
        po_id: selectedPoId,
        amount: majorToMinor(Number(amountMajor)),
        method,
        reference_no: refNo.trim() || undefined,
        note: note.trim() || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['supplier', id] });
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['audit-logs'] });
      setPayOpen(false);
      setRefNo('');
      setNote('');
      toast.success('Supplier payment recorded.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Payment failed.'),
  });

  const addAttMut = useMutation({
    mutationFn: () =>
      services.purchasing.addSupplierAttachment(actor, id!, {
        name: docName.trim(),
        category: 'other',
        mime_type: 'application/pdf',
        size_bytes: 210000,
        url: `doc:${docName.trim()}`,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['supplier', id] });
      setDocOpen(false);
      setDocName('');
      toast.success('Document attached.');
    },
  });

  if (isLoading) return <PageSkeleton rows={4} />;
  if (isError || !data) return <ErrorState title="Supplier not found" onRetry={() => refetch()} />;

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
            <Button
              onClick={() => {
                setSelectedPoId(payablePOs[0].id);
                setAmountMajor(String(minorToMajor(payablePOs[0].balance_owed)));
                setPayOpen(true);
              }}
            >
              <CreditCard className="h-4 w-4" />
              Record Supplier Payment
            </Button>
          ) : undefined
        }
      />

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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Purchase Orders ({purchase_orders.length})</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {purchase_orders.map((po) => (
              <div key={po.id} className="flex items-center justify-between py-3 text-sm">
                <div>
                  <div className="flex items-center gap-2">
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
            ))}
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
                    <p className="font-mono font-semibold">{sp.po_number}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(sp.paid_at)} · {sp.method} {sp.reference_no ? `(${sp.reference_no})` : ''}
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
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Attachments ({supplier.attachments.length})</CardTitle>
          {canManage && (
            <Button size="sm" variant="outline" onClick={() => setDocOpen(true)}>
              <Paperclip className="h-3.5 w-3.5" />
              Add Attachment
            </Button>
          )}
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

      {/* Supplier Payment Dialog */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Supplier Payment</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              payMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label>Purchase Order *</Label>
              <Select
                value={selectedPoId}
                onValueChange={(val) => {
                  setSelectedPoId(val);
                  const po = payablePOs.find((p) => p.id === val);
                  if (po) setAmountMajor(String(minorToMajor(po.balance_owed)));
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {payablePOs.map((po) => (
                    <SelectItem key={po.id} value={po.id}>
                      {po.po_number} (Owes ETB {minorToMajor(po.balance_owed).toLocaleString()})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Amount (ETB) *</Label>
                <Input
                  type="number"
                  min={1}
                  value={amountMajor}
                  onChange={(e) => setAmountMajor(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Method *</Label>
                <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bank">Bank</SelectItem>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="mobile">Mobile</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {(method === 'bank' || method === 'mobile') && (
              <div className="space-y-1.5">
                <Label>Reference No. *</Label>
                <Input value={refNo} onChange={(e) => setRefNo(e.target.value)} required />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Note</Label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} />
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
            <DialogTitle>Attach Document</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addAttMut.mutate();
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
              <Button type="submit" disabled={addAttMut.isPending}>
                Attach
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

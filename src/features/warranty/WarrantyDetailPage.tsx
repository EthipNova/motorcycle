import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, ShieldOff } from 'lucide-react';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate, formatDateTime } from '@/lib/format';
import { services } from '@/services';
import type { WarrantyClaim, WarrantyClaimStatus } from '@/types';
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
import { Textarea } from '@/components/ui/textarea';

const CLAIM_STATUSES: WarrantyClaimStatus[] = ['Open', 'In Review', 'Resolved', 'Rejected'];

export default function WarrantyDetailPage() {
  const { id } = useParams();
  const actor = usePortalUser();
  const qc = useQueryClient();

  const [addOpen, setAddOpen] = useState(false);
  const [claimDate, setClaimDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [claimIssue, setClaimIssue] = useState('');
  const [claimStatus, setClaimStatus] = useState<WarrantyClaimStatus>('Open');
  const [claimNote, setClaimNote] = useState('');

  const [editTarget, setEditTarget] = useState<WarrantyClaim | null>(null);
  const [editStatus, setEditStatus] = useState<WarrantyClaimStatus>('In Review');
  const [editNote, setEditNote] = useState('');

  const { data: w, isLoading, isError, refetch } = useQuery({
    queryKey: ['warranty', id, actor.id],
    queryFn: () => services.warranties.getById(actor, id!),
    enabled: Boolean(id),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['warranty', id] });
    qc.invalidateQueries({ queryKey: ['warranties'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const addMut = useMutation({
    mutationFn: () =>
      services.warranties.addClaim(actor, id!, {
        date: claimDate,
        issue: claimIssue,
        status: claimStatus,
        resolution_note: claimNote || undefined,
      }),
    onSuccess: () => {
      invalidate();
      setAddOpen(false);
      setClaimIssue('');
      setClaimNote('');
      toast.success('Warranty claim logged.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Unable to log claim.'),
  });

  const updateMut = useMutation({
    mutationFn: () =>
      services.warranties.updateClaim(actor, id!, editTarget!.id, {
        status: editStatus,
        resolution_note: editNote,
      }),
    onSuccess: () => {
      invalidate();
      setEditTarget(null);
      toast.success('Claim updated.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Update failed.'),
  });

  if (isLoading) return <PageSkeleton rows={4} />;
  if (isError || !w) return <ErrorState title="Warranty not found" onRetry={() => refetch()} />;

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link to="/portal/warranty">
          <ArrowLeft className="h-4 w-4" />
          Warranty Registry
        </Link>
      </Button>

      <PageHeader
        title={`${w.bike_label} Warranty`}
        description={`VIN: ${w.bike_vin} · Customer: ${w.customer_name} (${w.customer_phone})`}
        badge={<StatusBadge status={w.status} />}
        actions={
          w.status !== 'Voided' ? (
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Claim
            </Button>
          ) : undefined
        }
      />

      {w.status === 'Voided' && (
        <Card className="border-danger/30 bg-danger-tint/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <ShieldOff className="mt-0.5 h-5 w-5 text-danger" />
              <div className="text-sm">
                <p className="font-semibold text-danger">Warranty Voided</p>
                <p className="text-muted-foreground">{w.void_reason}</p>
              </div>
            </div>
            {w.return_id && (
              <Button asChild size="sm" variant="outline">
                <Link to={`/portal/returns/${w.return_id}`}>
                  View Return {w.return_no ?? ''}
                </Link>
              </Button>
            )}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Coverage Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-xs font-semibold uppercase text-muted-foreground">Start Date</dt>
                <dd className="mt-0.5 font-medium">{formatDate(w.start_date)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase text-muted-foreground">End Date</dt>
                <dd className="mt-0.5 font-medium">{formatDate(w.end_date)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase text-muted-foreground">Days Remaining</dt>
                <dd className="mt-0.5 font-bold tabular-nums">{w.days_remaining} days</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase text-muted-foreground">Sale</dt>
                <dd className="mt-0.5">
                  <Link
                    to={`/portal/sales/${w.sale_id}`}
                    className="font-mono text-ember hover:underline"
                  >
                    {w.sale_no}
                  </Link>
                </dd>
              </div>
            </dl>
            <div className="rounded-input bg-slate-50 p-3 text-xs leading-relaxed">
              <p className="font-semibold uppercase text-muted-foreground">Terms</p>
              <p className="mt-1 text-foreground">{w.terms}</p>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Warranty Claims Log ({w.claims.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {w.claims.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No warranty claims filed.
              </p>
            ) : (
              w.claims.map((c) => (
                <div
                  key={c.id}
                  className="rounded-input border border-border p-4 space-y-2 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={c.status} />
                      <span className="text-xs text-muted-foreground">{formatDate(c.date)}</span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditTarget(c);
                        setEditStatus(c.status);
                        setEditNote(c.resolution_note ?? '');
                      }}
                    >
                      Update Claim
                    </Button>
                  </div>
                  <p className="font-medium">{c.issue}</p>
                  {c.resolution_note && (
                    <p className="text-xs text-muted-foreground">
                      <strong>Resolution:</strong> {c.resolution_note}
                    </p>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    Updated {formatDateTime(c.updated_at)}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Add Claim Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Log Warranty Claim</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Claim Date *</Label>
                <Input
                  type="date"
                  value={claimDate}
                  onChange={(e) => setClaimDate(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Status *</Label>
                <Select
                  value={claimStatus}
                  onValueChange={(v) => setClaimStatus(v as WarrantyClaimStatus)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CLAIM_STATUSES.map((st) => (
                      <SelectItem key={st} value={st}>
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Reported Issue *</Label>
              <Textarea
                rows={3}
                value={claimIssue}
                onChange={(e) => setClaimIssue(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Resolution Note</Label>
              <Textarea
                rows={2}
                value={claimNote}
                onChange={(e) => setClaimNote(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={addMut.isPending}>
                Save Claim
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Update Claim Dialog */}
      <Dialog open={Boolean(editTarget)} onOpenChange={(o) => !o && setEditTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Update Claim Status</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select
                value={editStatus}
                onValueChange={(v) => setEditStatus(v as WarrantyClaimStatus)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CLAIM_STATUSES.map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Resolution Note</Label>
              <Textarea
                rows={3}
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateMut.isPending}>
                Update
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

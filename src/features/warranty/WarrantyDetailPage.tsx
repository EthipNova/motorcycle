import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Plus, ShieldAlert, ShieldOff } from 'lucide-react';
import { isReturnsSupabaseEnabled } from '@/config/app';
import ForbiddenPage from '@/features/auth/ForbiddenPage';
import {
  formatAddisAbabaDateISO,
  formatDate,
  formatDateTime,
} from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import type { WarrantyClaim, WarrantyClaimStatus } from '@/types';
import { useWarrantyDetail, useWarrantyMutations } from './hooks';
import { PageHeader } from '@/components/common/PageHeader';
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
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

const ALL_CLAIM_STATUSES: WarrantyClaimStatus[] = ['Open', 'In Review', 'Resolved', 'Rejected'];

function getAllowedNextClaimStatuses(current: WarrantyClaimStatus): WarrantyClaimStatus[] {
  if (current === 'Open') return ['In Review', 'Resolved', 'Rejected'];
  if (current === 'In Review') return ['Resolved', 'Rejected'];
  return [];
}

export default function WarrantyDetailPage() {
  const { id } = useParams();
  const isSupabaseWarranty = isReturnsSupabaseEnabled();

  const [addOpen, setAddOpen] = useState(false);
  const [claimDate, setClaimDate] = useState(() => formatAddisAbabaDateISO());
  const [claimIssue, setClaimIssue] = useState('');
  const [claimStatus, setClaimStatus] = useState<WarrantyClaimStatus>('Open');
  const [claimNote, setClaimNote] = useState('');
  const [addFieldErrors, setAddFieldErrors] = useState<Record<string, string>>({});
  const [addFormError, setAddFormError] = useState<string | null>(null);

  const [editTarget, setEditTarget] = useState<WarrantyClaim | null>(null);
  const [editStatus, setEditStatus] = useState<WarrantyClaimStatus>('In Review');
  const [editNote, setEditNote] = useState('');
  const [editFieldErrors, setEditFieldErrors] = useState<Record<string, string>>({});
  const [editFormError, setEditFormError] = useState<string | null>(null);

  const { data: w, isLoading, isError, error, refetch } = useWarrantyDetail(id);
  const { addClaim, updateClaim } = useWarrantyMutations(id);

  if (isLoading) return <PageSkeleton rows={4} />;
  if (error instanceof ServiceError && error.status === 403) {
    return <ForbiddenPage />;
  }
  if (isError || !w) {
    return (
      <ErrorState
        title="Warranty not found"
        message={error instanceof Error ? error.message : 'Unable to load warranty record.'}
        onRetry={() => refetch()}
      />
    );
  }

  const canAddClaim = w.status === 'Active';
  const todayISO = formatAddisAbabaDateISO();
  const allowedNextStatuses = editTarget
    ? getAllowedNextClaimStatuses(editTarget.status)
    : [];
  const requiresResolutionNote =
    editStatus === 'Resolved' || editStatus === 'Rejected';

  const openAddModal = () => {
    setClaimDate(todayISO <= w.end_date ? todayISO : w.end_date);
    setClaimIssue('');
    setClaimStatus('Open');
    setClaimNote('');
    setAddFieldErrors({});
    setAddFormError(null);
    setAddOpen(true);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addClaim.isPending) return;
    setAddFieldErrors({});
    setAddFormError(null);

    if (!claimIssue.trim()) {
      setAddFieldErrors({ issue: 'Issue description is required.' });
      return;
    }

    try {
      await addClaim.mutateAsync({
        warrantyId: w.id,
        date: claimDate || undefined,
        issue: claimIssue.trim(),
        ...(!isSupabaseWarranty
          ? { status: claimStatus, resolution_note: claimNote.trim() || undefined }
          : {}),
      });
      setAddOpen(false);
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        setAddFieldErrors({ [err.field]: err.message });
      } else {
        setAddFormError(err instanceof Error ? err.message : 'Unable to log warranty claim.');
      }
    }
  };

  const openEditModal = (c: WarrantyClaim) => {
    const allowed = getAllowedNextClaimStatuses(c.status);
    setEditTarget(c);
    setEditStatus(allowed[0] ?? c.status);
    setEditNote(c.resolution_note ?? '');
    setEditFieldErrors({});
    setEditFormError(null);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || updateClaim.isPending) return;
    setEditFieldErrors({});
    setEditFormError(null);

    if (requiresResolutionNote && !editNote.trim()) {
      setEditFieldErrors({
        resolution_note: 'A resolution note is required when closing a claim.',
      });
      return;
    }

    try {
      await updateClaim.mutateAsync({
        warrantyId: w.id,
        claimId: editTarget.id,
        status: editStatus,
        resolution_note: editNote.trim() || undefined,
      });
      setEditTarget(null);
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        setEditFieldErrors({ [err.field]: err.message });
      } else {
        setEditFormError(err instanceof Error ? err.message : 'Unable to update claim.');
      }
    }
  };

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
          canAddClaim ? (
            <Button onClick={openAddModal}>
              <Plus className="h-4 w-4" />
              Add Claim
            </Button>
          ) : (
            <TooltipProvider>
              <Tooltip delayDuration={120}>
                <TooltipTrigger asChild>
                  <span tabIndex={0} className="inline-flex cursor-not-allowed">
                    <Button disabled>
                      <Plus className="h-4 w-4" />
                      Add Claim
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  {w.status === 'Voided'
                    ? 'Voided warranties cannot accept new claims'
                    : 'Expired warranties cannot accept new claims'}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )
        }
      />

      {w.status === 'Voided' && (
        <Card className="border-danger/30 bg-danger-tint/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <ShieldOff className="mt-0.5 h-5 w-5 text-danger" />
              <div className="text-sm">
                <p className="font-semibold text-danger">Warranty Voided — Claims Disabled</p>
                <p className="text-muted-foreground">
                  {w.void_reason ?? 'Voided automatically on return.'}
                </p>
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

      {w.status === 'Expired' && (
        <Card className="border-warning/30 bg-warning-tint/40 p-4">
          <div className="flex items-start gap-3 text-sm">
            <ShieldAlert className="mt-0.5 h-5 w-5 text-warning" />
            <div>
              <p className="font-semibold text-foreground">Warranty Coverage Expired</p>
              <p className="text-xs text-muted-foreground">
                Coverage ended on {formatDate(w.end_date)}. New warranty claims cannot be added.
              </p>
            </div>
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
                <dt className="text-xs font-semibold uppercase text-muted-foreground">
                  Days Remaining
                </dt>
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
              <div>
                <dt className="text-xs font-semibold uppercase text-muted-foreground">Customer</dt>
                <dd className="mt-0.5">
                  <Link to={`/portal/customers/${w.customer_id}`} className="hover:underline">
                    {w.customer_name}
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
              w.claims.map((c) => {
                const isClosedClaim = c.status === 'Resolved' || c.status === 'Rejected';
                return (
                  <div
                    key={c.id}
                    className="rounded-input border border-border p-4 space-y-2 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={c.status} />
                        <span className="text-xs text-muted-foreground">{formatDate(c.date)}</span>
                      </div>
                      {!isClosedClaim && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEditModal(c)}
                        >
                          Update Claim
                        </Button>
                      )}
                    </div>
                    <p className="font-medium">{c.issue}</p>
                    {c.resolution_note && (
                      <p className="text-xs text-muted-foreground">
                        <strong>Resolution:</strong> {c.resolution_note}
                      </p>
                    )}
                    <p className="text-[11px] text-muted-foreground">
                      {c.logged_by_name ? `Recorded by ${c.logged_by_name} · ` : ''}
                      Updated {formatDateTime(c.updated_at)}
                    </p>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Add Claim Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Log Warranty Claim</DialogTitle>
            <DialogDescription>
              Claim date must be within coverage ({formatDate(w.start_date)} –{' '}
              {formatDate(w.end_date)}) and not in the future.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddSubmit} noValidate className="space-y-4">
            {addFormError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs text-danger"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{addFormError}</span>
              </div>
            )}

            <div className={isSupabaseWarranty ? 'space-y-1.5' : 'grid grid-cols-2 gap-3'}>
              <div className="space-y-1.5">
                <Label htmlFor="claim-date">Claim Date *</Label>
                <Input
                  id="claim-date"
                  type="date"
                  min={w.start_date}
                  max={todayISO < w.end_date ? todayISO : w.end_date}
                  value={claimDate}
                  aria-invalid={Boolean(addFieldErrors.claim_date)}
                  onChange={(e) => {
                    setClaimDate(e.target.value);
                    setAddFieldErrors((p) => ({ ...p, claim_date: '' }));
                  }}
                  required
                />
                {addFieldErrors.claim_date && (
                  <p role="alert" className="text-xs text-danger">
                    {addFieldErrors.claim_date}
                  </p>
                )}
              </div>
              {!isSupabaseWarranty && (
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
                      {ALL_CLAIM_STATUSES.map((st) => (
                        <SelectItem key={st} value={st}>
                          {st}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="claim-issue">Reported Issue *</Label>
              <Textarea
                id="claim-issue"
                rows={3}
                value={claimIssue}
                aria-invalid={Boolean(addFieldErrors.issue)}
                onChange={(e) => {
                  setClaimIssue(e.target.value);
                  setAddFieldErrors((p) => ({ ...p, issue: '' }));
                }}
                required
              />
              {addFieldErrors.issue && (
                <p role="alert" className="text-xs text-danger">
                  {addFieldErrors.issue}
                </p>
              )}
            </div>
            {!isSupabaseWarranty && (
              <div className="space-y-1.5">
                <Label>Resolution Note</Label>
                <Textarea
                  rows={2}
                  value={claimNote}
                  onChange={(e) => setClaimNote(e.target.value)}
                />
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={addClaim.isPending}>
                {addClaim.isPending ? 'Saving...' : 'Save Claim'}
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
            <DialogDescription>
              {editTarget?.issue}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} noValidate className="space-y-4">
            {editFormError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs text-danger"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{editFormError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="edit-claim-status">Next Status *</Label>
              <Select
                value={editStatus}
                onValueChange={(v) => {
                  setEditStatus(v as WarrantyClaimStatus);
                  setEditFieldErrors((p) => ({ ...p, status: '', resolution_note: '' }));
                }}
              >
                <SelectTrigger id="edit-claim-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {allowedNextStatuses.map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {editFieldErrors.status && (
                <p role="alert" className="text-xs text-danger">
                  {editFieldErrors.status}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-claim-note">
                Resolution Note {requiresResolutionNote ? '*' : '(Optional)'}
              </Label>
              <Textarea
                id="edit-claim-note"
                rows={3}
                value={editNote}
                aria-invalid={Boolean(editFieldErrors.resolution_note)}
                onChange={(e) => {
                  setEditNote(e.target.value);
                  setEditFieldErrors((p) => ({ ...p, resolution_note: '' }));
                }}
                required={requiresResolutionNote}
              />
              {editFieldErrors.resolution_note && (
                <p role="alert" className="text-xs text-danger">
                  {editFieldErrors.resolution_note}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateClaim.isPending}>
                {updateClaim.isPending ? 'Updating...' : 'Update'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

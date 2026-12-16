import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  AlertCircle,
  Ban,
  CalendarClock,
  MessageSquarePlus,
  Search,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate, formatDateTime, isValidEthiopianPhone } from '@/lib/format';
import { services } from '@/services';
import type { LeadEnrichedDTO, LeadStatus } from '@/types';
import { PageHeader } from '@/components/common/PageHeader';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { Badge } from '@/components/ui/badge';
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
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';

const LEAD_STATUSES: LeadStatus[] = ['New', 'Contacted', 'Converted', 'Closed'];

export default function LeadsPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<'all' | LeadStatus>('all');
  const [search, setSearch] = useState('');
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [closeTarget, setCloseTarget] = useState<LeadEnrichedDTO | null>(null);
  const [convertTarget, setConvertTarget] = useState<LeadEnrichedDTO | null>(null);
  const [convertForm, setConvertForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    address: 'Addis Ababa',
    national_id_number: '',
  });
  const [convertStartSale, setConvertStartSale] = useState(false);

  const { data: leads = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['leads', actor.id],
    queryFn: () => services.leads.list(actor),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['leads'] });
    qc.invalidateQueries({ queryKey: ['customers'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const updateStatusMut = useMutation({
    mutationFn: (vars: { id: string; status: LeadStatus; followUpDate?: string }) =>
      services.leads.updateStatus(actor, vars.id, vars.status, vars.followUpDate),
    onSuccess: () => {
      invalidate();
      toast.success('Lead updated.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Update failed.'),
  });

  const addNoteMut = useMutation({
    mutationFn: (vars: { id: string; text: string }) =>
      services.leads.addNote(actor, vars.id, vars.text),
    onSuccess: () => {
      invalidate();
      setNoteInput('');
      toast.success('Note added.');
    },
  });

  const closeLeadMut = useMutation({
    mutationFn: (vars: { id: string; reason: string }) =>
      services.leads.close(actor, vars.id, vars.reason),
    onSuccess: () => {
      invalidate();
      setCloseTarget(null);
      toast.success('Lead closed.');
    },
  });

  const convertMut = useMutation({
    mutationFn: (vars: {
      leadId: string;
      customerInput: {
        full_name: string;
        phone: string;
        email?: string;
        address: string;
        national_id_number: string;
      };
    }) => services.leads.convertToCustomer(actor, vars.leadId, vars.customerInput),
    onSuccess: (res) => {
      invalidate();
      const bikeId = convertTarget?.motorcycle_id;
      setConvertTarget(null);
      setSelectedLeadId(null);
      if (convertStartSale) {
        const params = new URLSearchParams({ customerId: res.customer.id });
        if (bikeId && convertTarget?.bike_status === 'In Stock') {
          params.set('bikeId', bikeId);
        }
        toast.success('Customer created — opening New Sale.');
        navigate(`/portal/sales/new?${params.toString()}`);
      } else {
        toast.success(`Lead converted to customer ${res.customer.full_name}.`);
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Conversion failed.'),
  });

  const todayStr = new Date().toISOString().slice(0, 10);
  const followUpDue = useMemo(
    () =>
      leads.filter(
        (l) =>
          (l.status === 'New' || l.status === 'Contacted') &&
          l.follow_up_date &&
          l.follow_up_date <= todayStr,
      ),
    [leads, todayStr],
  );

  const filtered = useMemo(() => {
    return leads.filter((l) => {
      if (statusFilter !== 'all' && l.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          l.name.toLowerCase().includes(q) ||
          l.phone.toLowerCase().includes(q) ||
          (l.bike_label?.toLowerCase().includes(q) ?? false) ||
          l.message.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [leads, statusFilter, search]);

  const activeLead = leads.find((l) => l.id === selectedLeadId) ?? null;

  const openConvert = (lead: LeadEnrichedDTO) => {
    setConvertTarget(lead);
    setConvertForm({
      full_name: lead.name,
      phone: lead.phone,
      email: lead.email ?? '',
      address: 'Addis Ababa',
      national_id_number: '',
    });
  };

  const columns: ColumnDef<LeadEnrichedDTO, unknown>[] = [
    {
      id: 'lead',
      header: 'Prospect',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-foreground">{row.original.name}</p>
          <p className="text-xs text-muted-foreground">{row.original.phone}</p>
        </div>
      ),
    },
    {
      accessorKey: 'source',
      header: 'Source',
      cell: ({ row }) => <Badge variant="outline">{row.original.source}</Badge>,
    },
    {
      id: 'interest',
      header: 'Bike of Interest',
      cell: ({ row }) => (
        <span className="text-sm">
          {row.original.bike_label ?? <span className="text-muted-foreground">General</span>}
        </span>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      accessorKey: 'follow_up_date',
      header: 'Follow-up',
      cell: ({ row }) => {
        const d = row.original.follow_up_date;
        const isDue = d && d <= todayStr && (row.original.status === 'New' || row.original.status === 'Contacted');
        return (
          <span className={`text-xs ${isDue ? 'font-semibold text-danger' : 'text-muted-foreground'}`}>
            {d ? formatDate(d) : '—'}
          </span>
        );
      },
    },
    {
      accessorKey: 'created_at',
      header: 'Received',
      cell: ({ row }) => <span className="text-xs text-muted-foreground">{formatDate(row.original.created_at)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Website Leads"
        description="Track website inquiries, showroom visit bookings, follow-ups, and customer conversions."
      />

      {/* Follow-up Due Panel */}
      {followUpDue.length > 0 && (
        <Card className="border-warning/40 bg-warning-tint/40">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-warning">
              <CalendarClock className="h-4 w-4" />
              Follow-ups Due Today or Overdue ({followUpDue.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {followUpDue.map((l) => (
              <Button
                key={l.id}
                size="sm"
                variant="outline"
                onClick={() => setSelectedLeadId(l.id)}
                className="bg-white"
              >
                <AlertCircle className="h-3.5 w-3.5 text-warning" />
                {l.name} ({formatDate(l.follow_up_date)})
              </Button>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Status Chips & Search */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant={statusFilter === 'all' ? 'secondary' : 'outline'}
              onClick={() => setStatusFilter('all')}
            >
              All ({leads.length})
            </Button>
            {LEAD_STATUSES.map((st) => (
              <Button
                key={st}
                size="sm"
                variant={statusFilter === st ? 'secondary' : 'outline'}
                onClick={() => setStatusFilter(st)}
              >
                {st} ({leads.filter((l) => l.status === st).length})
              </Button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search name, phone, bike..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={filtered}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        onRowClick={(lead) => setSelectedLeadId(lead.id)}
        emptyTitle="No leads matching filters"
      />

      {/* Detail Drawer */}
      <Sheet open={Boolean(activeLead)} onOpenChange={(open) => !open && setSelectedLeadId(null)}>
        <SheetContent className="overflow-y-auto">
          {activeLead && (
            <>
              <SheetHeader>
                <div className="flex items-center gap-2">
                  <StatusBadge status={activeLead.status} />
                  <Badge variant="outline">{activeLead.source}</Badge>
                </div>
                <SheetTitle className="pt-1">{activeLead.name}</SheetTitle>
                <p className="text-xs text-muted-foreground">
                  {activeLead.phone} {activeLead.email ? `· ${activeLead.email}` : ''}
                </p>
              </SheetHeader>

              <div className="space-y-6 p-6">
                {activeLead.bike_label && (
                  <div className="rounded-input border border-border bg-slate-50 p-3 text-sm">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Bike of Interest
                    </p>
                    <p className="font-medium mt-0.5">{activeLead.bike_label}</p>
                    {activeLead.preferred_date && (
                      <p className="mt-1 text-xs text-ember font-medium">
                        Preferred Visit Date: {formatDate(activeLead.preferred_date)}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    Customer Message
                  </p>
                  <p className="mt-1.5 rounded-input border border-border p-3 text-sm leading-relaxed">
                    {activeLead.message}
                  </p>
                </div>

                {activeLead.status !== 'Converted' && activeLead.status !== 'Closed' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Status</Label>
                      <Select
                        value={activeLead.status}
                        onValueChange={(v) =>
                          updateStatusMut.mutate({
                            id: activeLead.id,
                            status: v as LeadStatus,
                            followUpDate: activeLead.follow_up_date,
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="New">New</SelectItem>
                          <SelectItem value="Contacted">Contacted</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="lead-followup">Follow-up Reminder</Label>
                      <Input
                        id="lead-followup"
                        type="date"
                        value={activeLead.follow_up_date ?? ''}
                        onChange={(e) =>
                          updateStatusMut.mutate({
                            id: activeLead.id,
                            status: activeLead.status,
                            followUpDate: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>
                )}

                {/* Actions */}
                {activeLead.status !== 'Converted' && activeLead.status !== 'Closed' && (
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => openConvert(activeLead)} className="flex-1">
                      <UserCheck className="h-4 w-4" />
                      Convert to Customer
                    </Button>
                    <Button
                      variant="outline"
                      className="text-danger hover:text-danger"
                      onClick={() => setCloseTarget(activeLead)}
                    >
                      <Ban className="h-4 w-4" />
                      Close
                    </Button>
                  </div>
                )}

                {activeLead.status === 'Closed' && activeLead.close_reason && (
                  <p className="rounded-input bg-slate-100 p-3 text-xs text-muted-foreground">
                    <strong>Closed reason:</strong> {activeLead.close_reason}
                  </p>
                )}

                {/* Notes */}
                <div className="space-y-3 border-t border-border pt-4">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    Follow-up Notes ({activeLead.notes.length})
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!noteInput.trim()) return;
                      addNoteMut.mutate({ id: activeLead.id, text: noteInput });
                    }}
                    className="flex gap-2"
                  >
                    <Input
                      placeholder="Log call or visit note..."
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                    />
                    <Button type="submit" size="sm" disabled={addNoteMut.isPending}>
                      <MessageSquarePlus className="h-4 w-4" />
                      Add
                    </Button>
                  </form>
                  <ul className="space-y-2">
                    {activeLead.notes.map((n) => (
                      <li key={n.id} className="rounded-input border border-border p-3 text-sm">
                        <p>{n.text}</p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {n.author_name} · {formatDateTime(n.created_at)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Convert to Customer Modal */}
      <Dialog open={Boolean(convertTarget)} onOpenChange={(o) => !o && setConvertTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Convert Lead to Customer</DialogTitle>
            <DialogDescription>
              Prefilled from lead details. Complete required ID and address fields.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!convertTarget) return;
              if (!isValidEthiopianPhone(convertForm.phone)) {
                toast.error('Please enter a valid +251 phone number.');
                return;
              }
              convertMut.mutate({
                leadId: convertTarget.id,
                customerInput: {
                  full_name: convertForm.full_name,
                  phone: convertForm.phone,
                  email: convertForm.email || undefined,
                  address: convertForm.address,
                  national_id_number: convertForm.national_id_number,
                },
              });
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label htmlFor="conv-name">Full Name *</Label>
              <Input
                id="conv-name"
                value={convertForm.full_name}
                onChange={(e) => setConvertForm((p) => ({ ...p, full_name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="conv-phone">Phone *</Label>
              <Input
                id="conv-phone"
                value={convertForm.phone}
                onChange={(e) => setConvertForm((p) => ({ ...p, phone: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="conv-email">Email (Optional)</Label>
              <Input
                id="conv-email"
                type="email"
                value={convertForm.email}
                onChange={(e) => setConvertForm((p) => ({ ...p, email: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="conv-addr">Address *</Label>
              <Input
                id="conv-addr"
                value={convertForm.address}
                onChange={(e) => setConvertForm((p) => ({ ...p, address: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="conv-nid">National ID Number *</Label>
              <Input
                id="conv-nid"
                value={convertForm.national_id_number}
                onChange={(e) =>
                  setConvertForm((p) => ({ ...p, national_id_number: e.target.value }))
                }
                placeholder="ETH-AA-123456"
                required
              />
            </div>
            <DialogFooter className="pt-2 flex-col sm:flex-row gap-2">
              <Button type="button" variant="outline" onClick={() => setConvertTarget(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="secondary"
                onClick={() => setConvertStartSale(false)}
                disabled={convertMut.isPending}
              >
                Convert Only
              </Button>
              <Button
                type="submit"
                onClick={() => setConvertStartSale(true)}
                disabled={convertMut.isPending}
              >
                Convert & Start Sale
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={Boolean(closeTarget)}
        onOpenChange={(o) => !o && setCloseTarget(null)}
        title={`Close Lead: ${closeTarget?.name ?? ''}`}
        description="Leads are closed with an audit reason rather than deleted."
        confirmLabel="Close Lead"
        isLoading={closeLeadMut.isPending}
        onConfirm={async (reason) => {
          if (!closeTarget) return;
          await closeLeadMut.mutateAsync({ id: closeTarget.id, reason });
        }}
      />
    </div>
  );
}

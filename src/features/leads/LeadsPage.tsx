import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import {
  AlertCircle,
  Ban,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ExternalLink,
  Lock,
  Save,
  Search,
  ShoppingBag,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { appConfig } from '@/config/app';
import { formatDate, formatDateTime, isValidEthiopianPhone } from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import { formatLocalDateISO } from '@/services/supabase/leadsMapper';
import type { LeadEnrichedDTO, LeadSortField, LeadStatus } from '@/types';
import {
  useFollowUpsDue,
  useLeadDetail,
  useLeadMutations,
  useLeadsList,
  useLeadStatusCounts,
} from './hooks';
import { PageHeader } from '@/components/common/PageHeader';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { ErrorState } from '@/components/common/StateViews';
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
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const LEAD_STATUSES: LeadStatus[] = ['New', 'Contacted', 'Converted', 'Closed'];
const PAGE_SIZE = 15;

const SORT_COLUMN_MAP: Record<string, LeadSortField> = {
  name: 'name',
  source: 'source',
  status: 'status',
  follow_up_date: 'follow_up_date',
  created_at: 'created_at',
};

export default function LeadsPage() {
  const navigate = useNavigate();
  const isSupabaseLeads = appConfig.dataSources.leads === 'supabase';
  const canConvertLead = !isSupabaseLeads || appConfig.dataSources.customers === 'supabase';
  const canStartSaleFromLead = appConfig.dataSources.leads === appConfig.dataSources.sales;
  const localToday = formatLocalDateISO();

  const [statusFilter, setStatusFilter] = useState<'all' | LeadStatus>('all');
  const [search, setSearch] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);

  const [notesDraft, setNotesDraft] = useState('');
  const [followUpNote, setFollowUpNote] = useState('');
  const [followUpDueDate, setFollowUpDueDate] = useState(localToday);
  const [closeTarget, setCloseTarget] = useState<LeadEnrichedDTO | null>(null);

  const [convertTarget, setConvertTarget] = useState<LeadEnrichedDTO | null>(null);
  const [convertForm, setConvertForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    address: 'Addis Ababa',
    national_id_number: '',
  });
  const [convertFieldErrors, setConvertFieldErrors] = useState<
    Partial<Record<'full_name' | 'phone' | 'email' | 'address' | 'national_id_number', string>>
  >({});
  const [convertServerError, setConvertServerError] = useState<string | null>(null);
  const [convertStartSale, setConvertStartSale] = useState(false);

  const activeSort = sorting[0];
  const sortBy: LeadSortField = activeSort
    ? SORT_COLUMN_MAP[activeSort.id] ?? 'created_at'
    : 'created_at';
  const sortDir: 'asc' | 'desc' = activeSort ? (activeSort.desc ? 'desc' : 'asc') : 'desc';

  const {
    data: pagedResult,
    isLoading,
    isError,
    error,
    refetch,
  } = useLeadsList({
    status: statusFilter === 'all' ? undefined : statusFilter,
    search: search.trim() || undefined,
    sortBy,
    sortDir,
    page: pageIndex,
    pageSize: PAGE_SIZE,
  });

  const {
    data: statusCounts,
    isLoading: countsLoading,
    isError: countsError,
  } = useLeadStatusCounts();

  const {
    data: followUpDue = [],
    isError: dueError,
    error: dueErrorObj,
    refetch: refetchDue,
  } = useFollowUpsDue(localToday);

  const {
    data: activeLead,
    isLoading: detailLoading,
    isError: detailError,
    error: detailErrorObj,
    refetch: refetchDetail,
  } = useLeadDetail(selectedLeadId);

  const {
    updateLead,
    closeLead,
    addFollowUp,
    completeFollowUp,
    convertLead,
  } = useLeadMutations();

  const leads = pagedResult?.items ?? [];
  const totalCount = pagedResult?.totalCount ?? 0;

  useEffect(() => {
    setNotesDraft(activeLead?.notes_text ?? '');
    setFollowUpNote('');
    setFollowUpDueDate(formatLocalDateISO());
  }, [activeLead?.id, activeLead?.notes_text]);

  const sortedFollowUps = useMemo(() => {
    if (!activeLead?.follow_ups) return [];
    const open = activeLead.follow_ups.filter((f) => !f.done_at);
    const done = activeLead.follow_ups.filter((f) => Boolean(f.done_at));
    return [...open, ...done];
  }, [activeLead?.follow_ups]);

  const isReadOnly =
    activeLead?.status === 'Converted' || activeLead?.status === 'Closed';
  const savedNotesText = (activeLead?.notes_text ?? '').trim();
  const isNotesDirty = notesDraft.trim() !== savedNotesText;

  const openConvert = (lead: LeadEnrichedDTO) => {
    setConvertTarget(lead);
    setConvertFieldErrors({});
    setConvertServerError(null);
    setConvertForm({
      full_name: lead.name,
      phone: lead.phone,
      email: lead.email ?? '',
      address: isSupabaseLeads ? '' : 'Addis Ababa',
      national_id_number: '',
    });
  };

  const columns: ColumnDef<LeadEnrichedDTO, unknown>[] = [
    {
      id: 'name',
      accessorKey: 'name',
      header: 'Prospect',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-foreground">{row.original.name}</p>
          <p className="text-xs text-muted-foreground">
            {row.original.phone}
            {row.original.email ? ` · ${row.original.email}` : ''}
          </p>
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
      enableSorting: false,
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
      id: 'follow_up_date',
      accessorKey: 'follow_up_date',
      header: 'Follow-up',
      cell: ({ row }) => {
        const d = row.original.follow_up_date;
        const isActiveStatus =
          row.original.status === 'New' || row.original.status === 'Contacted';
        const isOverdue = Boolean(d && d < localToday && isActiveStatus);
        const isDueToday = Boolean(d && d === localToday && isActiveStatus);
        return (
          <div className="flex items-center gap-1.5">
            <span
              className={`text-xs ${
                isOverdue
                  ? 'font-semibold text-danger'
                  : isDueToday
                    ? 'font-semibold text-warning'
                    : 'text-muted-foreground'
              }`}
            >
              {d ? formatDate(d) : '—'}
            </span>
            {isOverdue && (
              <Badge variant="outline" className="border-danger/30 bg-danger-tint text-[10px] text-danger">
                Overdue
              </Badge>
            )}
          </div>
        );
      },
    },
    {
      accessorKey: 'created_at',
      header: 'Received',
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {formatDate(row.original.created_at)}
        </span>
      ),
    },
  ];

  const getCountLabel = (key: 'all' | LeadStatus): string => {
    if (countsLoading) return '…';
    if (countsError || !statusCounts) return '—';
    return String(statusCounts[key]);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Website Leads"
        description="Track website inquiries, showroom visit bookings, follow-ups, and customer conversions."
      />

      {/* Follow-up Due Panel */}
      {dueError && (
        <Card className="border-danger/30 bg-danger-tint/40">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <span className="text-danger font-medium">
              {dueErrorObj instanceof Error
                ? dueErrorObj.message
                : 'Unable to load due follow-ups.'}
            </span>
            <Button size="sm" variant="outline" onClick={() => refetchDue()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {!dueError && followUpDue.length > 0 && (
        <Card className="border-warning/40 bg-warning-tint/40">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-warning">
              <CalendarClock className="h-4 w-4" />
              Follow-ups Due Today or Overdue ({followUpDue.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {followUpDue.map((l) => {
              const isOverdue = Boolean(l.follow_up_date && l.follow_up_date < localToday);
              return (
                <Button
                  key={l.id}
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedLeadId(l.id)}
                  className={isOverdue ? 'border-danger/40 bg-white text-danger' : 'bg-white'}
                >
                  <AlertCircle
                    className={`h-3.5 w-3.5 ${isOverdue ? 'text-danger' : 'text-warning'}`}
                  />
                  <span>
                    {l.name} ({formatDate(l.follow_up_date)})
                  </span>
                  {isOverdue && (
                    <Badge
                      variant="outline"
                      className="ml-1 border-danger/30 bg-danger-tint text-[10px] text-danger"
                    >
                      Overdue
                    </Badge>
                  )}
                </Button>
              );
            })}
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
              onClick={() => {
                setStatusFilter('all');
                setPageIndex(0);
              }}
            >
              All ({getCountLabel('all')})
            </Button>
            {LEAD_STATUSES.map((st) => (
              <Button
                key={st}
                size="sm"
                variant={statusFilter === st ? 'secondary' : 'outline'}
                onClick={() => {
                  setStatusFilter(st);
                  setPageIndex(0);
                }}
              >
                {st} ({getCountLabel(st)})
              </Button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search name, phone, email..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPageIndex(0);
              }}
              className="pl-9"
            />
          </div>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={leads}
        pageSize={PAGE_SIZE}
        isLoading={isLoading}
        isError={isError}
        errorMessage={error instanceof Error ? error.message : undefined}
        onRetry={() => refetch()}
        onRowClick={(lead) => setSelectedLeadId(lead.id)}
        emptyTitle="No leads matching filters"
        serverPagination={{
          pageIndex,
          totalCount,
          onPageChange: setPageIndex,
        }}
        serverSorting={{
          sorting,
          onSortingChange: (next) => {
            setSorting(next);
            setPageIndex(0);
          },
        }}
      />

      {/* Detail Drawer */}
      <Sheet open={Boolean(selectedLeadId)} onOpenChange={(open) => !open && setSelectedLeadId(null)}>
        <SheetContent className="overflow-y-auto">
          {detailLoading && (
            <div className="space-y-4 p-6">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-8 w-56" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          )}

          {detailError && !detailLoading && (
            <div className="p-6">
              <ErrorState
                message={
                  detailErrorObj instanceof Error
                    ? detailErrorObj.message
                    : 'Unable to load lead details.'
                }
                onRetry={() => refetchDetail()}
              />
            </div>
          )}

          {!detailLoading && !detailError && selectedLeadId && !activeLead && (
            <div className="p-6">
              <ErrorState
                title="Lead not found"
                message="This lead may no longer exist or you do not have access to view it."
              />
            </div>
          )}

          {!detailLoading && !detailError && activeLead && (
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
                {(activeLead.bike_label || activeLead.preferred_date) && (
                  <div className="rounded-input border border-border bg-slate-50 p-3 text-sm">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Bike of Interest
                    </p>
                    {activeLead.bike_label && (
                      <p className="font-medium mt-0.5">{activeLead.bike_label}</p>
                    )}
                    {activeLead.bike_vin && (
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                        VIN: {activeLead.bike_vin}
                      </p>
                    )}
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

                {isReadOnly && (
                  <div className="flex items-start gap-2 rounded-input border border-border bg-slate-100 p-3 text-xs text-muted-foreground">
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <div className="space-y-1">
                      <p className="font-medium text-foreground">
                        {activeLead.status === 'Closed'
                          ? 'This lead is closed and read-only.'
                          : 'This lead has been converted and is read-only.'}
                      </p>
                      <p>
                        Closed and converted leads cannot be edited, reopened, or receive new
                        follow-ups.
                      </p>
                      {activeLead.status === 'Closed' && activeLead.close_reason && (
                        <p className="pt-1 text-foreground">
                          <strong>Closed reason:</strong> {activeLead.close_reason}
                        </p>
                      )}
                      {activeLead.status === 'Converted' && activeLead.converted_customer_id && (
                        <div className="pt-2 flex flex-wrap gap-2">
                          <Button asChild size="sm" variant="outline" className="bg-white text-foreground">
                            <Link to={`/portal/customers/${activeLead.converted_customer_id}`}>
                              <ExternalLink className="h-3.5 w-3.5" />
                              View Customer Profile
                            </Link>
                          </Button>
                          {canStartSaleFromLead ? (
                            <Button asChild size="sm">
                              <Link to={`/portal/sales/new?customerId=${activeLead.converted_customer_id}`}>
                                <ShoppingBag className="h-3.5 w-3.5" />
                                Start Sale
                              </Link>
                            </Button>
                          ) : (
                            <Tooltip delayDuration={120}>
                              <TooltipTrigger asChild>
                                <span tabIndex={0} className="inline-flex cursor-not-allowed">
                                  <Button size="sm" disabled>
                                    <ShoppingBag className="h-3.5 w-3.5" />
                                    Start Sale
                                  </Button>
                                </span>
                              </TooltipTrigger>
                              <TooltipContent>
                                Sales is not connected to the database yet
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {!isReadOnly && (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="lead-status-select">Status</Label>
                      <Select
                        value={activeLead.status}
                        disabled={updateLead.isPending}
                        onValueChange={(v) =>
                          updateLead.mutate({
                            id: activeLead.id,
                            patch: { status: v as 'New' | 'Contacted' },
                          })
                        }
                      >
                        <SelectTrigger id="lead-status-select">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="New">New</SelectItem>
                          <SelectItem value="Contacted">Contacted</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap gap-2">
                      {canConvertLead ? (
                        <Button onClick={() => openConvert(activeLead)} className="flex-1">
                          <UserCheck className="h-4 w-4" />
                          Convert to Customer
                        </Button>
                      ) : (
                        <Tooltip delayDuration={120}>
                          <TooltipTrigger asChild>
                            <span tabIndex={0} className="inline-flex flex-1 cursor-not-allowed">
                              <Button disabled className="w-full">
                                <UserCheck className="h-4 w-4" />
                                Convert to Customer
                              </Button>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>
                            Customers is not connected to the database yet
                          </TooltipContent>
                        </Tooltip>
                      )}
                      <Tooltip delayDuration={120}>
                        <TooltipTrigger asChild>
                          <span tabIndex={0} className="inline-flex cursor-not-allowed">
                            <Button variant="secondary" disabled>
                              <ShoppingBag className="h-4 w-4" />
                              Start Sale
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>
                          {canStartSaleFromLead
                            ? 'Convert this lead to a customer first before starting a sale'
                            : 'Sales is not connected to the database yet'}
                        </TooltipContent>
                      </Tooltip>
                      <Button
                        variant="outline"
                        className="text-danger hover:text-danger"
                        onClick={() => setCloseTarget(activeLead)}
                      >
                        <Ban className="h-4 w-4" />
                        Close
                      </Button>
                    </div>
                  </div>
                )}

                {/* Single Notes Field */}
                <div className="space-y-2 border-t border-border pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="lead-notes" className="text-xs font-semibold uppercase text-muted-foreground">
                      Notes
                    </Label>
                    {!isReadOnly && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={updateLead.isPending || !isNotesDirty}
                        onClick={() =>
                          updateLead.mutate({
                            id: activeLead.id,
                            patch: { notes: notesDraft },
                          })
                        }
                      >
                        <Save className="h-3.5 w-3.5" />
                        Save Notes
                      </Button>
                    )}
                  </div>
                  <Textarea
                    id="lead-notes"
                    rows={3}
                    placeholder={isReadOnly ? 'No notes recorded.' : 'Add notes for this lead...'}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    disabled={isReadOnly}
                  />
                </div>

                {/* Follow-ups */}
                <div className="space-y-3 border-t border-border pt-4">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    Follow-ups ({sortedFollowUps.length})
                  </p>

                  {!isReadOnly && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!followUpNote.trim() || !followUpDueDate) return;
                        addFollowUp.mutate(
                          {
                            leadId: activeLead.id,
                            note: followUpNote.trim(),
                            due_date: followUpDueDate,
                          },
                          {
                            onSuccess: () => {
                              setFollowUpNote('');
                              setFollowUpDueDate(formatLocalDateISO());
                            },
                          },
                        );
                      }}
                      className="space-y-2 rounded-input border border-border bg-slate-50/70 p-3"
                    >
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div className="space-y-1">
                          <Label htmlFor="lead-followup-date" className="text-xs">
                            Due Date
                          </Label>
                          <Input
                            id="lead-followup-date"
                            type="date"
                            value={followUpDueDate}
                            onChange={(e) => setFollowUpDueDate(e.target.value)}
                            required
                          />
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                          <Label htmlFor="lead-followup-note" className="text-xs">
                            Follow-up Action
                          </Label>
                          <Input
                            id="lead-followup-note"
                            placeholder="Call back, schedule test ride..."
                            value={followUpNote}
                            onChange={(e) => setFollowUpNote(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          size="sm"
                          disabled={
                            addFollowUp.isPending ||
                            !followUpNote.trim() ||
                            !followUpDueDate
                          }
                        >
                          <CalendarPlus className="h-3.5 w-3.5" />
                          Add Follow-up
                        </Button>
                      </div>
                    </form>
                  )}

                  {sortedFollowUps.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No follow-ups scheduled yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {sortedFollowUps.map((fu) => {
                        const isDone = Boolean(fu.done_at);
                        const isOverdue = !isDone && fu.due_date < localToday;
                        return (
                          <li
                            key={fu.id}
                            className={`rounded-input border p-3 text-sm ${
                              isDone ? 'border-border bg-slate-50 opacity-75' : 'border-border bg-white'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`text-xs font-semibold ${
                                      isOverdue
                                        ? 'text-danger'
                                        : isDone
                                          ? 'text-muted-foreground line-through'
                                          : 'text-foreground'
                                    }`}
                                  >
                                    Due {formatDate(fu.due_date)}
                                  </span>
                                  {isOverdue && (
                                    <Badge
                                      variant="outline"
                                      className="border-danger/30 bg-danger-tint text-[10px] text-danger"
                                    >
                                      Overdue
                                    </Badge>
                                  )}
                                  {isDone && (
                                    <Badge
                                      variant="outline"
                                      className="border-success/30 bg-success-tint text-[10px] text-success"
                                    >
                                      Completed
                                    </Badge>
                                  )}
                                </div>
                                <p className={isDone ? 'line-through text-muted-foreground' : ''}>
                                  {fu.note}
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                  {isDone
                                    ? `Done ${formatDateTime(fu.done_at)}${
                                        fu.done_by_name ? ` · ${fu.done_by_name}` : ''
                                      }`
                                    : `Scheduled ${formatDateTime(fu.created_at)}`}
                                </p>
                              </div>
                              {!isDone && !isReadOnly && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={completeFollowUp.isPending}
                                  onClick={() => completeFollowUp.mutate(fu.id)}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                                  Mark done
                                </Button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Convert to Customer Modal */}
      {canConvertLead && (
        <Dialog
          open={Boolean(convertTarget)}
          onOpenChange={(o) => {
            if (!o) {
              setConvertTarget(null);
              setConvertFieldErrors({});
              setConvertServerError(null);
            }
          }}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Convert Lead to Customer</DialogTitle>
              <DialogDescription>
                Prefilled from lead details. Complete required address and National ID fields.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!convertTarget) return;
                setConvertFieldErrors({});
                setConvertServerError(null);

                const fieldErrors: Partial<
                  Record<'full_name' | 'phone' | 'email' | 'address' | 'national_id_number', string>
                > = {};
                if (convertForm.full_name.trim().length < 2) {
                  fieldErrors.full_name = 'Full name is required';
                }
                if (!isValidEthiopianPhone(convertForm.phone.trim())) {
                  fieldErrors.phone = 'Enter a valid +251 phone number';
                }
                if (
                  convertForm.email.trim() &&
                  !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(convertForm.email.trim())
                ) {
                  fieldErrors.email = 'Invalid email';
                }
                if (convertForm.address.trim().length < 2) {
                  fieldErrors.address = 'Address is required';
                }
                if (convertForm.national_id_number.trim().length < 4) {
                  fieldErrors.national_id_number = 'National ID number is required';
                }

                if (Object.keys(fieldErrors).length > 0) {
                  setConvertFieldErrors(fieldErrors);
                  return;
                }

                try {
                  const res = await convertLead.mutateAsync({
                    leadId: convertTarget.id,
                    customerInput: {
                      full_name: convertForm.full_name.trim(),
                      phone: convertForm.phone.trim(),
                      email: convertForm.email.trim() || undefined,
                      address: convertForm.address.trim(),
                      national_id_number: convertForm.national_id_number.trim(),
                    },
                  });

                  const bikeId = convertTarget.motorcycle_id;
                  const bikeStatus = convertTarget.bike_status;
                  setConvertTarget(null);
                  setConvertFieldErrors({});
                  setConvertServerError(null);

                  if (!isSupabaseLeads && convertStartSale) {
                    setSelectedLeadId(null);
                    const params = new URLSearchParams({ customerId: res.customer.id });
                    if (bikeId && bikeStatus === 'In Stock') {
                      params.set('bikeId', bikeId);
                    }
                    toast.success('Customer created — opening New Sale.');
                    navigate(`/portal/sales/new?${params.toString()}`);
                  } else {
                    if (!isSupabaseLeads) {
                      setSelectedLeadId(null);
                    }
                    toast.success(`Lead converted to customer ${res.customer.full_name}.`, {
                      action: {
                        label: 'View Profile',
                        onClick: () => navigate(`/portal/customers/${res.customer.id}`),
                      },
                    });
                  }
                } catch (err) {
                  if (err instanceof ServiceError && err.field) {
                    const knownFields = [
                      'full_name',
                      'phone',
                      'email',
                      'address',
                      'national_id_number',
                    ] as const;
                    if (knownFields.includes(err.field as (typeof knownFields)[number])) {
                      setConvertFieldErrors({ [err.field]: err.message });
                      return;
                    }
                  }
                  setConvertServerError(
                    err instanceof Error ? err.message : 'Unable to convert lead.',
                  );
                }
              }}
              className="space-y-3"
            >
              {convertServerError && (
                <div
                  role="alert"
                  className="rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs font-medium text-danger"
                >
                  {convertServerError}
                </div>
              )}

              <div className="space-y-1">
                <Label htmlFor="conv-name">Full Name *</Label>
                <Input
                  id="conv-name"
                  aria-invalid={Boolean(convertFieldErrors.full_name)}
                  value={convertForm.full_name}
                  onChange={(e) => {
                    setConvertForm((p) => ({ ...p, full_name: e.target.value }));
                    setConvertFieldErrors((p) => ({ ...p, full_name: undefined }));
                  }}
                  required
                />
                {convertFieldErrors.full_name && (
                  <p role="alert" className="text-xs text-danger">
                    {convertFieldErrors.full_name}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="conv-phone">Phone *</Label>
                <Input
                  id="conv-phone"
                  aria-invalid={Boolean(convertFieldErrors.phone)}
                  value={convertForm.phone}
                  onChange={(e) => {
                    setConvertForm((p) => ({ ...p, phone: e.target.value }));
                    setConvertFieldErrors((p) => ({ ...p, phone: undefined }));
                  }}
                  required
                />
                {convertFieldErrors.phone && (
                  <p role="alert" className="text-xs text-danger">
                    {convertFieldErrors.phone}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="conv-email">Email (Optional)</Label>
                <Input
                  id="conv-email"
                  type="email"
                  aria-invalid={Boolean(convertFieldErrors.email)}
                  value={convertForm.email}
                  onChange={(e) => {
                    setConvertForm((p) => ({ ...p, email: e.target.value }));
                    setConvertFieldErrors((p) => ({ ...p, email: undefined }));
                  }}
                />
                {convertFieldErrors.email && (
                  <p role="alert" className="text-xs text-danger">
                    {convertFieldErrors.email}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="conv-addr">Address *</Label>
                <Input
                  id="conv-addr"
                  aria-invalid={Boolean(convertFieldErrors.address)}
                  value={convertForm.address}
                  onChange={(e) => {
                    setConvertForm((p) => ({ ...p, address: e.target.value }));
                    setConvertFieldErrors((p) => ({ ...p, address: undefined }));
                  }}
                  placeholder="Addis Ababa, Bole"
                  required
                />
                {convertFieldErrors.address && (
                  <p role="alert" className="text-xs text-danger">
                    {convertFieldErrors.address}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="conv-nid">National ID Number *</Label>
                <Input
                  id="conv-nid"
                  aria-invalid={Boolean(convertFieldErrors.national_id_number)}
                  value={convertForm.national_id_number}
                  onChange={(e) => {
                    setConvertForm((p) => ({ ...p, national_id_number: e.target.value }));
                    setConvertFieldErrors((p) => ({ ...p, national_id_number: undefined }));
                  }}
                  placeholder="ETH-AA-123456"
                  required
                />
                {convertFieldErrors.national_id_number && (
                  <p role="alert" className="text-xs text-danger">
                    {convertFieldErrors.national_id_number}
                  </p>
                )}
              </div>
              <DialogFooter className="pt-2 flex-col sm:flex-row gap-2">
                <Button type="button" variant="outline" onClick={() => setConvertTarget(null)}>
                  Cancel
                </Button>
                {isSupabaseLeads ? (
                  <Button type="submit" disabled={convertLead.isPending}>
                    {convertLead.isPending ? 'Converting...' : 'Convert to Customer'}
                  </Button>
                ) : (
                  <>
                    <Button
                      type="submit"
                      variant="secondary"
                      onClick={() => setConvertStartSale(false)}
                      disabled={convertLead.isPending}
                    >
                      Convert Only
                    </Button>
                    <Button
                      type="submit"
                      onClick={() => setConvertStartSale(true)}
                      disabled={convertLead.isPending}
                    >
                      Convert & Start Sale
                    </Button>
                  </>
                )}
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      <ReasonDialog
        open={Boolean(closeTarget)}
        onOpenChange={(o) => !o && setCloseTarget(null)}
        title={`Close Lead: ${closeTarget?.name ?? ''}`}
        description="Leads are closed with an audit reason rather than deleted."
        confirmLabel="Close Lead"
        isLoading={closeLead.isPending}
        onConfirm={async (reason) => {
          if (!closeTarget) return;
          await closeLead.mutateAsync({ id: closeTarget.id, reason });
          setCloseTarget(null);
        }}
      />
    </div>
  );
}

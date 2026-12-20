import { Fragment, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
} from 'lucide-react';
import { ROLE_LABELS } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDateTime } from '@/lib/format';
import { services } from '@/services';
import {
  computeAuditDiff,
  humanizeAuditAction,
  humanizeAuditTable,
  isUuidString,
} from '@/services/supabase/adminModulesMapper';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/StateViews';
import {
  DateRangeFilter,
  validateDateRange,
  type DatePreset,
} from '@/components/forms/DateRangeFilter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const PAGE_SIZE = 20;

function formatDiffValue(value: unknown): string {
  if (value === undefined) return '—';
  if (value === null) return 'null';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export default function AuditLogPage() {
  const actor = usePortalUser();
  const [userFilter, setUserFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [tableFilter, setTableFilter] = useState('all');
  const [recordIdInput, setRecordIdInput] = useState('');
  const [dateRange, setDateRange] = useState<{
    preset: DatePreset;
    startDate?: string;
    endDate?: string;
  }>({ preset: 'all' });
  const [pageIndex, setPageIndex] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const trimmedRecordId = recordIdInput.trim();
  const validRecordUuid = trimmedRecordId.length > 0 && isUuidString(trimmedRecordId);
  const dateRangeError = validateDateRange(dateRange.startDate, dateRange.endDate);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: [
      'audit-logs',
      'paged',
      actor.id,
      userFilter,
      actionFilter,
      tableFilter,
      dateRange.startDate,
      dateRange.endDate,
      validRecordUuid ? trimmedRecordId : '',
      pageIndex,
    ],
    queryFn: () =>
      services.audit.listPaged(actor, {
        userId: userFilter,
        action: actionFilter,
        table: tableFilter,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        recordId: validRecordUuid ? trimmedRecordId : undefined,
        page: pageIndex,
        pageSize: PAGE_SIZE,
      }),
    enabled: !dateRangeError,
  });

  const { data: filters } = useQuery({
    queryKey: ['audit-logs', 'filters', actor.id],
    queryFn: () => services.audit.getFilters(actor),
  });

  const logs = data?.items ?? [];
  const totalCount = data?.totalCount ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  if (isLoading) return <PageSkeleton rows={7} />;
  if (isError) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : undefined}
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Log"
        description="Read-only Owner ledger of price updates, discounts, payments, refunds, status transitions, and voids."
        actions={
          <Button
            variant="outline"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      <Card className="p-4 space-y-3">
        <DateRangeFilter
          preset={dateRange.preset}
          startDate={dateRange.startDate}
          endDate={dateRange.endDate}
          showYear
          error={dateRangeError}
          onChange={(next) => {
            setDateRange(next);
            setPageIndex(0);
          }}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Exact record UUID..."
                value={recordIdInput}
                onChange={(e) => {
                  setRecordIdInput(e.target.value);
                  setPageIndex(0);
                }}
                className="pl-9 font-mono text-xs"
                aria-label="Filter by exact record UUID"
              />
            </div>
            {trimmedRecordId.length > 0 && !validRecordUuid && (
              <p className="text-[11px] text-muted-foreground">
                Enter an exact record UUID to filter by Record ID.
              </p>
            )}
          </div>
          <Select
            value={userFilter}
            onValueChange={(v) => {
              setUserFilter(v);
              setPageIndex(0);
            }}
          >
            <SelectTrigger aria-label="Filter by user">
              <SelectValue placeholder="All Users" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Users</SelectItem>
              {(filters?.users ?? []).map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={actionFilter}
            onValueChange={(v) => {
              setActionFilter(v);
              setPageIndex(0);
            }}
          >
            <SelectTrigger aria-label="Filter by action">
              <SelectValue placeholder="All Actions" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Actions</SelectItem>
              {(filters?.actions ?? []).map((a) => (
                <SelectItem key={a} value={a}>
                  {humanizeAuditAction(a)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={tableFilter}
            onValueChange={(v) => {
              setTableFilter(v);
              setPageIndex(0);
            }}
          >
            <SelectTrigger aria-label="Filter by entity">
              <SelectValue placeholder="All Entities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Entities</SelectItem>
              {(filters?.tables ?? []).map((t) => (
                <SelectItem key={t} value={t}>
                  {humanizeAuditTable(t)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {logs.length === 0 ? (
        <EmptyState title="No audit entries match filters" />
      ) : (
        <div className="space-y-3">
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-slate-50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="w-10 px-3 py-3" />
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Entity</th>
                    <th className="px-4 py-3">Record ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {logs.map((entry) => {
                    const expanded = expandedId === entry.id;
                    const diff = expanded
                      ? computeAuditDiff(entry.old_value, entry.new_value)
                      : null;
                    const displayUser = entry.user_id === null ? 'System' : entry.user_name;
                    return (
                      <Fragment key={entry.id}>
                        <tr
                          tabIndex={0}
                          onClick={() => setExpandedId(expanded ? null : entry.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setExpandedId(expanded ? null : entry.id);
                            }
                          }}
                          className="cursor-pointer hover:bg-slate-50/90"
                        >
                          <td className="px-3 py-3 text-muted-foreground">
                            {expanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                            {formatDateTime(entry.timestamp)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium">{displayUser}</span>
                              {entry.user_id !== null && entry.user_role && (
                                <Badge variant="outline" className="text-[10px]">
                                  {ROLE_LABELS[entry.user_role]}
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="slate" className="text-[11px]">
                              {humanizeAuditAction(entry.action)}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-xs font-medium">
                            {humanizeAuditTable(entry.table)}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                            {entry.record_id}
                          </td>
                        </tr>
                        {expanded && diff && (
                          <tr className="bg-slate-50/80">
                            <td colSpan={6} className="px-6 py-4 space-y-3">
                              {diff.mode === 'changed' && diff.entries.length > 0 ? (
                                <div className="overflow-x-auto rounded-input border border-border bg-white">
                                  <table className="w-full text-left text-xs">
                                    <thead className="border-b border-border bg-slate-50 uppercase text-muted-foreground">
                                      <tr>
                                        <th className="px-3 py-2">Field</th>
                                        <th className="px-3 py-2">Old Value</th>
                                        <th className="px-3 py-2">New Value</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/70">
                                      {diff.entries.map((item) => (
                                        <tr key={item.key}>
                                          <td className="px-3 py-2 font-mono font-semibold">
                                            {item.key}
                                          </td>
                                          <td className="px-3 py-2 font-mono text-muted-foreground whitespace-pre-wrap break-all">
                                            {formatDiffValue(item.oldVal)}
                                          </td>
                                          <td className="px-3 py-2 font-mono text-foreground whitespace-pre-wrap break-all">
                                            {formatDiffValue(item.newVal)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              ) : diff.mode === 'created' || diff.mode === 'removed' ? (
                                <div className="overflow-x-auto rounded-input border border-border bg-white">
                                  <table className="w-full text-left text-xs">
                                    <thead className="border-b border-border bg-slate-50 uppercase text-muted-foreground">
                                      <tr>
                                        <th className="px-3 py-2">Field</th>
                                        <th className="px-3 py-2">
                                          {diff.mode === 'created' ? 'New Value' : 'Previous Value'}
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/70">
                                      {diff.entries.map((item) => (
                                        <tr key={item.key}>
                                          <td className="px-3 py-2 font-mono font-semibold">
                                            {item.key}
                                          </td>
                                          <td className="px-3 py-2 font-mono whitespace-pre-wrap break-all">
                                            {formatDiffValue(
                                              diff.mode === 'created' ? item.newVal : item.oldVal,
                                            )}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              ) : (
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                  <div>
                                    <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
                                      Old Value
                                    </p>
                                    <pre className="overflow-x-auto rounded-input border border-border bg-white p-3 font-mono text-xs">
                                      {formatDiffValue(entry.old_value)}
                                    </pre>
                                  </div>
                                  <div>
                                    <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
                                      New Value
                                    </p>
                                    <pre className="overflow-x-auto rounded-input border border-border bg-white p-3 font-mono text-xs">
                                      {formatDiffValue(entry.new_value)}
                                    </pre>
                                  </div>
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {pageCount > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
              <span>
                Showing page {pageIndex + 1} of {pageCount} ({totalCount} total)
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                  disabled={pageIndex === 0}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPageIndex((p) => Math.min(pageCount - 1, p + 1))}
                  disabled={pageIndex + 1 >= pageCount}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { Fragment, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { ROLE_LABELS } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDateTime } from '@/lib/format';
import { services } from '@/services';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/StateViews';
import { DateRangeFilter, type DatePreset } from '@/components/forms/DateRangeFilter';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export default function AuditLogPage() {
  const actor = usePortalUser();
  const [userFilter, setUserFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [tableFilter, setTableFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState<{
    preset: DatePreset;
    startDate?: string;
    endDate?: string;
  }>({ preset: 'all' });
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const { data: logs = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['audit-logs', actor.id, userFilter, actionFilter, tableFilter, dateRange, search],
    queryFn: () =>
      services.audit.list(actor, {
        userId: userFilter,
        action: actionFilter,
        table: tableFilter,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        search,
      }),
  });

  const { data: allLogs = [] } = useQuery({
    queryKey: ['audit-logs', 'facets', actor.id],
    queryFn: () => services.audit.list(actor),
  });

  const users = useMemo(() => {
    const map = new Map<string, string>();
    allLogs.forEach((l) => map.set(l.user_id, l.user_name));
    return Array.from(map.entries());
  }, [allLogs]);

  const actions = useMemo(
    () => Array.from(new Set(allLogs.map((l) => l.action))).sort(),
    [allLogs],
  );
  const tables = useMemo(
    () => Array.from(new Set(allLogs.map((l) => l.table))).sort(),
    [allLogs],
  );

  if (isLoading) return <PageSkeleton rows={7} />;
  if (isError) return <ErrorState onRetry={() => refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Log"
        description="Read-only Owner ledger of price updates, discounts, payments, refunds, status transitions, and voids."
      />

      <Card className="p-4 space-y-3">
        <DateRangeFilter
          preset={dateRange.preset}
          startDate={dateRange.startDate}
          endDate={dateRange.endDate}
          onChange={setDateRange}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search action, record ID, user..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={userFilter} onValueChange={setUserFilter}>
            <SelectTrigger>
              <SelectValue placeholder="All Users" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Users</SelectItem>
              {users.map(([id, name]) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={actionFilter} onValueChange={setActionFilter}>
            <SelectTrigger>
              <SelectValue placeholder="All Actions" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Actions</SelectItem>
              {actions.map((a) => (
                <SelectItem key={a} value={a}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={tableFilter} onValueChange={setTableFilter}>
            <SelectTrigger>
              <SelectValue placeholder="All Entities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Entities</SelectItem>
              {tables.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {logs.length === 0 ? (
        <EmptyState title="No audit entries match filters" />
      ) : (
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
                  return (
                    <Fragment key={entry.id}>
                      <tr
                        onClick={() => setExpandedId(expanded ? null : entry.id)}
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
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{entry.user_name}</span>
                            <Badge variant="outline" className="text-[10px]">
                              {ROLE_LABELS[entry.user_role]}
                            </Badge>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="slate" className="font-mono text-[11px]">
                            {entry.action}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium">{entry.table}</td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                          {entry.record_id}
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={6} className="px-6 py-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                              <div>
                                <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
                                  Old Value
                                </p>
                                <pre className="overflow-x-auto rounded-input border border-border bg-white p-3 font-mono text-xs">
                                  {entry.old_value
                                    ? JSON.stringify(entry.old_value, null, 2)
                                    : 'null (created)'}
                                </pre>
                              </div>
                              <div>
                                <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
                                  New Value
                                </p>
                                <pre className="overflow-x-auto rounded-input border border-border bg-white p-3 font-mono text-xs">
                                  {entry.new_value
                                    ? JSON.stringify(entry.new_value, null, 2)
                                    : 'null'}
                                </pre>
                              </div>
                            </div>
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
      )}
    </div>
  );
}

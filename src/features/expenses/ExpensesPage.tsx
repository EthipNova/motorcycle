import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { Ban, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import {
  formatAddisAbabaDateISO,
  formatDate,
  formatDateTime,
  majorToMinor,
} from '@/lib/format';
import { services } from '@/services';
import { ServiceError } from '@/services/mock/store';
import type {
  ExpenseCategory,
  ExpenseEnrichedDTO,
  ExpenseSortField,
  ExpenseStatusFilter,
} from '@/types';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import {
  DateRangeFilter,
  validateDateRange,
  type DatePreset,
} from '@/components/forms/DateRangeFilter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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

const CATEGORIES: ExpenseCategory[] = [
  'Rent',
  'Salaries',
  'Utilities',
  'Transport',
  'Marketing',
  'Maintenance',
  'Licenses and Taxes',
  'Other',
];

const SORT_COLUMN_MAP: Record<string, ExpenseSortField> = {
  date: 'expense_date',
  category: 'category',
  amount: 'amount',
  status: 'is_voided',
};

const PAGE_SIZE = 15;

export default function ExpensesPage() {
  const actor = usePortalUser();
  const qc = useQueryClient();
  const today = useMemo(() => formatAddisAbabaDateISO(), []);

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<ExpenseStatusFilter>('all');
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState<{
    preset: DatePreset;
    startDate?: string;
    endDate?: string;
  }>({ preset: 'all' });
  const [pageIndex, setPageIndex] = useState(0);
  const [sorting, setSorting] = useState<SortingState>([{ id: 'date', desc: true }]);

  const [addOpen, setAddOpen] = useState(false);
  const [formState, setFormState] = useState<{
    category: ExpenseCategory;
    amountMajor: string;
    date: string;
    note: string;
  }>({
    category: 'Utilities',
    amountMajor: '',
    date: today,
    note: '',
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [voidTarget, setVoidTarget] = useState<ExpenseEnrichedDTO | null>(null);

  const sortCol = sorting[0] ? SORT_COLUMN_MAP[sorting[0].id] ?? 'expense_date' : 'expense_date';
  const sortDir = sorting[0]?.desc === false ? 'asc' : 'desc';
  const dateRangeError = validateDateRange(dateRange.startDate, dateRange.endDate);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: [
      'expenses',
      'paged',
      actor.id,
      actor.role,
      categoryFilter,
      statusFilter,
      search.trim(),
      dateRange.startDate,
      dateRange.endDate,
      sortCol,
      sortDir,
      pageIndex,
    ],
    queryFn: () =>
      services.expenses.listPaged(actor, {
        category: categoryFilter === 'all' ? undefined : (categoryFilter as ExpenseCategory),
        status: statusFilter,
        search: search.trim() || undefined,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        sortBy: sortCol,
        sortDir,
        page: pageIndex,
        pageSize: PAGE_SIZE,
      }),
    enabled: !dateRangeError,
  });

  const { data: summary } = useQuery({
    queryKey: [
      'expenses',
      'summary',
      actor.id,
      actor.role,
      categoryFilter,
      dateRange.startDate,
      dateRange.endDate,
    ],
    queryFn: () =>
      services.expenses.getSummary(actor, {
        category: categoryFilter === 'all' ? undefined : (categoryFilter as ExpenseCategory),
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      }),
    enabled: !dateRangeError,
  });

  const expenses = data?.items ?? [];
  const totalCount = data?.totalCount ?? 0;

  const canVoidRow = (row: ExpenseEnrichedDTO) =>
    row.status === 'Active' && (actor.role === 'owner' || row.recorded_by === actor.id);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['expenses'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['reports'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const resetAddForm = () => {
    setFormState({
      category: 'Utilities',
      amountMajor: '',
      date: formatAddisAbabaDateISO(),
      note: '',
    });
    setFieldErrors({});
    setFormError(null);
  };

  const createMut = useMutation({
    mutationFn: () => {
      const nextErrors: Record<string, string> = {};
      const parsedAmount = Number(formState.amountMajor);
      if (!formState.amountMajor.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        nextErrors.amount = 'Amount must be greater than zero.';
      }
      const currentToday = formatAddisAbabaDateISO();
      if (!formState.date.trim()) {
        nextErrors.expense_date = 'Expense date is required.';
      } else if (formState.date > currentToday) {
        nextErrors.expense_date = 'Expense date cannot be in the future.';
      }
      if (formState.category === 'Other' && !formState.note.trim()) {
        nextErrors.note = 'A note is required when category is Other.';
      }
      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors(nextErrors);
        throw new ServiceError('Please fix the highlighted fields.', 400);
      }

      return services.expenses.create(actor, {
        category: formState.category,
        amount: majorToMinor(parsedAmount),
        date: formState.date,
        note: formState.note.trim() || undefined,
      });
    },
    onSuccess: () => {
      invalidate();
      setAddOpen(false);
      resetAddForm();
      toast.success('Expense recorded.');
    },
    onError: (err) => {
      if (err instanceof ServiceError && err.field) {
        setFieldErrors({ [err.field]: err.message });
        setFormError(null);
      } else if (err instanceof Error && err.message !== 'Please fix the highlighted fields.') {
        setFormError(err.message);
      }
      if (!(err instanceof ServiceError && err.field) && err instanceof Error && err.message !== 'Please fix the highlighted fields.') {
        toast.error(err.message);
      }
    },
  });

  const voidMut = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      services.expenses.voidExpense(actor, id, reason),
    onSuccess: () => {
      invalidate();
      setVoidTarget(null);
      toast.success('Expense voided.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to void expense.'),
  });

  const columns: ColumnDef<ExpenseEnrichedDTO, unknown>[] = [
    {
      id: 'date',
      accessorKey: 'date',
      header: 'Date',
      cell: ({ row }) => <span className="text-xs whitespace-nowrap">{formatDate(row.original.date)}</span>,
    },
    {
      id: 'category',
      accessorKey: 'category',
      header: 'Category',
      cell: ({ row }) => <Badge variant="outline">{row.original.category}</Badge>,
    },
    {
      accessorKey: 'note',
      enableSorting: false,
      header: 'Description',
      cell: ({ row }) => (
        <div>
          <p
            className={
              row.original.status === 'Voided'
                ? 'line-through text-muted-foreground'
                : 'font-medium'
            }
          >
            {row.original.note || '—'}
          </p>
          {row.original.status === 'Voided' && (
            <p className="text-xs text-danger">
              Voided{row.original.void_reason ? `: ${row.original.void_reason}` : ''}
              {row.original.voided_by_name ? ` · by ${row.original.voided_by_name}` : ''}
              {row.original.voided_at ? ` · ${formatDateTime(row.original.voided_at)}` : ''}
            </p>
          )}
        </div>
      ),
    },
    {
      id: 'amount',
      accessorKey: 'amount',
      header: 'Amount',
      cell: ({ row }) => (
        <Money
          amount={row.original.amount}
          className={
            row.original.status === 'Voided'
              ? 'line-through text-muted-foreground'
              : 'font-semibold'
          }
        />
      ),
    },
    {
      accessorKey: 'recorded_by_name',
      enableSorting: false,
      header: 'Recorded By',
      cell: ({ row }) => <span className="text-xs">{row.original.recorded_by_name}</span>,
    },
    {
      id: 'status',
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      id: 'actions',
      enableSorting: false,
      header: 'Action',
      cell: ({ row }) =>
        canVoidRow(row.original) ? (
          <Button
            size="sm"
            variant="ghost"
            className="text-danger hover:text-danger"
            onClick={() => setVoidTarget(row.original)}
          >
            <Ban className="h-3.5 w-3.5" />
            Void
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dealership Expenses"
        description="Record operating expenses by category. Mistakes are voided with a reason rather than edited or deleted."
        actions={
          <Button
            onClick={() => {
              resetAddForm();
              setAddOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Expense
          </Button>
        }
      />

      <Card className="p-4 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3 flex-1">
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
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[200px] flex-1 max-w-xs">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search note..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPageIndex(0);
                  }}
                  className="pl-9"
                  aria-label="Search expenses by note"
                />
              </div>
              <Select
                value={categoryFilter}
                onValueChange={(v) => {
                  setCategoryFilter(v);
                  setPageIndex(0);
                }}
              >
                <SelectTrigger className="w-[180px]" aria-label="Filter by category">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={statusFilter}
                onValueChange={(v) => {
                  setStatusFilter(v as ExpenseStatusFilter);
                  setPageIndex(0);
                }}
              >
                <SelectTrigger className="w-[140px]" aria-label="Filter by status">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="voided">Voided</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="rounded-input bg-slate-50 px-4 py-3 text-left lg:text-right shrink-0 space-y-1">
            <p className="text-[11px] font-semibold uppercase text-muted-foreground">
              Active Expenses Total
            </p>
            <p className="font-heading text-lg font-bold">
              <Money amount={summary?.total ?? 0} formulaKey="expenses" />
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {summary?.count ?? 0} active · {summary?.voided_count ?? 0} voided
            </p>
          </div>
        </div>

        <div className="space-y-2 border-t border-border/70 pt-3">
          <p className="text-xs text-muted-foreground">
            Totals exclude voided expenses and ignore the search filter.
          </p>
          {summary && summary.by_category.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {summary.by_category.map((c) => (
                <Badge key={c.category} variant="slate" className="gap-1.5 font-normal">
                  <span className="font-medium">{c.category}</span>
                  <span className="text-muted-foreground">({c.count})</span>
                  <Money amount={c.total} className="font-semibold" />
                </Badge>
              ))}
            </div>
          )}
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={expenses}
        pageSize={PAGE_SIZE}
        isLoading={!dateRangeError && isLoading}
        isError={isError}
        errorMessage={error instanceof Error ? error.message : undefined}
        onRetry={() => refetch()}
        emptyTitle="No expenses found for this period"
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
        renderMobileCard={(row) => (
          <Card className="p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline">{row.category}</Badge>
                  <StatusBadge status={row.status} />
                </div>
                <p
                  className={
                    row.status === 'Voided'
                      ? 'mt-1.5 text-sm line-through text-muted-foreground'
                      : 'mt-1.5 text-sm font-medium'
                  }
                >
                  {row.note || '—'}
                </p>
              </div>
              <Money
                amount={row.amount}
                className={
                  row.status === 'Voided'
                    ? 'text-sm line-through text-muted-foreground shrink-0'
                    : 'text-sm font-semibold shrink-0'
                }
              />
            </div>
            {row.status === 'Voided' && (
              <p className="text-xs text-danger">
                Voided{row.void_reason ? `: ${row.void_reason}` : ''}
                {row.voided_by_name ? ` · by ${row.voided_by_name}` : ''}
                {row.voided_at ? ` · ${formatDateTime(row.voided_at)}` : ''}
              </p>
            )}
            <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
              <span>
                {formatDate(row.date)} · {row.recorded_by_name}
              </span>
              {canVoidRow(row) && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger hover:text-danger h-8 px-2"
                  onClick={() => setVoidTarget(row)}
                >
                  <Ban className="h-3.5 w-3.5" />
                  Void
                </Button>
              )}
            </div>
          </Card>
        )}
      />

      <Dialog
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) resetAddForm();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Expense</DialogTitle>
          </DialogHeader>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              setFieldErrors({});
              setFormError(null);
              createMut.mutate();
            }}
            className="space-y-4"
          >
            {formError && (
              <p role="alert" className="rounded-input bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
                {formError}
              </p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="exp-cat">Category *</Label>
              <Select
                value={formState.category}
                onValueChange={(v) => {
                  setFormState((p) => ({ ...p, category: v as ExpenseCategory }));
                  setFieldErrors((prev) => ({ ...prev, category: '', note: '' }));
                }}
              >
                <SelectTrigger id="exp-cat" aria-invalid={Boolean(fieldErrors.category)}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldErrors.category && (
                <p role="alert" className="text-xs font-medium text-danger">
                  {fieldErrors.category}
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="exp-amt">Amount (ETB) *</Label>
                <Input
                  id="exp-amt"
                  type="number"
                  min={0.01}
                  step="0.01"
                  aria-invalid={Boolean(fieldErrors.amount)}
                  value={formState.amountMajor}
                  onChange={(e) => {
                    setFormState((p) => ({ ...p, amountMajor: e.target.value }));
                    if (fieldErrors.amount) setFieldErrors((prev) => ({ ...prev, amount: '' }));
                  }}
                />
                {fieldErrors.amount && (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {fieldErrors.amount}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exp-date">Date *</Label>
                <Input
                  id="exp-date"
                  type="date"
                  max={today}
                  aria-invalid={Boolean(fieldErrors.expense_date)}
                  value={formState.date}
                  onChange={(e) => {
                    setFormState((p) => ({ ...p, date: e.target.value }));
                    if (fieldErrors.expense_date) {
                      setFieldErrors((prev) => ({ ...prev, expense_date: '' }));
                    }
                  }}
                />
                {fieldErrors.expense_date && (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {fieldErrors.expense_date}
                  </p>
                )}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-note">
                Note / Description {formState.category === 'Other' ? '*' : '(Optional)'}
              </Label>
              <Textarea
                id="exp-note"
                rows={2}
                aria-invalid={Boolean(fieldErrors.note)}
                value={formState.note}
                onChange={(e) => {
                  setFormState((p) => ({ ...p, note: e.target.value }));
                  if (fieldErrors.note) setFieldErrors((prev) => ({ ...prev, note: '' }));
                }}
              />
              {fieldErrors.note && (
                <p role="alert" className="text-xs font-medium text-danger">
                  {fieldErrors.note}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setAddOpen(false);
                  resetAddForm();
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createMut.isPending}>
                {createMut.isPending ? 'Saving...' : 'Save Expense'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={Boolean(voidTarget)}
        onOpenChange={(o) => !o && setVoidTarget(null)}
        title="Void Expense"
        description="Voided expenses are excluded from Net Profit totals while preserved in the audit trail."
        confirmLabel="Void Expense"
        isLoading={voidMut.isPending}
        onConfirm={async (reason) => {
          if (!voidTarget) return;
          await voidMut.mutateAsync({ id: voidTarget.id, reason });
        }}
      />
    </div>
  );
}

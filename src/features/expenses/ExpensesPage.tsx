import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Ban, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import { calcExpensesTotal } from '@/lib/finance';
import { formatDate, majorToMinor } from '@/lib/format';
import { services } from '@/services';
import type { ExpenseCategory, ExpenseEnrichedDTO } from '@/types';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { DateRangeFilter, type DatePreset } from '@/components/forms/DateRangeFilter';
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

export default function ExpensesPage() {
  const actor = usePortalUser();
  const qc = useQueryClient();

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dateRange, setDateRange] = useState<{
    preset: DatePreset;
    startDate?: string;
    endDate?: string;
  }>({ preset: 'all' });

  const [addOpen, setAddOpen] = useState(false);
  const [formState, setFormState] = useState<{
    category: ExpenseCategory;
    amountMajor: string;
    date: string;
    note: string;
  }>({
    category: 'Utilities',
    amountMajor: '',
    date: new Date().toISOString().slice(0, 10),
    note: '',
  });
  const [voidTarget, setVoidTarget] = useState<ExpenseEnrichedDTO | null>(null);

  const { data: expenses = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['expenses', actor.id, categoryFilter, dateRange.startDate, dateRange.endDate],
    queryFn: () =>
      services.expenses.list(actor, {
        category: categoryFilter === 'all' ? undefined : (categoryFilter as ExpenseCategory),
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        includeVoided: true,
      }),
  });

  const activeTotal = useMemo(() => calcExpensesTotal(expenses), [expenses]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['expenses'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['reports'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const createMut = useMutation({
    mutationFn: () =>
      services.expenses.create(actor, {
        category: formState.category,
        amount: majorToMinor(Number(formState.amountMajor)),
        date: formState.date,
        note: formState.note,
      }),
    onSuccess: () => {
      invalidate();
      setAddOpen(false);
      setFormState((p) => ({ ...p, amountMajor: '', note: '' }));
      toast.success('Expense recorded.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to record expense.'),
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
      accessorKey: 'date',
      header: 'Date',
      cell: ({ row }) => <span className="text-xs">{formatDate(row.original.date)}</span>,
    },
    {
      accessorKey: 'category',
      header: 'Category',
      cell: ({ row }) => <Badge variant="outline">{row.original.category}</Badge>,
    },
    {
      accessorKey: 'note',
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
            {row.original.note}
          </p>
          {row.original.status === 'Voided' && row.original.void_reason && (
            <p className="text-xs text-danger">Voided: {row.original.void_reason}</p>
          )}
        </div>
      ),
    },
    {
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
      header: 'Recorded By',
      cell: ({ row }) => <span className="text-xs">{row.original.recorded_by_name}</span>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      id: 'actions',
      header: 'Action',
      cell: ({ row }) =>
        row.original.status === 'Active' ? (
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
        description="Record operating expenses by category. Mistakes are voided with a reason rather than deleted."
        actions={
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Expense
          </Button>
        }
      />

      <Card className="p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <DateRangeFilter
            preset={dateRange.preset}
            startDate={dateRange.startDate}
            endDate={dateRange.endDate}
            onChange={setDateRange}
          />
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-[190px]">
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
        </div>

        <div className="rounded-input bg-slate-50 px-4 py-2 text-right">
          <p className="text-[11px] font-semibold uppercase text-muted-foreground">
            Active Expenses Total
          </p>
          <p className="font-heading text-lg font-bold">
            <Money amount={activeTotal} formulaKey="expenses" />
          </p>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={expenses}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        emptyTitle="No expenses found for this period"
      />

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Expense</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label>Category *</Label>
              <Select
                value={formState.category}
                onValueChange={(v) =>
                  setFormState((p) => ({ ...p, category: v as ExpenseCategory }))
                }
              >
                <SelectTrigger>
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
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="exp-amt">Amount (ETB) *</Label>
                <Input
                  id="exp-amt"
                  type="number"
                  min={1}
                  step="0.01"
                  value={formState.amountMajor}
                  onChange={(e) => setFormState((p) => ({ ...p, amountMajor: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exp-date">Date *</Label>
                <Input
                  id="exp-date"
                  type="date"
                  value={formState.date}
                  onChange={(e) => setFormState((p) => ({ ...p, date: e.target.value }))}
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-note">Note / Description *</Label>
              <Textarea
                id="exp-note"
                rows={2}
                value={formState.note}
                onChange={(e) => setFormState((p) => ({ ...p, note: e.target.value }))}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMut.isPending}>
                Save Expense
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

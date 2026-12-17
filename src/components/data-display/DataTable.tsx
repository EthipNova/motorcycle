import { useEffect, useState } from 'react';
import { m } from 'motion/react';
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { ORNIX_EASE, staggerItemDelay } from '@/lib/motion';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import { cn } from '@/lib/utils';

interface DataTableProps<TData> {
  columns: ColumnDef<TData, unknown>[];
  data: TData[];
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  onRowClick?: (row: TData) => void;
  renderMobileCard?: (row: TData) => React.ReactNode;
  pageSize?: number;
  getRowId?: (row: TData, index: number) => string;
  serverPagination?: {
    pageIndex: number;
    totalCount: number;
    onPageChange: (pageIndex: number) => void;
  };
  serverSorting?: {
    sorting: SortingState;
    onSortingChange: (sorting: SortingState) => void;
  };
}

export function DataTable<TData>({
  columns,
  data,
  isLoading = false,
  isError = false,
  errorMessage,
  onRetry,
  emptyTitle = 'No matching records',
  emptyDescription = 'Try adjusting your search or filters.',
  emptyAction,
  onRowClick,
  renderMobileCard,
  pageSize = 15,
  getRowId,
  serverPagination,
  serverSorting,
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [staggerOnce, setStaggerOnce] = useState(true);
  useEffect(() => {
    if (data.length > 0 && staggerOnce) {
      const t = setTimeout(() => setStaggerOnce(false), 500);
      return () => clearTimeout(t);
    }
  }, [data.length, staggerOnce]);

  const activeSorting = serverSorting ? serverSorting.sorting : sorting;

  const table = useReactTable({
    data,
    columns,
    manualPagination: Boolean(serverPagination),
    manualSorting: Boolean(serverSorting),
    pageCount: serverPagination
      ? Math.max(1, Math.ceil(serverPagination.totalCount / pageSize))
      : undefined,
    state: {
      sorting: activeSorting,
      ...(serverPagination
        ? { pagination: { pageIndex: serverPagination.pageIndex, pageSize } }
        : {}),
    },
    onSortingChange: (updater) => {
      const next = typeof updater === 'function' ? updater(activeSorting) : updater;
      if (serverSorting) {
        serverSorting.onSortingChange(next);
      } else {
        setSorting(next);
      }
    },
    onPaginationChange: serverPagination
      ? (updater) => {
          const prev = { pageIndex: serverPagination.pageIndex, pageSize };
          const next = typeof updater === 'function' ? updater(prev) : updater;
          serverPagination.onPageChange(next.pageIndex);
        }
      : undefined,
    getCoreRowModel: getCoreRowModel(),
    ...(serverSorting ? {} : { getSortedRowModel: getSortedRowModel() }),
    ...(serverPagination ? {} : { getPaginationRowModel: getPaginationRowModel() }),
    getRowId,
    initialState: {
      pagination: { pageSize },
    },
  });

  if (isLoading) {
    return (
      <Card className="p-4 space-y-3">
        <Skeleton className="h-10 w-full" />
        {Array.from({ length: 6 }).map((_, idx) => (
          <Skeleton key={idx} className="h-12 w-full" />
        ))}
      </Card>
    );
  }

  if (isError) {
    return <ErrorState message={errorMessage} onRetry={onRetry} />;
  }

  if (data.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  const rows = table.getRowModel().rows;
  const pageCount = table.getPageCount();
  const currentPage = table.getState().pagination.pageIndex + 1;

  return (
    <div className="space-y-3">
      {/* Desktop Table */}
      <Card className="hidden overflow-hidden md:block">
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 border-b border-border bg-slate-50/95 backdrop-blur-sm">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => {
                    const canSort = header.column.getCanSort();
                    const sortDir = header.column.getIsSorted();
                    return (
                      <th
                        key={header.id}
                        className="whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                      >
                        {header.isPlaceholder ? null : canSort ? (
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className="inline-flex items-center gap-1 hover:text-foreground"
                          >
                            {flexRender(header.column.columnDef.header, header.getContext())}
                            {sortDir === 'asc' ? (
                              <ArrowUp className="h-3.5 w-3.5 text-ember" />
                            ) : sortDir === 'desc' ? (
                              <ArrowDown className="h-3.5 w-3.5 text-ember" />
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-50" />
                            )}
                          </button>
                        ) : (
                          flexRender(header.column.columnDef.header, header.getContext())
                        )}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-border/70">
              {rows.map((row, idx) => (
                <m.tr
                  key={row.id}
                  initial={staggerOnce && idx < 8 ? { opacity: 0, y: 6 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16, delay: staggerOnce ? staggerItemDelay(idx) : 0, ease: ORNIX_EASE }}
                  tabIndex={onRowClick ? 0 : undefined}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onRowClick(row.original);
                          }
                        }
                      : undefined
                  }
                  className={cn(
                    'transition-colors hover:bg-slate-50/90',
                    onRowClick && 'cursor-pointer',
                  )}
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3 align-middle text-foreground">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </m.tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Mobile Cards */}
      <div className="space-y-3 md:hidden">
        {rows.map((row, idx) => (
          <m.div
            key={row.id}
            initial={staggerOnce && idx < 8 ? { opacity: 0, y: 6 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, delay: staggerOnce ? staggerItemDelay(idx) : 0, ease: ORNIX_EASE }}
            tabIndex={onRowClick ? 0 : undefined}
            onClick={onRowClick ? () => onRowClick(row.original) : undefined}
            onKeyDown={
              onRowClick
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onRowClick(row.original);
                    }
                  }
                : undefined
            }
            className={cn(onRowClick && 'cursor-pointer')}
          >
            {renderMobileCard ? (
              renderMobileCard(row.original)
            ) : (
              <Card className="p-4 space-y-2">
                {row.getVisibleCells().map((cell) => {
                  const header = cell.column.columnDef.header;
                  const label = typeof header === 'string' ? header : '';
                  return (
                    <div key={cell.id} className="flex items-start justify-between gap-3 text-sm">
                      {label && (
                        <span className="shrink-0 text-xs font-medium text-muted-foreground">
                          {label}
                        </span>
                      )}
                      <div className="text-right">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </div>
                    </div>
                  );
                })}
              </Card>
            )}
          </m.div>
        ))}
      </div>

      {/* Pagination */}
      {pageCount > 1 && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
          <span>
            Showing page {currentPage} of {pageCount} (
            {serverPagination ? serverPagination.totalCount : data.length} total)
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

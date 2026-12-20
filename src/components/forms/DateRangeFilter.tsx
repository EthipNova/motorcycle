import { Calendar } from 'lucide-react';
import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek } from 'date-fns';
import { formatAddisAbabaDateISO } from '@/lib/format';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { DatePeriodFilter } from '@/lib/finance';

export type DatePreset = 'today' | 'week' | 'month' | 'year' | 'all' | 'custom';

export const INVALID_DATE_RANGE_MESSAGE =
  'Choose a start date that is on or before the end date';

export const MAX_RANGE_TWO_YEARS_MESSAGE = 'Date range cannot exceed two years.';

/** Resolves preset bounds using Africa/Addis_Ababa local calendar dates (YYYY-MM-DD). */
export function resolvePresetDates(preset: DatePreset): DatePeriodFilter {
  const todayStr = formatAddisAbabaDateISO();
  const parsedToday = parseISO(todayStr);

  if (preset === 'today') {
    return { startDate: todayStr, endDate: todayStr };
  }
  if (preset === 'week') {
    const monday = startOfWeek(parsedToday, { weekStartsOn: 1 });
    return {
      startDate: format(monday, 'yyyy-MM-dd'),
      endDate: todayStr,
    };
  }
  if (preset === 'month') {
    return {
      startDate: `${todayStr.slice(0, 7)}-01`,
      endDate: todayStr,
    };
  }
  if (preset === 'year') {
    return {
      startDate: `${todayStr.slice(0, 4)}-01-01`,
      endDate: todayStr,
    };
  }
  return {};
}

/** Validates a YYYY-MM-DD date range. Returns a friendly error message or null when valid. */
export function validateDateRange(
  startDate?: string,
  endDate?: string,
  options?: { maxDays?: number; requireBoth?: boolean },
): string | null {
  const from = startDate?.trim() ?? '';
  const to = endDate?.trim() ?? '';

  if (options?.requireBoth && (!from || !to)) {
    return 'Select both start and end dates.';
  }
  if (from && to && from > to) {
    return INVALID_DATE_RANGE_MESSAGE;
  }
  if (from && to && options?.maxDays) {
    const span = differenceInCalendarDays(parseISO(to), parseISO(from));
    if (Number.isFinite(span) && span > options.maxDays) {
      return MAX_RANGE_TWO_YEARS_MESSAGE;
    }
  }
  return null;
}

/** Fills every calendar day in [from, to] (capped safely to <= 740 days). */
export function enumerateDateRangeISO(from: string, to: string, maxDays = 740): string[] {
  const start = parseISO(from);
  const end = parseISO(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || from > to) {
    return [];
  }
  const span = Math.min(maxDays, Math.max(0, differenceInCalendarDays(end, start)));
  const dates: string[] = [];
  for (let i = 0; i <= span; i += 1) {
    dates.push(format(addDays(start, i), 'yyyy-MM-dd'));
  }
  return dates;
}

interface DateRangeFilterProps {
  preset: DatePreset;
  startDate?: string;
  endDate?: string;
  onChange: (next: { preset: DatePreset; startDate?: string; endDate?: string }) => void;
  showYear?: boolean;
  hideAllTime?: boolean;
  error?: string | null;
  maxDays?: number;
  className?: string;
}

const ALL_PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'year', label: 'This year' },
  { id: 'all', label: 'All time' },
  { id: 'custom', label: 'Custom' },
];

export function DateRangeFilter({
  preset,
  startDate,
  endDate,
  onChange,
  showYear = false,
  hideAllTime = false,
  error,
  maxDays,
  className,
}: DateRangeFilterProps) {
  const presets = ALL_PRESETS.filter((p) => {
    if (p.id === 'year' && !showYear) return false;
    if (p.id === 'all' && hideAllTime) return false;
    return true;
  });

  const computedError =
    error !== undefined ? error : validateDateRange(startDate, endDate, { maxDays });

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-input border border-border bg-card p-1 shadow-sm">
          <Calendar className="ml-2 mr-1 hidden h-4 w-4 text-muted-foreground sm:inline" />
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                if (p.id === 'custom') {
                  const monthDates = resolvePresetDates('month');
                  onChange({
                    preset: 'custom',
                    startDate: startDate || monthDates.startDate,
                    endDate: endDate || monthDates.endDate,
                  });
                } else {
                  const resolved = resolvePresetDates(p.id);
                  onChange({ preset: p.id, ...resolved });
                }
              }}
              className={cn(
                'min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors sm:px-3',
                preset === p.id
                  ? 'bg-graphite-900 text-white'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Input
              type="date"
              aria-label="Start date"
              aria-invalid={Boolean(computedError)}
              value={startDate ?? ''}
              onChange={(e) =>
                onChange({ preset: 'custom', startDate: e.target.value, endDate })
              }
              className="h-9 min-w-[135px] flex-1 text-xs sm:w-auto sm:flex-none"
            />
            <span className="text-xs text-muted-foreground">to</span>
            <Input
              type="date"
              aria-label="End date"
              aria-invalid={Boolean(computedError)}
              value={endDate ?? ''}
              onChange={(e) =>
                onChange({ preset: 'custom', startDate, endDate: e.target.value })
              }
              className="h-9 min-w-[135px] flex-1 text-xs sm:w-auto sm:flex-none"
            />
          </div>
        )}
      </div>

      {computedError && (
        <p role="alert" className="text-xs font-medium text-danger">
          {computedError}
        </p>
      )}
    </div>
  );
}

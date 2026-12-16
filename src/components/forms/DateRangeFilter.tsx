import { startOfMonth, startOfToday, startOfWeek, format } from 'date-fns';
import { Calendar } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { DatePeriodFilter } from '@/lib/finance';

export type DatePreset = 'today' | 'week' | 'month' | 'all' | 'custom';

export function resolvePresetDates(preset: DatePreset): DatePeriodFilter {
  const now = new Date();
  const todayStr = format(startOfToday(), 'yyyy-MM-dd');
  if (preset === 'today') {
    return { startDate: todayStr, endDate: todayStr };
  }
  if (preset === 'week') {
    return {
      startDate: format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
      endDate: todayStr,
    };
  }
  if (preset === 'month') {
    return {
      startDate: format(startOfMonth(now), 'yyyy-MM-dd'),
      endDate: todayStr,
    };
  }
  return {};
}

interface DateRangeFilterProps {
  preset: DatePreset;
  startDate?: string;
  endDate?: string;
  onChange: (next: { preset: DatePreset; startDate?: string; endDate?: string }) => void;
  className?: string;
}

const PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'all', label: 'All time' },
  { id: 'custom', label: 'Custom' },
];

export function DateRangeFilter({
  preset,
  startDate,
  endDate,
  onChange,
  className,
}: DateRangeFilterProps) {
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <div className="inline-flex flex-wrap items-center gap-1 rounded-input border border-border bg-card p-1 shadow-sm">
        <Calendar className="ml-2 mr-1 hidden h-4 w-4 text-muted-foreground sm:inline" />
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              if (p.id === 'custom') {
                const monthDates = resolvePresetDates('month');
                onChange({
                  preset: 'custom',
                  startDate: startDate ?? monthDates.startDate,
                  endDate: endDate ?? monthDates.endDate,
                });
              } else {
                const resolved = resolvePresetDates(p.id);
                onChange({ preset: p.id, ...resolved });
              }
            }}
            className={cn(
              'min-h-[34px] rounded-md px-3 py-1 text-xs font-medium transition-colors',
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
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            aria-label="Start date"
            value={startDate ?? ''}
            onChange={(e) =>
              onChange({ preset: 'custom', startDate: e.target.value, endDate })
            }
            className="h-9 w-auto text-xs"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <Input
            type="date"
            aria-label="End date"
            value={endDate ?? ''}
            onChange={(e) =>
              onChange({ preset: 'custom', startDate, endDate: e.target.value })
            }
            className="h-9 w-auto text-xs"
          />
        </div>
      )}
    </div>
  );
}

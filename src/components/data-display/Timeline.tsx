import { ArrowRight, Clock } from 'lucide-react';
import { formatDateTime } from '@/lib/format';
import { StatusBadge } from '@/components/common/StatusBadge';
import type { MotorcycleEvent } from '@/types';

interface TimelineProps {
  events: MotorcycleEvent[];
}

export function Timeline({ events }: TimelineProps) {
  if (events.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No lifecycle events recorded yet.
      </p>
    );
  }

  return (
    <ol className="relative ml-3 space-y-5 border-l-2 border-border pl-6">
      {events.map((evt) => (
        <li key={evt.id} className="relative">
          <span className="absolute -left-[31px] top-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-ember bg-card" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {evt.from_status ? (
                <>
                  <StatusBadge status={evt.from_status} />
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                </>
              ) : (
                <span className="text-xs font-medium text-muted-foreground">Created as</span>
              )}
              <StatusBadge status={evt.to_status} />
            </div>
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="h-3 w-3" />
              {formatDateTime(evt.created_at)}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-foreground">
            {evt.note || `Transitioned to ${evt.to_status}`}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            By <span className="font-medium text-foreground">{evt.changed_by_name}</span>
          </p>
        </li>
      ))}
    </ol>
  );
}

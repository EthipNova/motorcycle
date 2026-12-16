import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface WizardStep {
  id: string;
  label: string;
}

interface WizardStepperProps {
  steps: WizardStep[];
  currentStepIndex: number;
  onStepClick?: (index: number) => void;
}

export function WizardStepper({
  steps,
  currentStepIndex,
  onStepClick,
}: WizardStepperProps) {
  return (
    <nav aria-label="Sale steps" className="w-full overflow-x-auto pb-1">
      <ol className="flex min-w-max items-center gap-2 sm:gap-3">
        {steps.map((step, idx) => {
          const isCompleted = idx < currentStepIndex;
          const isActive = idx === currentStepIndex;
          const canJump = Boolean(onStepClick && idx < currentStepIndex);

          return (
            <li key={step.id} className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canJump}
                onClick={() => canJump && onStepClick?.(idx)}
                className={cn(
                  'flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                  isActive && 'border-ember bg-ember-tint text-ember',
                  isCompleted &&
                    'border-success/30 bg-success-tint text-success hover:bg-success/15',
                  !isActive &&
                    !isCompleted &&
                    'border-border bg-card text-muted-foreground',
                  !canJump && 'cursor-default',
                )}
              >
                <span
                  className={cn(
                    'flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold',
                    isActive && 'bg-ember text-white',
                    isCompleted && 'bg-success text-white',
                    !isActive && !isCompleted && 'bg-muted text-muted-foreground',
                  )}
                >
                  {isCompleted ? <Check className="h-3 w-3" /> : idx + 1}
                </span>
                <span>{step.label}</span>
              </button>
              {idx < steps.length - 1 && (
                <div className="h-[1px] w-4 bg-border sm:w-6" aria-hidden="true" />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

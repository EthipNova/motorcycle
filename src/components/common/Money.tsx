import { Info } from 'lucide-react';
import { strings } from '@/config/strings';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export type FormulaKey = keyof typeof strings.formulas;

interface MoneyProps {
  amount: number;
  compact?: boolean;
  showSign?: boolean;
  formulaKey?: FormulaKey;
  formulaText?: string;
  highlightRefund?: boolean;
  className?: string;
}

export function Money({
  amount,
  compact = false,
  showSign = false,
  formulaKey,
  formulaText,
  highlightRefund = false,
  className,
}: MoneyProps) {
  const isNegative = amount < 0;
  const tooltipCopy = formulaText ?? (formulaKey ? strings.formulas[formulaKey] : undefined);

  return (
    <span className={cn('inline-flex items-center gap-1.5 tabular-nums', className)}>
      <span
        className={cn(
          isNegative && highlightRefund ? 'font-semibold text-danger' : '',
        )}
      >
        {formatMoney(amount, { compact, showSign })}
      </span>
      {tooltipCopy && (
        <Tooltip delayDuration={120}>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label="Calculation formula"
              className="inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent>{tooltipCopy}</TooltipContent>
        </Tooltip>
      )}
    </span>
  );
}

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-graphite-800 text-white',
        ember: 'border-ember/25 bg-ember-tint text-[#C23D12]',
        success: 'border-success/25 bg-success-tint text-[#14724D]',
        warning: 'border-warning/30 bg-warning-tint text-[#925E03]',
        danger: 'border-danger/20 bg-danger-tint text-danger',
        info: 'border-info/20 bg-info-tint text-info',
        slate: 'border-slate-200 bg-slate-100 text-slate-700',
        purple: 'border-purple-200 bg-purple-50 text-purple-700',
        outline: 'border-border bg-transparent text-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

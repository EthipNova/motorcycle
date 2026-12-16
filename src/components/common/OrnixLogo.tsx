import { cn } from '@/lib/utils';

interface OrnixLogoProps {
  variant?: 'light' | 'dark';
  collapsed?: boolean;
  className?: string;
}

export function OrnixLogo({
  variant = 'dark',
  collapsed = false,
  className,
}: OrnixLogoProps) {
  const textColor = variant === 'light' ? 'text-white' : 'text-graphite-900';
  const subColor = variant === 'light' ? 'text-slate-400' : 'text-muted-foreground';

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="36" height="36" rx="9" fill="#0E1116" />
        <path
          d="M18 7L27.5 12.5V23.5L18 29L8.5 23.5V12.5L18 7Z"
          stroke="#2E3644"
          strokeWidth="1.5"
        />
        <circle cx="18" cy="18" r="5.5" stroke="#F25C2A" strokeWidth="2.6" />
        <path d="M18 8.5V12.5M18 23.5V27.5M26 13.5L22.5 15.5M13.5 20.5L10 22.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      {!collapsed && (
        <div className="flex flex-col leading-none">
          <span className={cn('font-heading text-base font-bold tracking-wider', textColor)}>
            ORNIX
          </span>
          <span className={cn('text-[10px] font-medium uppercase tracking-[0.18em]', subColor)}>
            Motors
          </span>
        </div>
      )}
    </div>
  );
}

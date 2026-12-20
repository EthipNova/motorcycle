import { appConfig } from '@/config/app';
import { cn } from '@/lib/utils';

export interface LogoProps {
  /** `full` renders icon + wordmark lockup; `icon` renders the square monogram mark only. */
  variant?: 'full' | 'icon';
  /** `light` targets light backgrounds (Graphite text); `dark` targets dark backgrounds (white text). */
  tone?: 'light' | 'dark';
  className?: string;
}

export function Logo({
  variant = 'full',
  tone = 'light',
  className,
}: LogoProps) {
  const isDarkBg = tone === 'dark';
  const primaryText = isDarkBg ? 'text-white' : 'text-graphite-900';
  const secondaryText = isDarkBg ? 'text-slate-300' : 'text-muted-foreground';

  return (
    <span
      className={cn('inline-flex items-center gap-2.5 select-none', className)}
      aria-label={appConfig.brand.name}
    >
      <svg
        width="32"
        height="32"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="64" height="64" rx="14" fill="#0E1116" />
        {isDarkBg && (
          <rect x="1" y="1" width="62" height="62" rx="13" stroke="#2D3646" strokeWidth="2" />
        )}
        <path
          d="M47 43.5A18 18 0 1 1 48.5 23"
          stroke="#F25C2A"
          strokeWidth="5.5"
          strokeLinecap="round"
        />
        <path
          d="M20 46L33.5 16H41L50 46H42.2L40.3 39.2H29.4L26.9 46H20Z"
          fill="#FFFFFF"
        />
        <path d="M31.6 33.2H38.6L36.2 24.4L31.6 33.2Z" fill="#0E1116" />
        <path d="M12 36H25" stroke="#F25C2A" strokeWidth="4" strokeLinecap="round" />
      </svg>

      {variant === 'full' && (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              'font-heading text-base font-extrabold tracking-[0.08em]',
              primaryText,
            )}
          >
            {appConfig.brand.wordmarkTop}
          </span>
          <span
            className={cn(
              'text-[10px] font-semibold uppercase tracking-[0.2em]',
              secondaryText,
            )}
          >
            {appConfig.brand.wordmarkBottom}
          </span>
        </span>
      )}
    </span>
  );
}

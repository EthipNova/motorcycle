import { isStoragePhotoPath } from '@/lib/imageUpload';
import { getBikePhotoPublicUrl } from '@/services/supabase/photosService';
import { cn } from '@/lib/utils';
import type { BikeBodyType } from '@/types';

const COLOR_HEX_MAP: Record<string, { primary: string; shade: string }> = {
  'ember orange': { primary: '#F25C2A', shade: '#C44218' },
  'crimson red': { primary: '#D6403B', shade: '#9C2824' },
  'matte graphite': { primary: '#3A4352', shade: '#1F242E' },
  'pearl white': { primary: '#E9EEF5', shade: '#C5CFDF' },
  'midnight blue': { primary: '#2554B8', shade: '#193B87' },
  'forest green': { primary: '#1F9D6B', shade: '#146F4B' },
  'desert sand': { primary: '#C99B58', shade: '#9E7437' },
  'silver metallic': { primary: '#9AA6B8', shade: '#6F7C91' },
};

function resolveColor(colorName: string): { primary: string; shade: string } {
  const key = colorName.trim().toLowerCase();
  return COLOR_HEX_MAP[key] ?? { primary: '#F25C2A', shade: '#C44218' };
}

function parsePhotoToken(src?: string, fallbackBody: BikeBodyType = 'sport', fallbackColor = 'Ember Orange') {
  if (!src) return { isCustomUrl: false, body: fallbackBody, color: fallbackColor, angle: 'side' as const };
  if (isStoragePhotoPath(src)) {
    try {
      return {
        isCustomUrl: true,
        url: getBikePhotoPublicUrl(src),
        body: fallbackBody,
        color: fallbackColor,
        angle: 'side' as const,
      };
    } catch {
      return { isCustomUrl: false, body: fallbackBody, color: fallbackColor, angle: 'side' as const };
    }
  }
  if (
    src.startsWith('data:') ||
    src.startsWith('blob:') ||
    src.startsWith('http') ||
    src.startsWith('/')
  ) {
    return { isCustomUrl: true, url: src, body: fallbackBody, color: fallbackColor, angle: 'side' as const };
  }
  if (src.startsWith('bike:')) {
    const [, body, color, angle] = src.split(':');
    return {
      isCustomUrl: false,
      body: (body as BikeBodyType) || fallbackBody,
      color: color || fallbackColor,
      angle: (angle as 'side' | 'front' | 'rear') || 'side',
    };
  }
  return { isCustomUrl: false, body: fallbackBody, color: fallbackColor, angle: 'side' as const };
}

interface BikeIllustrationProps {
  photo?: string;
  bodyType?: BikeBodyType;
  color?: string;
  alt?: string;
  className?: string;
  darkBg?: boolean;
}

export function BikeIllustration({
  photo,
  bodyType = 'sport',
  color = 'Ember Orange',
  alt = 'Motorcycle preview',
  className,
  darkBg = false,
}: BikeIllustrationProps) {
  const parsed = parsePhotoToken(photo, bodyType, color);

  if (parsed.isCustomUrl && parsed.url) {
    return (
      <img
        src={parsed.url}
        alt={alt}
        loading="lazy"
        className={cn('h-full w-full object-cover', className)}
      />
    );
  }

  const palette = resolveColor(parsed.color);
  const bgGradient = darkBg
    ? 'from-graphite-900 via-graphite-800 to-graphite-900'
    : 'from-slate-100 via-slate-50 to-slate-200/70';

  if (parsed.angle === 'front') {
    return (
      <div className={cn('relative flex items-center justify-center overflow-hidden bg-gradient-to-br', bgGradient, className)}>
        <svg viewBox="0 0 320 200" className="h-full w-full max-h-full" role="img" aria-label={alt}>
          <ellipse cx="160" cy="176" rx="68" ry="10" fill={darkBg ? 'rgba(0,0,0,0.45)' : 'rgba(14,17,22,0.12)'} />
          {/* Fork & front wheel */}
          <rect x="148" y="96" width="24" height="78" rx="12" fill="#171B22" />
          <rect x="155" y="102" width="10" height="64" rx="5" fill="#2A313D" />
          <path d="M132 54 L144 128 M188 54 L176 128" stroke="#647084" strokeWidth="6" strokeLinecap="round" />
          {/* Handlebars & mirrors */}
          <path d="M98 54 L132 58 M222 54 L188 58" stroke="#232933" strokeWidth="6" strokeLinecap="round" />
          <rect x="86" y="42" width="18" height="10" rx="4" fill="#171B22" />
          <rect x="216" y="42" width="18" height="10" rx="4" fill="#171B22" />
          {/* Fairing & headlight */}
          <path d="M126 62 Q160 44 194 62 L184 108 Q160 116 136 108 Z" fill={palette.primary} />
          <path d="M136 74 L184 74 L176 96 L144 96 Z" fill="#0E1116" />
          <path d="M142 80 L156 86 L144 90 Z" fill="#FFFFFF" opacity="0.95" />
          <path d="M178 80 L164 86 L176 90 Z" fill="#FFFFFF" opacity="0.95" />
          <path d="M148 48 Q160 32 172 48" fill="none" stroke="#94A3B8" strokeWidth="4" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  if (parsed.angle === 'rear') {
    return (
      <div className={cn('relative flex items-center justify-center overflow-hidden bg-gradient-to-br', bgGradient, className)}>
        <svg viewBox="0 0 320 200" className="h-full w-full max-h-full" role="img" aria-label={alt}>
          <ellipse cx="160" cy="176" rx="72" ry="10" fill={darkBg ? 'rgba(0,0,0,0.45)' : 'rgba(14,17,22,0.12)'} />
          {/* Wide rear tire */}
          <rect x="140" y="96" width="40" height="78" rx="18" fill="#171B22" />
          <rect x="148" y="102" width="24" height="66" rx="12" fill="#232933" />
          {/* Exhaust & swingarm */}
          <rect x="184" y="122" width="14" height="28" rx="5" fill="#475569" />
          <circle cx="191" cy="144" r="4" fill="#0E1116" />
          {/* Tail cowl & LED tail light */}
          <path d="M124 68 L196 68 L182 96 L138 96 Z" fill={palette.primary} />
          <path d="M136 78 L184 78 L178 86 L142 86 Z" fill="#F25C2A" />
          <path d="M140 80 L180 80" stroke="#FFF0EA" strokeWidth="2.5" strokeLinecap="round" />
          {/* Grab rails / handlebars */}
          <path d="M110 56 L136 66 M210 56 L184 66" stroke="#334155" strokeWidth="5" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  // Side silhouette tuned by body type
  const seatY = parsed.body === 'cruiser' ? 98 : parsed.body === 'adventure' ? 76 : 86;
  const tankTop = parsed.body === 'cruiser' ? 84 : parsed.body === 'adventure' ? 66 : 72;

  return (
    <div className={cn('relative flex items-center justify-center overflow-hidden bg-gradient-to-br', bgGradient, className)}>
      <svg viewBox="0 0 360 210" className="h-full w-full max-h-full" role="img" aria-label={alt}>
        <ellipse cx="180" cy="176" rx="126" ry="11" fill={darkBg ? 'rgba(0,0,0,0.45)' : 'rgba(14,17,22,0.12)'} />

        {/* Rear & Front Wheels */}
        {[
          { cx: 92, cy: 136 },
          { cx: 266, cy: 136 },
        ].map((w, idx) => (
          <g key={idx}>
            <circle cx={w.cx} cy={w.cy} r="36" fill="#171B22" />
            <circle cx={w.cx} cy={w.cy} r="24" fill="#2B3240" />
            <circle cx={w.cx} cy={w.cy} r="19" fill={darkBg ? '#111622' : '#E2E8F0'} />
            <circle cx={w.cx} cy={w.cy} r="7" fill="#64748B" />
            <path
              d={`M${w.cx - 17} ${w.cy} H${w.cx + 17} M${w.cx} ${w.cy - 17} V${w.cx === 92 ? w.cy + 17 : w.cy + 17}`}
              stroke="#475569"
              strokeWidth="2.5"
            />
          </g>
        ))}

        {/* Exhaust */}
        <path
          d="M150 138 L94 130 L82 120 L152 128 Z"
          fill="#64748B"
        />
        <rect x="74" y="114" width="26" height="12" rx="4" transform="rotate(-12 74 114)" fill="#334155" />

        {/* Swingarm & Engine Block */}
        <path d="M92 136 L166 132 L176 112 L134 112 Z" fill="#232933" />
        <rect x="148" y="96" width="52" height="40" rx="8" fill="#171B22" />
        <rect x="158" y="104" width="32" height="22" rx="4" fill="#334155" />
        <circle cx="176" cy="120" r="8" fill="#475569" />

        {/* Front Fork */}
        <path d="M226 58 L266 136" stroke="#94A3B8" strokeWidth="7" strokeLinecap="round" />
        <path d="M220 62 L258 134" stroke="#475569" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M236 102 Q268 96 286 114" fill="none" stroke={palette.shade} strokeWidth="7" strokeLinecap="round" />

        {/* Frame & Seat */}
        <path
          d={`M80 ${seatY - 12} L136 ${seatY} L172 ${seatY} L162 110 L118 110 Z`}
          fill="#171B22"
        />

        {/* Painted Tank & Fairing */}
        {parsed.body === 'sport' ? (
          <path
            d="M164 84 Q194 60 232 76 L248 98 L212 124 L172 114 Z"
            fill={palette.primary}
          />
        ) : parsed.body === 'adventure' ? (
          <path
            d="M160 80 Q192 56 238 68 L262 84 L222 104 L174 104 Z"
            fill={palette.primary}
          />
        ) : (
          <path
            d={`M162 ${seatY} Q188 ${tankTop - 8} 226 ${tankTop + 6} L218 102 L172 104 Z`}
            fill={palette.primary}
          />
        )}

        {/* Tail Cowl */}
        <path
          d={`M76 ${seatY - 14} L134 ${seatY - 2} L124 ${seatY + 10} L84 ${seatY - 2} Z`}
          fill={palette.shade}
        />

        {/* Windscreen & Headlight */}
        {parsed.body !== 'cruiser' && (
          <path d="M228 66 L244 46 L252 64 Z" fill="#94A3B8" opacity="0.65" />
        )}
        <path d="M242 74 L260 82 L248 92 Z" fill="#FFFFFF" opacity="0.92" />

        {/* Handlebar */}
        <path d="M214 54 L232 62" stroke="#1E293B" strokeWidth="6" strokeLinecap="round" />
      </svg>
    </div>
  );
}

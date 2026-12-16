import { format, parseISO, differenceInDays } from 'date-fns';
import { appConfig } from '@/config/app';

export function minorToMajor(minorUnits: number): number {
  return minorUnits / appConfig.currencyMinorFactor;
}

export function majorToMinor(majorAmount: number): number {
  return Math.round(majorAmount * appConfig.currencyMinorFactor);
}

export function formatMoney(minorUnits: number, opts?: { compact?: boolean; showSign?: boolean }): string {
  const major = minorToMajor(minorUnits);
  const absMajor = Math.abs(major);
  const formattedNumber = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: absMajor % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
    notation: opts?.compact ? 'compact' : 'standard',
  }).format(absMajor);

  const prefix =
    minorUnits < 0 ? '-' : opts?.showSign && minorUnits > 0 ? '+' : '';

  return `${prefix}${appConfig.currency} ${formattedNumber}`;
}

export function formatDate(isoOrDate?: string | null): string {
  if (!isoOrDate) return '—';
  try {
    const parsed = parseISO(isoOrDate);
    if (Number.isNaN(parsed.getTime())) return isoOrDate;
    return format(parsed, 'MMM d, yyyy');
  } catch {
    return isoOrDate;
  }
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  try {
    const parsed = parseISO(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return format(parsed, 'MMM d, yyyy · HH:mm');
  } catch {
    return iso;
  }
}

export function daysSince(iso?: string | null, referenceDate = new Date()): number {
  if (!iso) return 0;
  const parsed = parseISO(iso);
  if (Number.isNaN(parsed.getTime())) return 0;
  return Math.max(0, differenceInDays(referenceDate, parsed));
}

/** Normalizes Ethiopian phone numbers (+2519... or 09... or 011...) for comparison & validation */
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+251')) {
    return digits;
  }
  if (digits.startsWith('251')) {
    return `+${digits}`;
  }
  if (digits.startsWith('0') && digits.length >= 10) {
    return `+251${digits.slice(1)}`;
  }
  return digits;
}

export function isValidEthiopianPhone(phone: string): boolean {
  const normalized = normalizePhone(phone);
  return /^\+251[19]\d{8}$/.test(normalized);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

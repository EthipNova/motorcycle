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

/** Returns current calendar date (YYYY-MM-DD) in Africa/Addis_Ababa timezone (UTC+3). */
export function formatAddisAbabaDateISO(date = new Date()): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Addis_Ababa',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback below
  }
  const shifted = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

/** Converts a YYYY-MM-DD payment date into a non-future ISO timestamp in Africa/Addis_Ababa. */
export function toAddisAbabaPaidAtISO(dateStr?: string): string {
  const today = formatAddisAbabaDateISO();
  if (!dateStr || dateStr.trim() === '' || dateStr.trim() === today) {
    return new Date().toISOString();
  }
  return `${dateStr.trim()}T12:00:00+03:00`;
}

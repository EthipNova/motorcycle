import { formatMoney } from '@/lib/format';
import { ServiceError } from '@/services/mock/store';

export interface SupabaseErrorMappingOptions {
  /** Human-readable domain noun for fallback/permission/not-found messages, e.g. 'inventory', 'models', 'leads'. */
  domainLabel: string;
  /** Entity noun for not-found errors, e.g. 'Motorcycle', 'Model', 'Lead'. */
  recordLabel: string;
  /** Invoked when a 401 / PGRST301 / expired JWT error is observed. */
  onSessionExpired?: () => void;
  /** Optional form field to attach to 23505 unique constraint errors when hint is absent. */
  duplicateField?: string;
  /** Custom message for 23505 unique constraint errors. */
  duplicateMessage?: string;
  /** Custom messages keyed by PostgREST `hint` (e.g. `phone`, `national_id_no`). */
  duplicateMessagesByField?: Record<string, string>;
  /** Maps DB `hint` field names to frontend form field names (e.g. `national_id_no` -> `national_id_number`). */
  hintFieldMap?: Record<string, string>;
  /** Custom message for 23503 foreign-key violations. */
  foreignKeyMessage?: string;
  /** Fallback message if a 23514 rule message contains unsafe SQL/relation text. */
  validationFallback?: string;
  /** Label prefix when formatting `balance=<minor>` rule details (defaults to 'Remaining balance'). */
  balanceDetailLabel?: string;
  /** Label prefix when formatting `paid=<minor>` rule details (defaults to 'Maximum refundable'). */
  paidDetailLabel?: string;
  /** Optional custom message for 42501 permission denied errors. */
  permissionDeniedMessage?: string;
}

/**
 * Escapes LIKE wildcards (`\`, `%`, `_`) and strips PostgREST filter syntax
 * delimiters so user search input stays safe inside `.or(...)` `ilike` clauses.
 */
export function escapeIlikePattern(rawSearch: string): string {
  return rawSearch
    .trim()
    .replace(/\\/g, '\\\\')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_')
    .replace(/[(),]/g, ' ');
}

export function getPgErrorDetails(err: unknown): {
  code?: string;
  status?: number;
  message: string;
  hint?: string;
  detail?: string;
} {
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    return {
      code: typeof obj.code === 'string' ? obj.code : undefined,
      status: typeof obj.status === 'number' ? obj.status : undefined,
      message: typeof obj.message === 'string' ? obj.message : '',
      hint: typeof obj.hint === 'string' && obj.hint.trim() ? obj.hint.trim() : undefined,
      detail: typeof obj.detail === 'string' && obj.detail.trim() ? obj.detail.trim() : undefined,
    };
  }
  return { message: typeof err === 'string' ? err : '' };
}

export function sanitizeDbRuleMessage(
  rawMessage: string,
  fallback = 'Validation failed. Check your details and try again.',
): string {
  const firstLine = rawMessage.split('\n')[0]?.trim() ?? '';
  if (
    !firstLine ||
    /violates check constraint|new row for relation|relation\s+"|column\s+"|function\s+|syntax error|stack/i.test(
      firstLine,
    )
  ) {
    return fallback;
  }
  return firstLine;
}

/**
 * Maps Supabase / PostgREST / PostgreSQL errors to clean UI `ServiceError` instances
 * without exposing raw SQL, relation names, or stack traces.
 * Triggers `onSessionExpired` on `401` / `PGRST301` / expired JWT errors.
 */
export function mapSupabaseError(
  err: unknown,
  options: SupabaseErrorMappingOptions,
): ServiceError {
  if (err instanceof ServiceError) return err;

  const { code, status, message, hint, detail } = getPgErrorDetails(err);
  const normalizedHint = hint?.toLowerCase();
  const mappedHintField = normalizedHint
    ? options.hintFieldMap?.[normalizedHint] ?? normalizedHint
    : undefined;

  if (
    err instanceof TypeError ||
    /failed to fetch|network|load failed/i.test(message)
  ) {
    return new ServiceError(
      `Unable to reach the ${options.domainLabel} server. Check your connection and try again.`,
      503,
      'NETWORK',
    );
  }

  if (
    code === 'PGRST301' ||
    status === 401 ||
    /jwt expired|invalid jwt|jwt claim/i.test(message)
  ) {
    options.onSessionExpired?.();
    return new ServiceError(
      'Your session has expired. Please sign in again.',
      401,
      code ?? 'PGRST301',
    );
  }

  if (code === '42501' || status === 403) {
    return new ServiceError(
      options.permissionDeniedMessage ??
        `You do not have permission to perform this ${options.domainLabel} action.`,
      403,
      '42501',
    );
  }

  if (code === '23505') {
    const duplicateField = mappedHintField ?? options.duplicateField;
    const duplicateMessage =
      (normalizedHint && options.duplicateMessagesByField?.[normalizedHint]) ??
      (duplicateField && options.duplicateMessagesByField?.[duplicateField]) ??
      options.duplicateMessage ??
      `A ${options.recordLabel.toLowerCase()} with these details already exists.`;
    return new ServiceError(
      duplicateMessage,
      409,
      '23505',
      duplicateField,
    );
  }

  if (code === '22P02') {
    return new ServiceError(
      'Invalid value or identifier format. Check your entries and try again.',
      400,
      '22P02',
    );
  }

  if (code === '23514') {
    const baseMsg = sanitizeDbRuleMessage(
      message,
      options.validationFallback ??
        `Validation failed. Check your ${options.recordLabel.toLowerCase()} details and try again.`,
    );
    const balanceMatch = detail?.match(/balance=(\d+)/i);
    const paidMatch = detail?.match(/paid=(\d+)/i);
    const balanceLabel = options.balanceDetailLabel ?? 'Remaining balance';
    const paidLabel = options.paidDetailLabel ?? 'Maximum refundable';
    const detailSuffix =
      balanceMatch && Number.isFinite(Number(balanceMatch[1]))
        ? ` ${balanceLabel}: ${formatMoney(Number(balanceMatch[1]))}.`
        : paidMatch && Number.isFinite(Number(paidMatch[1]))
          ? ` ${paidLabel}: ${formatMoney(Number(paidMatch[1]))}.`
          : '';
    return new ServiceError(
      `${baseMsg}${detailSuffix}`,
      400,
      '23514',
      mappedHintField,
    );
  }

  if (code === '23503') {
    return new ServiceError(
      options.foreignKeyMessage ??
        `Selected reference for this ${options.recordLabel.toLowerCase()} is invalid.`,
      400,
      '23503',
    );
  }

  if (code === 'P0002' || code === 'PGRST116' || status === 404) {
    return new ServiceError(
      `${options.recordLabel} record not found.`,
      404,
      code ?? 'P0002',
    );
  }

  return new ServiceError(
    `Unable to complete the ${options.domainLabel} operation right now. Please try again.`,
    500,
    code,
  );
}

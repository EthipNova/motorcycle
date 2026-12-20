import { formatAddisAbabaDateISO, normalizePhone } from '@/lib/format';
import { getPasswordValidationError } from '@/lib/password';
import { ServiceError } from '@/services/mock/store';
import type {
  AuditLog,
  AuditLogFiltersDTO,
  CashReportDTO,
  ExpenseCategory,
  ExpenseEnrichedDTO,
  ExpensesReportDTO,
  ExpenseSummaryDTO,
  PayablesReportDTO,
  ProfitReportDTO,
  ReceivablesReportDTO,
  ReportKey,
  ReportsAccessDTO,
  SafeUser,
  SalesReportDTO,
  StockReportDTO,
  UserRole,
} from '@/types';
import { mapSupabaseError } from './errors';
import { fromDbPaymentMethod } from './salesMapper';

export const USER_ADMIN_SERVICE_UNAVAILABLE =
  'The user administration service is not available. Please try again or contact the administrator.';

export const REPORT_UNAVAILABLE_FOR_ROLE =
  'This report is not available for your role.';

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuidString(value: string): boolean {
  return UUID_PATTERN.test(value.trim());
}

/* =====================================================================
 * Expenses Mappers & Builders
 * ===================================================================== */

export type DbExpenseCategory =
  | 'rent'
  | 'salaries'
  | 'utilities'
  | 'transport'
  | 'marketing'
  | 'maintenance'
  | 'licenses_taxes'
  | 'other';

const DB_TO_UI_EXPENSE_CATEGORY: Record<string, ExpenseCategory> = {
  rent: 'Rent',
  salaries: 'Salaries',
  utilities: 'Utilities',
  transport: 'Transport',
  marketing: 'Marketing',
  maintenance: 'Maintenance',
  licenses_taxes: 'Licenses and Taxes',
  other: 'Other',
};

const UI_TO_DB_EXPENSE_CATEGORY: Record<ExpenseCategory, DbExpenseCategory> = {
  Rent: 'rent',
  Salaries: 'salaries',
  Utilities: 'utilities',
  Transport: 'transport',
  Marketing: 'marketing',
  Maintenance: 'maintenance',
  'Licenses and Taxes': 'licenses_taxes',
  Other: 'other',
};

export function fromDbExpenseCategory(raw: string | null | undefined): ExpenseCategory {
  if (!raw) return 'Other';
  return DB_TO_UI_EXPENSE_CATEGORY[raw.trim().toLowerCase()] ?? 'Other';
}

export function toDbExpenseCategory(category: ExpenseCategory): DbExpenseCategory {
  return UI_TO_DB_EXPENSE_CATEGORY[category];
}

export interface DbExpenseAdminRow {
  id: string;
  category: string;
  amount: number;
  expense_date: string;
  note: string | null;
  recorded_by: string;
  recorded_by_name: string | null;
  is_voided: boolean;
  voided_at: string | null;
  voided_by_name: string | null;
  void_reason: string | null;
  created_at: string;
}

export function mapExpenseAdminRowToDTO(row: DbExpenseAdminRow): ExpenseEnrichedDTO {
  return {
    id: row.id,
    category: fromDbExpenseCategory(row.category),
    amount: row.amount,
    date: row.expense_date,
    note: row.note ?? '',
    recorded_by: row.recorded_by,
    recorded_by_name: row.recorded_by_name ?? 'Staff',
    status: row.is_voided ? 'Voided' : 'Active',
    ...(row.void_reason ? { void_reason: row.void_reason } : {}),
    ...(row.voided_by_name ? { voided_by_name: row.voided_by_name } : {}),
    ...(row.voided_at ? { voided_at: row.voided_at } : {}),
    created_at: row.created_at,
  };
}

export interface DbExpenseSummaryRaw {
  total?: number | null;
  count?: number | null;
  voided_count?: number | null;
  by_category?: { category: string; total?: number | null; count?: number | null }[] | null;
}

export function mapExpenseSummaryResponse(raw: unknown): ExpenseSummaryDTO {
  const data = (raw ?? {}) as DbExpenseSummaryRaw;
  return {
    total: Number(data.total ?? 0),
    count: Number(data.count ?? 0),
    voided_count: Number(data.voided_count ?? 0),
    by_category: Array.isArray(data.by_category)
      ? data.by_category.map((c) => ({
          category: fromDbExpenseCategory(c.category),
          total: Number(c.total ?? 0),
          count: Number(c.count ?? 0),
        }))
      : [],
  };
}

export function buildCreateExpenseRpcParams(input: {
  category: ExpenseCategory;
  amount: number;
  date: string;
  note?: string;
}): {
  p_category: DbExpenseCategory;
  p_amount: number;
  p_expense_date: string;
  p_note: string | null;
} {
  const amount = Math.round(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ServiceError('Amount must be greater than zero.', 400, '23514', 'amount');
  }
  const expenseDate = input.date.trim() || formatAddisAbabaDateISO();
  if (expenseDate > formatAddisAbabaDateISO()) {
    throw new ServiceError('Expense date cannot be in the future.', 400, '23514', 'expense_date');
  }
  const trimmedNote = input.note?.trim() ?? '';
  if (input.category === 'Other' && !trimmedNote) {
    throw new ServiceError(
      'A note is required when category is Other.',
      400,
      '23514',
      'note',
    );
  }
  return {
    p_category: toDbExpenseCategory(input.category),
    p_amount: amount,
    p_expense_date: expenseDate,
    p_note: trimmedNote || null,
  };
}

export function buildVoidExpenseRpcParams(
  id: string,
  reason: string,
): { p_id: string; p_reason: string } {
  const trimmed = reason.trim();
  if (!trimmed) {
    throw new ServiceError('Void reason is required.', 400, '23514', 'reason');
  }
  return { p_id: id, p_reason: trimmed };
}

/* =====================================================================
 * Reports Mappers
 * ===================================================================== */

const VALID_REPORT_KEYS = new Set<ReportKey>([
  'sales',
  'cash',
  'receivables',
  'payables',
  'expenses',
  'profit',
  'stock',
]);

const VALID_ROLES = new Set<UserRole>([
  'owner',
  'manager',
  'sales',
  'cashier',
  'storekeeper',
]);

function normalizeRole(raw: unknown): UserRole {
  if (typeof raw === 'string' && VALID_ROLES.has(raw.trim() as UserRole)) {
    return raw.trim() as UserRole;
  }
  return 'sales';
}

function nullableNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export function mapReportsAccessResponse(raw: unknown): ReportsAccessDTO {
  const data = (raw ?? {}) as Record<string, unknown>;
  const rawReports = Array.isArray(data.reports) ? data.reports : [];
  const reports = rawReports
    .map((r) => (typeof r === 'string' ? r.trim().toLowerCase() : ''))
    .filter((r): r is ReportKey => VALID_REPORT_KEYS.has(r as ReportKey));

  return {
    role: normalizeRole(data.role),
    reports,
    can_see_profit: Boolean(data.can_see_profit),
    can_see_inventory_value: Boolean(data.can_see_inventory_value),
  };
}

export function mapSalesReportResponse(raw: unknown): SalesReportDTO {
  const d = (raw ?? {}) as Record<string, unknown>;
  const t = (d.totals ?? {}) as Record<string, unknown>;
  return {
    totals: {
      bikes_sold: Number(t.bikes_sold ?? 0),
      revenue: Number(t.revenue ?? 0),
      discount_total: Number(t.discount_total ?? 0),
      cost_total: nullableNumber(t.cost_total),
      gross_profit: nullableNumber(t.gross_profit),
    },
    by_day: Array.isArray(d.by_day)
      ? d.by_day.map((r: Record<string, unknown>) => ({
          date: String(r.date ?? ''),
          bikes: Number(r.bikes ?? 0),
          revenue: Number(r.revenue ?? 0),
        }))
      : [],
    by_model: Array.isArray(d.by_model)
      ? d.by_model.map((r: Record<string, unknown>) => ({
          brand: String(r.brand ?? ''),
          model_name: String(r.model_name ?? ''),
          units: Number(r.units ?? 0),
          revenue: Number(r.revenue ?? 0),
          gross_profit: nullableNumber(r.gross_profit),
        }))
      : [],
    by_employee: Array.isArray(d.by_employee)
      ? d.by_employee.map((r: Record<string, unknown>) => ({
          sold_by: String(r.sold_by ?? ''),
          sold_by_name: String(r.sold_by_name ?? 'Staff'),
          units: Number(r.units ?? 0),
          revenue: Number(r.revenue ?? 0),
          gross_profit: nullableNumber(r.gross_profit),
        }))
      : [],
    rows: Array.isArray(d.rows)
      ? d.rows.map((r: Record<string, unknown>) => ({
          sale_id: String(r.sale_id ?? ''),
          sale_no: String(r.sale_no ?? ''),
          sold_on: String(r.sold_on ?? ''),
          customer_name: String(r.customer_name ?? ''),
          brand: String(r.brand ?? ''),
          model_name: String(r.model_name ?? ''),
          vin: String(r.vin ?? ''),
          sold_by_name: String(r.sold_by_name ?? 'Staff'),
          list_price: Number(r.list_price ?? 0),
          discount: Number(r.discount ?? 0),
          final_price: Number(r.final_price ?? 0),
          bike_cost: nullableNumber(r.bike_cost),
          gross_profit: nullableNumber(r.gross_profit),
        }))
      : [],
    rows_truncated: Boolean(d.rows_truncated),
  };
}

export function mapCashReportResponse(raw: unknown): CashReportDTO {
  const d = (raw ?? {}) as Record<string, unknown>;
  const t = (d.totals ?? {}) as Record<string, unknown>;
  return {
    totals: {
      received: Number(t.received ?? 0),
      refunds: Number(t.refunds ?? 0),
      cash_collected: Number(t.cash_collected ?? 0),
      payments_count: Number(t.payments_count ?? 0),
    },
    by_method: Array.isArray(d.by_method)
      ? d.by_method.map((r: Record<string, unknown>) => ({
          method: fromDbPaymentMethod(String(r.method ?? 'cash')),
          received: Number(r.received ?? 0),
          refunds: Number(r.refunds ?? 0),
          net: Number(r.net ?? 0),
        }))
      : [],
    by_day: Array.isArray(d.by_day)
      ? d.by_day.map((r: Record<string, unknown>) => ({
          date: String(r.date ?? ''),
          received: Number(r.received ?? 0),
          refunds: Number(r.refunds ?? 0),
          net: Number(r.net ?? 0),
        }))
      : [],
    rows: Array.isArray(d.rows)
      ? d.rows.map((r: Record<string, unknown>) => ({
          receipt_no: String(r.receipt_no ?? ''),
          paid_on: String(r.paid_on ?? ''),
          sale_no: String(r.sale_no ?? ''),
          customer_name: String(r.customer_name ?? ''),
          method: fromDbPaymentMethod(String(r.method ?? 'cash')),
          reference_no: typeof r.reference_no === 'string' ? r.reference_no : null,
          amount: Number(r.amount ?? 0),
          is_refund: Boolean(r.is_refund),
          received_by_name: String(r.received_by_name ?? 'Staff'),
        }))
      : [],
    rows_truncated: Boolean(d.rows_truncated),
  };
}

export function mapReceivablesReportResponse(raw: unknown): ReceivablesReportDTO {
  const d = (raw ?? {}) as Record<string, unknown>;
  const t = (d.totals ?? {}) as Record<string, unknown>;
  return {
    totals: {
      total_outstanding: Number(t.total_outstanding ?? 0),
      open_sales: Number(t.open_sales ?? 0),
      overdue_sales: Number(t.overdue_sales ?? 0),
      overdue_installments: Number(t.overdue_installments ?? 0),
    },
    rows: Array.isArray(d.rows)
      ? d.rows.map((r: Record<string, unknown>) => ({
          sale_id: String(r.sale_id ?? ''),
          sale_no: String(r.sale_no ?? ''),
          customer_name: String(r.customer_name ?? ''),
          customer_phone: typeof r.customer_phone === 'string' ? r.customer_phone : null,
          brand: String(r.brand ?? ''),
          model_name: String(r.model_name ?? ''),
          vin: String(r.vin ?? ''),
          final_price: Number(r.final_price ?? 0),
          paid: Number(r.paid ?? 0),
          balance: Number(r.balance ?? 0),
          status: String(r.status ?? ''),
          payment_plan: typeof r.payment_plan === 'string' ? r.payment_plan : null,
          discount_approval: String(r.discount_approval ?? 'none'),
          overdue_installments: Number(r.overdue_installments ?? 0),
          next_due_date: typeof r.next_due_date === 'string' ? r.next_due_date : null,
          created_on: String(r.created_on ?? ''),
        }))
      : [],
    rows_truncated: Boolean(d.rows_truncated),
  };
}

export function mapPayablesReportResponse(raw: unknown): PayablesReportDTO {
  const d = (raw ?? {}) as Record<string, unknown>;
  const t = (d.totals ?? {}) as Record<string, unknown>;
  return {
    totals: {
      total_payable: Number(t.total_payable ?? 0),
      open_orders: Number(t.open_orders ?? 0),
      suppliers: Number(t.suppliers ?? 0),
    },
    by_supplier: Array.isArray(d.by_supplier)
      ? d.by_supplier.map((r: Record<string, unknown>) => ({
          supplier_id: String(r.supplier_id ?? ''),
          supplier_name: String(r.supplier_name ?? 'Supplier'),
          balance: Number(r.balance ?? 0),
        }))
      : [],
    rows: Array.isArray(d.rows)
      ? d.rows.map((r: Record<string, unknown>) => ({
          po_id: String(r.po_id ?? ''),
          po_number: String(r.po_number ?? ''),
          supplier_name: String(r.supplier_name ?? 'Supplier'),
          order_date: String(r.order_date ?? ''),
          status: String(r.status ?? ''),
          total: Number(r.total ?? 0),
          paid: Number(r.paid ?? 0),
          balance: Number(r.balance ?? 0),
        }))
      : [],
    rows_truncated: Boolean(d.rows_truncated),
  };
}

export function mapExpensesReportResponse(raw: unknown): ExpensesReportDTO {
  const d = (raw ?? {}) as Record<string, unknown>;
  const t = (d.totals ?? {}) as Record<string, unknown>;
  return {
    totals: {
      total: Number(t.total ?? 0),
      count: Number(t.count ?? 0),
      voided_count: Number(t.voided_count ?? 0),
    },
    by_category: Array.isArray(d.by_category)
      ? d.by_category.map((r: Record<string, unknown>) => ({
          category: fromDbExpenseCategory(String(r.category ?? 'other')),
          total: Number(r.total ?? 0),
          count: Number(r.count ?? 0),
        }))
      : [],
    by_day: Array.isArray(d.by_day)
      ? d.by_day.map((r: Record<string, unknown>) => ({
          date: String(r.date ?? ''),
          total: Number(r.total ?? 0),
        }))
      : [],
    rows: Array.isArray(d.rows)
      ? d.rows.map((r: Record<string, unknown>) => ({
          id: String(r.id ?? ''),
          expense_date: String(r.expense_date ?? ''),
          category: fromDbExpenseCategory(String(r.category ?? 'other')),
          amount: Number(r.amount ?? 0),
          note: String(r.note ?? ''),
          recorded_by_name: String(r.recorded_by_name ?? 'Staff'),
        }))
      : [],
    rows_truncated: Boolean(d.rows_truncated),
  };
}

export function mapProfitReportResponse(raw: unknown): ProfitReportDTO {
  const d = (raw ?? {}) as Record<string, unknown>;
  const t = (d.totals ?? {}) as Record<string, unknown>;
  return {
    totals: {
      revenue: Number(t.revenue ?? 0),
      cost_of_bikes: Number(t.cost_of_bikes ?? 0),
      gross_profit: Number(t.gross_profit ?? 0),
      expenses: Number(t.expenses ?? 0),
      net_profit: Number(t.net_profit ?? 0),
    },
    by_day: Array.isArray(d.by_day)
      ? d.by_day.map((r: Record<string, unknown>) => ({
          date: String(r.date ?? ''),
          revenue: Number(r.revenue ?? 0),
          gross_profit: Number(r.gross_profit ?? 0),
          expenses: Number(r.expenses ?? 0),
          net_profit: Number(r.net_profit ?? 0),
        }))
      : [],
  };
}

export function mapStockReportResponse(raw: unknown): StockReportDTO {
  const d = (raw ?? {}) as Record<string, unknown>;
  const t = (d.totals ?? {}) as Record<string, unknown>;
  return {
    totals: {
      bikes: Number(t.bikes ?? 0),
      in_stock: Number(t.in_stock ?? 0),
      reserved: Number(t.reserved ?? 0),
      in_transit: Number(t.in_transit ?? 0),
      ordered: Number(t.ordered ?? 0),
      workshop: Number(t.workshop ?? 0),
      returned: Number(t.returned ?? 0),
      inventory_value: nullableNumber(t.inventory_value),
    },
    by_status: Array.isArray(d.by_status)
      ? d.by_status.map((r: Record<string, unknown>) => ({
          status: String(r.status ?? ''),
          count: Number(r.count ?? 0),
          value: nullableNumber(r.value),
        }))
      : [],
    by_location: Array.isArray(d.by_location)
      ? d.by_location.map((r: Record<string, unknown>) => ({
          location: String(r.location ?? 'Unassigned'),
          count: Number(r.count ?? 0),
        }))
      : [],
    aging: Array.isArray(d.aging)
      ? d.aging.map((r: Record<string, unknown>) => ({
          bucket: String(r.bucket ?? ''),
          count: Number(r.count ?? 0),
          value: nullableNumber(r.value),
        }))
      : [],
    rows: Array.isArray(d.rows)
      ? d.rows.map((r: Record<string, unknown>) => ({
          vin: String(r.vin ?? ''),
          brand: String(r.brand ?? ''),
          model_name: String(r.model_name ?? ''),
          color: String(r.color ?? ''),
          year: Number(r.year ?? 0),
          status: String(r.status ?? ''),
          location: String(r.location ?? ''),
          arrived_on: typeof r.arrived_on === 'string' ? r.arrived_on : null,
          days_in_stock: nullableNumber(r.days_in_stock),
          list_price: nullableNumber(r.list_price),
          cost: nullableNumber(r.cost),
        }))
      : [],
    rows_truncated: Boolean(d.rows_truncated),
  };
}

/* =====================================================================
 * Users Mappers, Edge Function Builders & Audit Helpers
 * ===================================================================== */

export interface DbUserAdminRow {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: string;
  is_active: boolean;
  deactivation_reason: string | null;
  created_at: string;
  updated_at: string | null;
}

export function mapUserAdminRowToSafeUser(row: DbUserAdminRow): SafeUser {
  return {
    id: row.id,
    name: row.full_name,
    email: row.email,
    username: row.email.split('@')[0] ?? '',
    phone: row.phone ?? '',
    role: normalizeRole(row.role),
    status: row.is_active ? 'active' : 'deactivated',
    ...(row.deactivation_reason ? { deactivation_reason: row.deactivation_reason } : {}),
    created_at: row.created_at,
  };
}

export function buildCreateUserEdgeBody(input: {
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  password: string;
}): {
  action: 'create';
  full_name: string;
  email: string;
  phone: string;
  role: UserRole;
  password: string;
} {
  const fullName = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const phone = normalizePhone(input.phone);
  if (!fullName) {
    throw new ServiceError('Full name is required.', 400, '23514', 'full_name');
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ServiceError('Enter a valid email address.', 400, '23514', 'email');
  }
  if (!phone) {
    throw new ServiceError('Phone number is required.', 400, '23514', 'phone');
  }
  const pwError = getPasswordValidationError(input.password);
  if (pwError) {
    throw new ServiceError(pwError, 400, '23514', 'password');
  }
  return {
    action: 'create',
    full_name: fullName,
    email,
    phone,
    role: input.role,
    password: input.password,
  };
}

export function buildResetPasswordEdgeBody(
  userId: string,
  password: string,
): { action: 'reset_password'; user_id: string; password: string } {
  const pwError = getPasswordValidationError(password);
  if (pwError) {
    throw new ServiceError(pwError, 400, '23514', 'password');
  }
  return {
    action: 'reset_password',
    user_id: userId,
    password,
  };
}

export function buildUpdateUserChanges(
  existing: SafeUser,
  patch: { name?: string; phone?: string; role?: UserRole },
): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  if (patch.name !== undefined && patch.name.trim() !== existing.name) {
    changes.full_name = patch.name.trim();
  }
  if (patch.phone !== undefined) {
    const nextPhone = normalizePhone(patch.phone);
    if (nextPhone !== existing.phone) {
      changes.phone = nextPhone;
    }
  }
  if (patch.role !== undefined && patch.role !== existing.role) {
    changes.role = patch.role;
  }
  return changes;
}

export function buildSetUserActiveRpcParams(
  userId: string,
  active: boolean,
  reason?: string,
): { p_id: string; p_active: boolean; p_reason: string | null } {
  const trimmed = reason?.trim() ?? '';
  if (!active && !trimmed) {
    throw new ServiceError('Deactivation reason is required.', 400, '23514', 'reason');
  }
  return {
    p_id: userId,
    p_active: active,
    p_reason: trimmed || null,
  };
}

const USER_HINT_FIELD_MAP: Record<string, string> = {
  full_name: 'full_name',
  email: 'email',
  phone: 'phone',
  role: 'role',
  reason: 'reason',
  password: 'password',
};

const EXPENSE_HINT_FIELD_MAP: Record<string, string> = {
  category: 'category',
  amount: 'amount',
  expense_date: 'expense_date',
  note: 'note',
  reason: 'reason',
};

export function mapAdminUsersEdgeResponse(
  invokeResult: { data: unknown; error: unknown },
  onSessionExpired?: () => void,
): Record<string, unknown> {
  if (invokeResult.error) {
    throw new ServiceError(USER_ADMIN_SERVICE_UNAVAILABLE, 503);
  }

  const data = invokeResult.data;
  if (!data || typeof data !== 'object') {
    throw new ServiceError(USER_ADMIN_SERVICE_UNAVAILABLE, 503);
  }

  const obj = data as Record<string, unknown>;
  if (obj.ok === true) {
    return obj;
  }

  if (obj.ok === false) {
    const code = typeof obj.code === 'string' ? obj.code : undefined;
    const message = typeof obj.message === 'string' ? obj.message.trim() : '';
    const field =
      typeof obj.field === 'string' && obj.field.trim()
        ? USER_HINT_FIELD_MAP[obj.field.trim().toLowerCase()] ?? obj.field.trim().toLowerCase()
        : undefined;

    if (code === 'unauthenticated') {
      onSessionExpired?.();
      throw new ServiceError(
        'Your session has expired. Please sign in again.',
        401,
        'unauthenticated',
      );
    }

    if (code === '42501' || code === '23514' || code === '23505' || code === 'P0002') {
      throw mapSupabaseError(
        { code, message, hint: field },
        {
          domainLabel: 'users',
          recordLabel: 'User',
          onSessionExpired,
          hintFieldMap: USER_HINT_FIELD_MAP,
          duplicateMessagesByField: {
            email: 'A user with this email address already exists.',
            phone: 'A user with this phone number already exists.',
          },
          validationFallback: 'Validation failed. Check the user details and try again.',
        },
      );
    }

    if (code === 'auth' || code === 'config' || code === 'internal' || code === 'method') {
      throw new ServiceError(
        message || USER_ADMIN_SERVICE_UNAVAILABLE,
        code === 'method' ? 405 : 400,
        code,
        field,
      );
    }

    throw new ServiceError(message || USER_ADMIN_SERVICE_UNAVAILABLE, 400, code, field);
  }

  throw new ServiceError(USER_ADMIN_SERVICE_UNAVAILABLE, 503);
}

/* =====================================================================
 * Audit Log Mappers & Safe Diff
 * ===================================================================== */

export interface DbAuditLogAdminRow {
  id: string;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  user_role: string | null;
  action: string;
  table_name: string;
  record_id: string | null;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  created_at: string;
  created_on: string | null;
}

export function mapAuditLogAdminRowToModel(row: DbAuditLogAdminRow): AuditLog {
  const isSystem = !row.user_id;
  return {
    id: row.id,
    user_id: row.user_id,
    user_name: isSystem ? 'System' : row.user_name ?? row.user_email ?? 'Staff',
    ...(row.user_email ? { user_email: row.user_email } : {}),
    user_role: row.user_role ? normalizeRole(row.user_role) : null,
    action: row.action,
    table: row.table_name,
    record_id: row.record_id ?? '—',
    old_value:
      row.old_value && typeof row.old_value === 'object' && !Array.isArray(row.old_value)
        ? row.old_value
        : row.old_value === null
          ? null
          : { value: row.old_value as unknown },
    new_value:
      row.new_value && typeof row.new_value === 'object' && !Array.isArray(row.new_value)
        ? row.new_value
        : row.new_value === null
          ? null
          : { value: row.new_value as unknown },
    timestamp: row.created_at,
    ...(row.created_on ? { created_on: row.created_on } : {}),
  };
}

export function mapAuditLogFiltersResponse(raw: unknown): AuditLogFiltersDTO {
  const d = (raw ?? {}) as Record<string, unknown>;
  return {
    actions: Array.isArray(d.actions)
      ? d.actions.filter((x): x is string => typeof x === 'string')
      : [],
    tables: Array.isArray(d.tables)
      ? d.tables.filter((x): x is string => typeof x === 'string')
      : [],
    users: Array.isArray(d.users)
      ? d.users
          .filter((u): u is Record<string, unknown> => Boolean(u && typeof u === 'object'))
          .map((u) => ({
            id: String(u.id ?? ''),
            name: String(u.name ?? 'Staff'),
          }))
          .filter((u) => u.id.length > 0)
      : [],
  };
}

const ACTION_LABELS: Record<string, string> = {
  create: 'Create',
  update: 'Update',
  insert: 'Create',
  void: 'Void',
  cancel: 'Cancel',
  deactivate: 'Deactivate',
  reactivate: 'Reactivate',
  approve: 'Approve',
  reject: 'Reject',
  status_change: 'Status Change',
  password_reset: 'Password Reset',
  reset_password: 'Password Reset',
  expenses_create: 'Expense Created',
  expenses_void: 'Expense Voided',
  users_create: 'User Created',
  users_update: 'User Updated',
  users_set_active: 'User Status Changed',
  user_password_reset: 'Password Reset',
  CREATE_EXPENSE: 'Expense Created',
  VOID_EXPENSE: 'Expense Voided',
  CREATE_USER: 'User Created',
  UPDATE_USER_ROLE: 'User Role Updated',
  DEACTIVATE_USER: 'User Deactivated',
  REACTIVATE_USER: 'User Reactivated',
  RESET_USER_PASSWORD: 'Password Reset',
};

const TABLE_LABELS: Record<string, string> = {
  motorcycles: 'Motorcycles',
  models: 'Models',
  leads: 'Leads',
  follow_ups: 'Follow-ups',
  customers: 'Customers',
  sales: 'Sales',
  payments: 'Payments',
  installments: 'Installments',
  returns: 'Returns',
  warranties: 'Warranties',
  warranty_claims: 'Warranty Claims',
  suppliers: 'Suppliers',
  purchase_orders: 'Purchase Orders',
  po_lines: 'PO Lines',
  supplier_payments: 'Supplier Payments',
  expenses: 'Expenses',
  profiles: 'Users',
  users: 'Users',
};

export function humanizeAuditAction(raw: string): string {
  if (!raw) return '—';
  return ACTION_LABELS[raw] ?? ACTION_LABELS[raw.toLowerCase()] ?? raw;
}

export function humanizeAuditTable(raw: string): string {
  if (!raw) return '—';
  return TABLE_LABELS[raw] ?? TABLE_LABELS[raw.toLowerCase()] ?? raw;
}

export interface AuditDiffEntry {
  key: string;
  oldVal: unknown;
  newVal: unknown;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function safeEqual(a: unknown, b: unknown): boolean {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return a === b;
  }
}

/** Computes a crash-safe readable diff: changed keys when both exist, all keys on create/void. */
export function computeAuditDiff(
  oldValue: unknown,
  newValue: unknown,
): { mode: 'changed' | 'created' | 'removed' | 'raw'; entries: AuditDiffEntry[] } {
  const hasOld = oldValue !== null && oldValue !== undefined;
  const hasNew = newValue !== null && newValue !== undefined;

  if (!hasOld && hasNew && isPlainRecord(newValue)) {
    return {
      mode: 'created',
      entries: Object.keys(newValue).map((key) => ({
        key,
        oldVal: undefined,
        newVal: newValue[key],
      })),
    };
  }
  if (hasOld && !hasNew && isPlainRecord(oldValue)) {
    return {
      mode: 'removed',
      entries: Object.keys(oldValue).map((key) => ({
        key,
        oldVal: oldValue[key],
        newVal: undefined,
      })),
    };
  }
  if (hasOld && hasNew && isPlainRecord(oldValue) && isPlainRecord(newValue)) {
    const keys = Array.from(new Set([...Object.keys(oldValue), ...Object.keys(newValue)]));
    const entries: AuditDiffEntry[] = [];
    for (const key of keys) {
      if (!safeEqual(oldValue[key], newValue[key])) {
        entries.push({ key, oldVal: oldValue[key], newVal: newValue[key] });
      }
    }
    return { mode: 'changed', entries };
  }
  return {
    mode: 'raw',
    entries: hasOld || hasNew ? [{ key: 'value', oldVal: oldValue, newVal: newValue }] : [],
  };
}

/* =====================================================================
 * Shared Error Mappers
 * ===================================================================== */

export function mapSupabaseExpenseError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'expenses',
    recordLabel: 'Expense',
    onSessionExpired,
    hintFieldMap: EXPENSE_HINT_FIELD_MAP,
    validationFallback: 'Validation failed. Check the expense details and try again.',
  });
}

export function mapSupabaseReportError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'reports',
    recordLabel: 'Report',
    onSessionExpired,
    permissionDeniedMessage: REPORT_UNAVAILABLE_FOR_ROLE,
    validationFallback: 'Invalid report parameters or date range.',
  });
}

export function mapSupabaseUserError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'users',
    recordLabel: 'User',
    onSessionExpired,
    hintFieldMap: USER_HINT_FIELD_MAP,
    duplicateMessagesByField: {
      email: 'A user with this email address already exists.',
      phone: 'A user with this phone number already exists.',
    },
    validationFallback: 'Validation failed. Check the user details and try again.',
  });
}

export function mapSupabaseAuditError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'audit log',
    recordLabel: 'Audit log entry',
    onSessionExpired,
  });
}

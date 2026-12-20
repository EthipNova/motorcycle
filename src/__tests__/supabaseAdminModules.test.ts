import { describe, expect, it, vi } from 'vitest';
import { canAccessRoute } from '@/config/permissions';
import { getPasswordValidationError, isPasswordStrong } from '@/lib/password';
import {
  buildSupabaseReportExcelSheets,
  REPORT_TRUNCATION_NOTICE,
} from '@/features/reports/reportExportHelpers';
import {
  buildCreateExpenseRpcParams,
  buildCreateUserEdgeBody,
  buildResetPasswordEdgeBody,
  buildSetUserActiveRpcParams,
  buildUpdateUserChanges,
  buildVoidExpenseRpcParams,
  computeAuditDiff,
  fromDbExpenseCategory,
  humanizeAuditAction,
  humanizeAuditTable,
  isUuidString,
  mapAdminUsersEdgeResponse,
  mapAuditLogAdminRowToModel,
  mapExpenseAdminRowToDTO,
  mapExpenseSummaryResponse,
  mapReportsAccessResponse,
  mapSalesReportResponse,
  mapStockReportResponse,
  mapSupabaseReportError,
  mapUserAdminRowToSafeUser,
  REPORT_UNAVAILABLE_FOR_ROLE,
  USER_ADMIN_SERVICE_UNAVAILABLE,
} from '@/services/supabase/adminModulesMapper';
import { ServiceError } from '@/services/mock/store';
import { formatAddisAbabaDateISO } from '@/lib/format';

describe('Password rules (10–72 chars, letter + number)', () => {
  it('enforces exact length and character class boundaries', () => {
    expect(isPasswordStrong('abcd12345')).toBe(false); // 9 chars
    expect(getPasswordValidationError('abcd12345')).toMatch(/at least 10/i);

    expect(isPasswordStrong('abcdefgh12')).toBe(true); // 10 chars, letter + digit
    expect(getPasswordValidationError('abcdefgh12')).toBeNull();

    const len72 = `${'a'.repeat(71)}1`;
    expect(len72).toHaveLength(72);
    expect(isPasswordStrong(len72)).toBe(true);

    const len73 = `${'a'.repeat(72)}1`;
    expect(len73).toHaveLength(73);
    expect(isPasswordStrong(len73)).toBe(false);
    expect(getPasswordValidationError(len73)).toMatch(/72 characters/i);

    expect(isPasswordStrong('abcdefghij')).toBe(false); // letters only
    expect(getPasswordValidationError('abcdefghij')).toMatch(/number/i);

    expect(isPasswordStrong('1234567890')).toBe(false); // digits only
    expect(getPasswordValidationError('1234567890')).toMatch(/letter/i);
  });
});

describe('Expenses mappers & RPC payload builders', () => {
  it('maps DB rows and categories cleanly', () => {
    expect(fromDbExpenseCategory('licenses_taxes')).toBe('Licenses and Taxes');
    const dto = mapExpenseAdminRowToDTO({
      id: 'exp-1',
      category: 'maintenance',
      amount: 125000,
      expense_date: '2026-10-12',
      note: 'Generator servicing',
      recorded_by: 'u-cashier',
      recorded_by_name: 'Tigist Haile',
      is_voided: true,
      voided_at: '2026-10-13T10:00:00Z',
      voided_by_name: 'Dawit Bekele',
      void_reason: 'Duplicate entry',
      created_at: '2026-10-12T08:00:00Z',
    });
    expect(dto.category).toBe('Maintenance');
    expect(dto.status).toBe('Voided');
    expect(dto.void_reason).toBe('Duplicate entry');
    expect(dto.voided_by_name).toBe('Dawit Bekele');

    const summary = mapExpenseSummaryResponse({
      total: 350000,
      count: 2,
      voided_count: 1,
      by_category: [{ category: 'licenses_taxes', total: 200000, count: 1 }],
    });
    expect(summary.voided_count).toBe(1);
    expect(summary.by_category[0].category).toBe('Licenses and Taxes');
  });

  it('requires note only for Other and rejects future dates or non-positive amounts', () => {
    const today = formatAddisAbabaDateISO();
    expect(
      buildCreateExpenseRpcParams({ category: 'Utilities', amount: 50000, date: today }),
    ).toEqual({
      p_category: 'utilities',
      p_amount: 50000,
      p_expense_date: today,
      p_note: null,
    });

    expect(() =>
      buildCreateExpenseRpcParams({ category: 'Other', amount: 50000, date: today, note: '   ' }),
    ).toThrow(/note is required/i);

    expect(() =>
      buildCreateExpenseRpcParams({ category: 'Rent', amount: 0, date: today }),
    ).toThrow(/greater than zero/i);

    expect(() =>
      buildCreateExpenseRpcParams({ category: 'Rent', amount: 10000, date: '2099-01-01' }),
    ).toThrow(/future/i);

    expect(() => buildVoidExpenseRpcParams('exp-1', '  ')).toThrow(/reason is required/i);
  });
});

describe('Reports mappers, masking & Excel export', () => {
  it('preserves null money values (never turns null into 0)', () => {
    const sales = mapSalesReportResponse({
      totals: {
        bikes_sold: 2,
        revenue: 90000000,
        discount_total: 1000000,
        cost_total: null,
        gross_profit: null,
      },
      by_day: [{ date: '2026-10-01', bikes: 2, revenue: 90000000 }],
      by_model: [{ brand: 'Veloce', model_name: 'Apex', units: 2, revenue: 90000000, gross_profit: null }],
      by_employee: [{ sold_by: 'u1', sold_by_name: 'Bereket', units: 2, revenue: 90000000, gross_profit: null }],
      rows: [
        {
          sale_id: 's1',
          sale_no: 'SAL-1',
          sold_on: '2026-10-01',
          customer_name: 'Abebe',
          brand: 'Veloce',
          model_name: 'Apex',
          vin: 'VIN123',
          sold_by_name: 'Bereket',
          list_price: 45500000,
          discount: 500000,
          final_price: 45000000,
          bike_cost: null,
          gross_profit: null,
        },
      ],
      rows_truncated: true,
    });

    expect(sales.totals.cost_total).toBeNull();
    expect(sales.totals.gross_profit).toBeNull();
    expect(sales.rows[0].bike_cost).toBeNull();
    expect(sales.rows_truncated).toBe(true);

    const sheets = buildSupabaseReportExcelSheets({ tab: 'sales', sales });
    const salesSheet = sheets.find((s) => s.name === 'Sales')!;
    expect('BikeCostETB' in salesSheet.rows[0]).toBe(false);
    expect('GrossProfitETB' in salesSheet.rows[0]).toBe(false);
    const noticeSheet = sheets.find((s) => s.name === 'Notice');
    expect(noticeSheet?.rows[0].Notice).toBe(REPORT_TRUNCATION_NOTICE);
  });

  it('strips Storekeeper price, cost and inventory value from stock report & Excel export', () => {
    const stock = mapStockReportResponse({
      totals: {
        bikes: 5,
        in_stock: 3,
        reserved: 1,
        in_transit: 1,
        ordered: 0,
        workshop: 0,
        returned: 0,
        inventory_value: null,
      },
      by_status: [{ status: 'in_stock', count: 3, value: null }],
      by_location: [{ location: 'Showroom', count: 3 }],
      aging: [{ bucket: '0-30 days', count: 3, value: null }],
      rows: [
        {
          vin: 'VIN-STORE-1',
          brand: 'Veloce',
          model_name: 'Apex',
          color: 'Red',
          year: 2026,
          status: 'in_stock',
          location: 'Showroom',
          arrived_on: '2026-10-01',
          days_in_stock: 10,
          list_price: null,
          cost: null,
        },
      ],
      rows_truncated: false,
    });

    expect(stock.totals.inventory_value).toBeNull();
    const sheets = buildSupabaseReportExcelSheets({ tab: 'stock', stock });
    const row = sheets.find((s) => s.name === 'Stock')!.rows[0];
    expect('ListPriceETB' in row).toBe(false);
    expect('CostETB' in row).toBe(false);
    expect('ValueETB' in sheets.find((s) => s.name === 'By Status')!.rows[0]).toBe(false);
    expect(sheets.find((s) => s.name === 'Notice')).toBeUndefined();
  });

  it('maps reports_access roles and 42501 permission denied message', () => {
    const access = mapReportsAccessResponse({
      role: 'cashier',
      reports: ['sales', 'cash', 'receivables', 'payables', 'expenses', 'unknown_key'],
      can_see_profit: false,
      can_see_inventory_value: false,
    });
    expect(access.reports).toEqual(['sales', 'cash', 'receivables', 'payables', 'expenses']);
    expect(access.can_see_profit).toBe(false);

    const err = mapSupabaseReportError({ code: '42501', message: 'permission denied' });
    expect(err.message).toBe(REPORT_UNAVAILABLE_FOR_ROLE);
  });
});

describe('Users mappers & admin-users Edge Function response handling', () => {
  it('builds minimal update diff and omits unchanged fields', () => {
    const existing = mapUserAdminRowToSafeUser({
      id: 'u-1',
      full_name: 'Dawit Bekele',
      email: 'owner@ornix.et',
      phone: '+251911000001',
      role: 'owner',
      is_active: true,
      deactivation_reason: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });
    expect(
      buildUpdateUserChanges(existing, { name: 'Dawit Bekele', phone: '0911000001', role: 'owner' }),
    ).toEqual({});
    expect(
      buildUpdateUserChanges(existing, { name: 'Dawit B.', phone: '+251911000001', role: 'owner' }),
    ).toEqual({ full_name: 'Dawit B.' });
  });

  it('validates create/reset payloads and deactivate reason requirement', () => {
    const createBody = buildCreateUserEdgeBody({
      name: 'New Staff',
      email: 'NEW@ornix.et',
      phone: '0911223344',
      role: 'sales',
      password: 'abcdefgh12',
    });
    expect(createBody).toEqual({
      action: 'create',
      full_name: 'New Staff',
      email: 'new@ornix.et',
      phone: '+251911223344',
      role: 'sales',
      password: 'abcdefgh12',
    });

    expect(buildResetPasswordEdgeBody('u-2', 'strongpass99')).toEqual({
      action: 'reset_password',
      user_id: 'u-2',
      password: 'strongpass99',
    });

    expect(() => buildSetUserActiveRpcParams('u-2', false, '   ')).toThrow(/reason is required/i);
    expect(buildSetUserActiveRpcParams('u-2', true, '')).toEqual({
      p_id: 'u-2',
      p_active: true,
      p_reason: null,
    });
  });

  it('maps Edge Function invoke errors and {ok:false} payloads', () => {
    const onExpired = vi.fn();

    expect(() =>
      mapAdminUsersEdgeResponse({ data: null, error: new Error('network boom') }, onExpired),
    ).toThrow(USER_ADMIN_SERVICE_UNAVAILABLE);

    expect(() =>
      mapAdminUsersEdgeResponse(
        { data: { ok: false, code: 'unauthenticated', message: 'Expired' }, error: null },
        onExpired,
      ),
    ).toThrow(/session has expired/i);
    expect(onExpired).toHaveBeenCalledTimes(1);

    try {
      mapAdminUsersEdgeResponse({
        data: { ok: false, code: '23505', message: 'dup', field: 'email' },
        error: null,
      });
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(ServiceError);
      expect((err as ServiceError).field).toBe('email');
    }

    expect(() =>
      mapAdminUsersEdgeResponse({
        data: { ok: false, code: 'internal', message: 'Something broke' },
        error: null,
      }),
    ).toThrow('Something broke');

    expect(
      mapAdminUsersEdgeResponse({
        data: { ok: true, audit_logged: false },
        error: null,
      }),
    ).toEqual({ ok: true, audit_logged: false });
  });
});

describe('Audit Log helpers & RBAC matrix', () => {
  it('validates UUIDs, formats System actor, humanizes names and computes safe diffs', () => {
    expect(isUuidString('123e4567-e89b-12d3-a456-426614174000')).toBe(true);
    expect(isUuidString('not-a-uuid')).toBe(false);

    const row = mapAuditLogAdminRowToModel({
      id: 'a-1',
      user_id: null,
      user_name: null,
      user_email: null,
      user_role: null,
      action: 'expenses_create',
      table_name: 'expenses',
      record_id: '123e4567-e89b-12d3-a456-426614174000',
      old_value: null,
      new_value: { amount: 5000 },
      created_at: '2026-10-10T10:00:00Z',
      created_on: '2026-10-10',
    });
    expect(row.user_name).toBe('System');
    expect(row.user_role).toBeNull();
    expect(humanizeAuditAction('expenses_create')).toBe('Expense Created');
    expect(humanizeAuditAction('custom_raw_op')).toBe('custom_raw_op');
    expect(humanizeAuditTable('purchase_orders')).toBe('Purchase Orders');
    expect(humanizeAuditTable('custom_raw_tbl')).toBe('custom_raw_tbl');

    expect(computeAuditDiff(null, { a: 1, b: 2 })).toEqual({
      mode: 'created',
      entries: [
        { key: 'a', oldVal: undefined, newVal: 1 },
        { key: 'b', oldVal: undefined, newVal: 2 },
      ],
    });
    expect(computeAuditDiff({ a: 1, b: 2 }, { a: 1, b: 3 })).toEqual({
      mode: 'changed',
      entries: [{ key: 'b', oldVal: 2, newVal: 3 }],
    });
    expect(computeAuditDiff('plain', 'next').mode).toBe('raw');
    expect(computeAuditDiff(null, null)).toEqual({ mode: 'raw', entries: [] });
  });

  it('enforces central route permissions across all five roles for admin modules', () => {
    expect(canAccessRoute('sales', 'expenses')).toBe(false);
    expect(canAccessRoute('sales', 'reports')).toBe(false);
    expect(canAccessRoute('sales', 'users')).toBe(false);
    expect(canAccessRoute('sales', 'auditLog')).toBe(false);

    expect(canAccessRoute('cashier', 'expenses')).toBe(true);
    expect(canAccessRoute('cashier', 'reports')).toBe(true);
    expect(canAccessRoute('cashier', 'users')).toBe(false);
    expect(canAccessRoute('cashier', 'auditLog')).toBe(false);

    expect(canAccessRoute('storekeeper', 'reports')).toBe(true);
    expect(canAccessRoute('storekeeper', 'expenses')).toBe(false);
    expect(canAccessRoute('storekeeper', 'users')).toBe(false);
    expect(canAccessRoute('storekeeper', 'auditLog')).toBe(false);

    expect(canAccessRoute('manager', 'reports')).toBe(true);
    expect(canAccessRoute('manager', 'expenses')).toBe(false);
    expect(canAccessRoute('manager', 'users')).toBe(false);
    expect(canAccessRoute('manager', 'auditLog')).toBe(false);

    expect(canAccessRoute('owner', 'expenses')).toBe(true);
    expect(canAccessRoute('owner', 'reports')).toBe(true);
    expect(canAccessRoute('owner', 'users')).toBe(true);
    expect(canAccessRoute('owner', 'auditLog')).toBe(true);
  });
});

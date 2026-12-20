import { supabase } from '@/lib/supabase';
import type {
  AuditService,
  DashboardAndReportService,
  ExpenseService,
  UserService,
} from '@/services/api';
import { ServiceError } from '@/services/mock/store';
import type { ExpenseSortField, UserRole } from '@/types';
import {
  buildCreateExpenseRpcParams,
  buildCreateUserEdgeBody,
  buildResetPasswordEdgeBody,
  buildSetUserActiveRpcParams,
  buildUpdateUserChanges,
  buildVoidExpenseRpcParams,
  type DbAuditLogAdminRow,
  type DbExpenseAdminRow,
  type DbUserAdminRow,
  isUuidString,
  mapAdminUsersEdgeResponse,
  mapAuditLogAdminRowToModel,
  mapAuditLogFiltersResponse,
  mapCashReportResponse,
  mapExpenseAdminRowToDTO,
  mapExpensesReportResponse,
  mapExpenseSummaryResponse,
  mapPayablesReportResponse,
  mapProfitReportResponse,
  mapReceivablesReportResponse,
  mapReportsAccessResponse,
  mapSalesReportResponse,
  mapStockReportResponse,
  mapSupabaseAuditError,
  mapSupabaseExpenseError,
  mapSupabaseReportError,
  mapSupabaseUserError,
  mapUserAdminRowToSafeUser,
  toDbExpenseCategory,
  USER_ADMIN_SERVICE_UNAVAILABLE,
} from './adminModulesMapper';
import { escapeIlikePattern } from './errors';
import { handleSupabaseSessionExpired } from './session';

export const EXPENSES_ADMIN_COLUMNS =
  'id,category,amount,expense_date,note,recorded_by,recorded_by_name,is_voided,voided_at,voided_by_name,void_reason,created_at';

export const USERS_ADMIN_COLUMNS =
  'id,full_name,email,phone,role,is_active,deactivation_reason,created_at,updated_at';

export const AUDIT_LOG_ADMIN_COLUMNS =
  'id,user_id,user_name,user_email,user_role,action,table_name,record_id,old_value,new_value,created_at,created_on';

const EXPENSE_SORT_MAP: Record<ExpenseSortField, string> = {
  expense_date: 'expense_date',
  category: 'category',
  amount: 'amount',
  is_voided: 'is_voided',
  created_at: 'created_at',
};

function handleExpenseError(err: unknown): never {
  throw mapSupabaseExpenseError(err, handleSupabaseSessionExpired);
}

function handleReportError(err: unknown): never {
  throw mapSupabaseReportError(err, handleSupabaseSessionExpired);
}

function handleUserError(err: unknown): never {
  throw mapSupabaseUserError(err, handleSupabaseSessionExpired);
}

function handleAuditError(err: unknown): never {
  throw mapSupabaseAuditError(err, handleSupabaseSessionExpired);
}

async function fetchExpenseByIdOrThrow(id: string) {
  const { data, error } = await supabase
    .from('expenses_admin')
    .select(EXPENSES_ADMIN_COLUMNS)
    .eq('id', id)
    .maybeSingle();

  if (error) handleExpenseError(error);
  if (!data) {
    throw new ServiceError('Expense record not found.', 404, 'P0002');
  }
  return mapExpenseAdminRowToDTO(data as DbExpenseAdminRow);
}

async function fetchUserByIdOrThrow(id: string) {
  const { data, error } = await supabase
    .from('users_admin')
    .select(USERS_ADMIN_COLUMNS)
    .eq('id', id)
    .maybeSingle();

  if (error) handleUserError(error);
  if (!data) {
    throw new ServiceError('User record not found.', 404, 'P0002');
  }
  return mapUserAdminRowToSafeUser(data as DbUserAdminRow);
}

export const supabaseExpenseService: ExpenseService = {
  async list(actor, filters) {
    const res = await this.listPaged(actor, {
      category: filters?.category,
      startDate: filters?.startDate,
      endDate: filters?.endDate,
      status: filters?.includeVoided === false ? 'active' : 'all',
      page: 0,
      pageSize: 200,
    });
    return res.items;
  },

  async listPaged(_actor, params) {
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const sortColumn = params?.sortBy
      ? EXPENSE_SORT_MAP[params.sortBy] ?? 'expense_date'
      : 'expense_date';
    const ascending = params?.sortDir === 'asc';

    let query = supabase
      .from('expenses_admin')
      .select(EXPENSES_ADMIN_COLUMNS, { count: 'exact' });

    if (params?.category) {
      query = query.eq('category', toDbExpenseCategory(params.category));
    }
    if (params?.status === 'active') {
      query = query.eq('is_voided', false);
    } else if (params?.status === 'voided') {
      query = query.eq('is_voided', true);
    }
    if (params?.startDate) {
      query = query.gte('expense_date', params.startDate);
    }
    if (params?.endDate) {
      query = query.lte('expense_date', params.endDate);
    }
    if (params?.search && params.search.trim()) {
      const escaped = escapeIlikePattern(params.search);
      if (escaped) {
        query = query.or(`note.ilike.%${escaped}%`);
      }
    }

    query = query.order(sortColumn, { ascending });
    if (sortColumn !== 'created_at') {
      query = query.order('created_at', { ascending: false });
    }

    let data: DbExpenseAdminRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    try {
      const res = await query.range(from, to);
      data = (res.data ?? null) as DbExpenseAdminRow[] | null;
      count = res.count ?? null;
      error = res.error;
    } catch (err) {
      handleExpenseError(err);
    }

    if (error) handleExpenseError(error);
    const rows = data ?? [];
    return {
      items: rows.map(mapExpenseAdminRowToDTO),
      totalCount: count ?? rows.length,
      page,
      pageSize,
    };
  },

  async getSummary(_actor, params) {
    let data: unknown = null;
    let error: unknown = null;
    try {
      const res = await supabase.rpc('expenses_summary', {
        p_from: params?.startDate || null,
        p_to: params?.endDate || null,
        p_category: params?.category ? toDbExpenseCategory(params.category) : null,
      });
      data = res.data;
      error = res.error;
    } catch (err) {
      handleExpenseError(err);
    }
    if (error) handleExpenseError(error);
    return mapExpenseSummaryResponse(data);
  },

  async create(_actor, input) {
    const params = buildCreateExpenseRpcParams(input);
    let newId: string | null = null;
    let error: unknown = null;

    try {
      const res = await supabase.rpc('expenses_create', params);
      newId = typeof res.data === 'string' ? res.data : null;
      error = res.error;
    } catch (err) {
      handleExpenseError(err);
    }

    if (error) handleExpenseError(error);
    if (!newId) {
      throw new ServiceError('Failed to create expense record.', 500);
    }
    return fetchExpenseByIdOrThrow(newId);
  },

  async voidExpense(_actor, id, reason) {
    const params = buildVoidExpenseRpcParams(id, reason);
    let error: unknown = null;
    try {
      const res = await supabase.rpc('expenses_void', params);
      error = res.error;
    } catch (err) {
      handleExpenseError(err);
    }
    if (error) handleExpenseError(error);
    return fetchExpenseByIdOrThrow(id);
  },
};

export const supabaseReportService: Omit<DashboardAndReportService, 'getDashboardSummary' | 'getReports'> = {
  async getReportsAccess() {
    let data: unknown = null;
    let error: unknown = null;
    try {
      const res = await supabase.rpc('reports_access');
      data = res.data;
      error = res.error;
    } catch (err) {
      handleReportError(err);
    }
    if (error) handleReportError(error);
    return mapReportsAccessResponse(data);
  },

  async getSalesReport(_actor, params) {
    let data: unknown = null;
    let error: unknown = null;
    try {
      const res = await supabase.rpc('report_sales', {
        p_from: params.startDate || null,
        p_to: params.endDate || null,
        p_sold_by: params.soldBy || null,
        p_brand: params.brand || null,
        p_model_id: params.modelId || null,
      });
      data = res.data;
      error = res.error;
    } catch (err) {
      handleReportError(err);
    }
    if (error) handleReportError(error);
    return mapSalesReportResponse(data);
  },

  async getCashReport(_actor, params) {
    let data: unknown = null;
    let error: unknown = null;
    try {
      const res = await supabase.rpc('report_cash', {
        p_from: params.startDate || null,
        p_to: params.endDate || null,
      });
      data = res.data;
      error = res.error;
    } catch (err) {
      handleReportError(err);
    }
    if (error) handleReportError(error);
    return mapCashReportResponse(data);
  },

  async getReceivablesReport() {
    let data: unknown = null;
    let error: unknown = null;
    try {
      const res = await supabase.rpc('report_receivables');
      data = res.data;
      error = res.error;
    } catch (err) {
      handleReportError(err);
    }
    if (error) handleReportError(error);
    return mapReceivablesReportResponse(data);
  },

  async getPayablesReport() {
    let data: unknown = null;
    let error: unknown = null;
    try {
      const res = await supabase.rpc('report_payables');
      data = res.data;
      error = res.error;
    } catch (err) {
      handleReportError(err);
    }
    if (error) handleReportError(error);
    return mapPayablesReportResponse(data);
  },

  async getExpensesReport(_actor, params) {
    let data: unknown = null;
    let error: unknown = null;
    try {
      const res = await supabase.rpc('report_expenses', {
        p_from: params.startDate || null,
        p_to: params.endDate || null,
        p_category: params.category ? toDbExpenseCategory(params.category) : null,
      });
      data = res.data;
      error = res.error;
    } catch (err) {
      handleReportError(err);
    }
    if (error) handleReportError(error);
    return mapExpensesReportResponse(data);
  },

  async getProfitReport(_actor, params) {
    let data: unknown = null;
    let error: unknown = null;
    try {
      const res = await supabase.rpc('report_profit', {
        p_from: params.startDate || null,
        p_to: params.endDate || null,
      });
      data = res.data;
      error = res.error;
    } catch (err) {
      handleReportError(err);
    }
    if (error) handleReportError(error);
    return mapProfitReportResponse(data);
  },

  async getStockReport() {
    let data: unknown = null;
    let error: unknown = null;
    try {
      const res = await supabase.rpc('report_stock');
      data = res.data;
      error = res.error;
    } catch (err) {
      handleReportError(err);
    }
    if (error) handleReportError(error);
    return mapStockReportResponse(data);
  },

  async getReportModelOptions() {
    let data: { id: string; brand: string; name: string }[] | null = null;
    let error: unknown = null;
    try {
      const res = await supabase
        .from('models_lookup')
        .select('id,brand,name')
        .order('brand', { ascending: true })
        .order('name', { ascending: true });
      data = (res.data ?? null) as { id: string; brand: string; name: string }[] | null;
      error = res.error;
    } catch (err) {
      handleReportError(err);
    }
    if (error) handleReportError(error);
    return data ?? [];
  },
};

export const supabaseUserService: UserService = {
  async list(actor) {
    const res = await this.listPaged(actor, { page: 0, pageSize: 200 });
    return res.items;
  },

  async listPaged(_actor, params) {
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const from = page * pageSize;
    const to = from + pageSize - 1;

    let query = supabase
      .from('users_admin')
      .select(USERS_ADMIN_COLUMNS, { count: 'exact' });

    if (params?.role) {
      query = query.eq('role', params.role);
    }
    if (params?.status === 'active') {
      query = query.eq('is_active', true);
    } else if (params?.status === 'deactivated') {
      query = query.eq('is_active', false);
    }
    if (params?.search && params.search.trim()) {
      const escaped = escapeIlikePattern(params.search);
      if (escaped) {
        query = query.or(
          `full_name.ilike.%${escaped}%,email.ilike.%${escaped}%,phone.ilike.%${escaped}%`,
        );
      }
    }

    query = query.order('full_name', { ascending: true });

    let data: DbUserAdminRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    try {
      const res = await query.range(from, to);
      data = (res.data ?? null) as DbUserAdminRow[] | null;
      count = res.count ?? null;
      error = res.error;
    } catch (err) {
      handleUserError(err);
    }

    if (error) handleUserError(error);
    const rows = data ?? [];
    return {
      items: rows.map(mapUserAdminRowToSafeUser),
      totalCount: count ?? rows.length,
      page,
      pageSize,
    };
  },

  async create(_actor, input) {
    const body = buildCreateUserEdgeBody(input);
    let invokeRes: { data: unknown; error: unknown };
    try {
      invokeRes = await supabase.functions.invoke('admin-users', { body });
    } catch {
      throw new ServiceError(USER_ADMIN_SERVICE_UNAVAILABLE, 503);
    }

    const parsed = mapAdminUsersEdgeResponse(invokeRes, handleSupabaseSessionExpired);
    const newId = typeof parsed.id === 'string' ? parsed.id : null;
    if (!newId) {
      throw new ServiceError(USER_ADMIN_SERVICE_UNAVAILABLE, 503);
    }
    return fetchUserByIdOrThrow(newId);
  },

  async updateUser(_actor, userId, patch) {
    const existing = await fetchUserByIdOrThrow(userId);
    const changes = buildUpdateUserChanges(existing, patch);
    if (Object.keys(changes).length === 0) {
      return existing;
    }

    let error: unknown = null;
    try {
      const res = await supabase.rpc('users_update', {
        p_id: userId,
        p_changes: changes,
      });
      error = res.error;
    } catch (err) {
      handleUserError(err);
    }

    if (error) handleUserError(error);
    return fetchUserByIdOrThrow(userId);
  },

  async updateRole(actor, userId, role) {
    return this.updateUser(actor, userId, { role });
  },

  async deactivate(_actor, userId, reason) {
    const params = buildSetUserActiveRpcParams(userId, false, reason);
    let error: unknown = null;
    try {
      const res = await supabase.rpc('users_set_active', params);
      error = res.error;
    } catch (err) {
      handleUserError(err);
    }
    if (error) handleUserError(error);
    return fetchUserByIdOrThrow(userId);
  },

  async reactivate(_actor, userId, reason) {
    const params = buildSetUserActiveRpcParams(userId, true, reason);
    let error: unknown = null;
    try {
      const res = await supabase.rpc('users_set_active', params);
      error = res.error;
    } catch (err) {
      handleUserError(err);
    }
    if (error) handleUserError(error);
    return fetchUserByIdOrThrow(userId);
  },

  async resetPassword(_actor, userId, newPassword) {
    const body = buildResetPasswordEdgeBody(userId, newPassword);
    let invokeRes: { data: unknown; error: unknown };
    try {
      invokeRes = await supabase.functions.invoke('admin-users', { body });
    } catch {
      throw new ServiceError(USER_ADMIN_SERVICE_UNAVAILABLE, 503);
    }

    const parsed = mapAdminUsersEdgeResponse(invokeRes, handleSupabaseSessionExpired);
    return { audit_logged: parsed.audit_logged !== false };
  },

  async listSalesReps() {
    let data: { id: string; full_name: string; role: string }[] | null = null;
    let error: unknown = null;
    try {
      const res = await supabase
        .from('users_admin')
        .select('id,full_name,role')
        .in('role', ['sales', 'manager', 'owner'])
        .order('full_name', { ascending: true });
      data = (res.data ?? null) as { id: string; full_name: string; role: string }[] | null;
      error = res.error;
    } catch (err) {
      handleUserError(err);
    }
    if (error) handleUserError(error);
    return (data ?? []).map((u) => ({
      id: u.id,
      name: u.full_name,
      role: u.role as UserRole,
    }));
  },
};

export const supabaseAuditService: AuditService = {
  async list(actor, filters) {
    const res = await this.listPaged(actor, {
      userId: filters?.userId,
      action: filters?.action,
      table: filters?.table,
      startDate: filters?.startDate,
      endDate: filters?.endDate,
      recordId: filters?.search && isUuidString(filters.search) ? filters.search.trim() : undefined,
      page: 0,
      pageSize: 200,
    });
    return res.items;
  },

  async listPaged(_actor, params) {
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 20);
    const from = page * pageSize;
    const to = from + pageSize - 1;

    let query = supabase
      .from('audit_log_admin')
      .select(AUDIT_LOG_ADMIN_COLUMNS, { count: 'exact' });

    if (params?.userId && params.userId !== 'all') {
      query = query.eq('user_id', params.userId);
    }
    if (params?.action && params.action !== 'all') {
      query = query.eq('action', params.action);
    }
    if (params?.table && params.table !== 'all') {
      query = query.eq('table_name', params.table);
    }
    if (params?.startDate) {
      query = query.gte('created_on', params.startDate);
    }
    if (params?.endDate) {
      query = query.lte('created_on', params.endDate);
    }
    if (params?.recordId && isUuidString(params.recordId)) {
      query = query.eq('record_id', params.recordId.trim());
    }

    query = query.order('created_at', { ascending: false });

    let data: DbAuditLogAdminRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    try {
      const res = await query.range(from, to);
      data = (res.data ?? null) as DbAuditLogAdminRow[] | null;
      count = res.count ?? null;
      error = res.error;
    } catch (err) {
      handleAuditError(err);
    }

    if (error) handleAuditError(error);
    const rows = data ?? [];
    return {
      items: rows.map(mapAuditLogAdminRowToModel),
      totalCount: count ?? rows.length,
      page,
      pageSize,
    };
  },

  async getFilters() {
    let data: unknown = null;
    let error: unknown = null;
    try {
      const res = await supabase.rpc('audit_log_filters');
      data = res.data;
      error = res.error;
    } catch (err) {
      handleAuditError(err);
    }
    if (error) handleAuditError(error);
    return mapAuditLogFiltersResponse(data);
  },
};

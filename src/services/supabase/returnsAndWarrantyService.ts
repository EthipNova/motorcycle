import { supabase } from '@/lib/supabase';
import type { ReturnService, WarrantyService } from '@/services/api';
import { ServiceError } from '@/services/mock/store';
import type {
  PaymentEnrichedDTO,
  ReturnFullDTO,
  ReturnSortField,
  WarrantyEnrichedDTO,
  WarrantySortField,
} from '@/types';
import { escapeIlikePattern } from './errors';
import {
  buildAddWarrantyClaimRpcParams,
  buildDecideReturnRpcParams,
  buildInspectReturnRpcParams,
  buildRequestReturnRpcParams,
  buildUpdateWarrantyClaimRpcParams,
  type DbReturnAdminRow,
  type DbReturnStoreQueueRow,
  type DbWarrantyAdminRow,
  type DbWarrantyClaimAdminRow,
  mapReturnAdminRowToDTO,
  mapReturnDecideFallbackEffects,
  mapReturnStoreQueueRowToDTO,
  mapSupabaseReturnError,
  mapSupabaseWarrantyError,
  mapWarrantyAdminRowToDTO,
  type ReturnsDecideRpcResult,
  toDbReturnStatus,
  toDbWarrantyStatus,
} from './returnsAndWarrantyMapper';
import {
  type DbSaleAdminRow,
  type DbSalePaymentRow,
  mapSaleAdminRowToDTO,
  mapSalePaymentRowToDTO,
} from './salesMapper';
import { SALES_ADMIN_COLUMNS, SALE_PAYMENTS_COLUMNS } from './salesService';
import { handleSupabaseSessionExpired } from './session';

export const RETURNS_ADMIN_COLUMNS =
  'id,sale_id,sale_no,customer_id,customer_name,customer_phone,brand,model_name,color,year,vin,reason,bike_condition,refund_amount,refund_method,is_exchange,status,requested_by_name,decided_by_name,decided_at,decision_note,inspected_by_name,inspected_at,inspection_note,inspection_result,completed_at,sale_status,sale_final_price,sale_net_paid,exchange_sale_id,exchange_sale_no,created_at,created_on,updated_at';

export const RETURNS_STORE_QUEUE_COLUMNS =
  'id,vin,brand,model_name,color,year,bike_condition,status,approved_at,inspection_note,inspection_result,inspected_at,completed_at,created_at,bike_status';

export const WARRANTIES_ADMIN_COLUMNS =
  'id,sale_id,sale_no,customer_id,customer_name,customer_phone,brand,model_name,color,year,vin,start_date,end_date,terms,status,effective_status,days_remaining,voided_at,void_reason,voided_by_return_id,claims_count,open_claims_count,created_at';

export const WARRANTY_CLAIMS_ADMIN_COLUMNS =
  'id,warranty_id,claim_date,issue,status,resolution_note,recorded_by_name,created_at,updated_at';

const RETURN_SORT_MAP: Record<ReturnSortField, string> = {
  created_at: 'created_at',
  status: 'status',
  refund_amount: 'refund_amount',
  customer_name: 'customer_name',
  sale_no: 'sale_no',
};

const WARRANTY_SORT_MAP: Record<WarrantySortField, string> = {
  created_at: 'created_at',
  start_date: 'start_date',
  end_date: 'end_date',
  effective_status: 'effective_status',
  customer_name: 'customer_name',
};

function handleReturnError(err: unknown): never {
  throw mapSupabaseReturnError(err, handleSupabaseSessionExpired);
}

function handleWarrantyError(err: unknown): never {
  throw mapSupabaseWarrantyError(err, handleSupabaseSessionExpired);
}

async function fetchReturnAdminById(id: string): Promise<ReturnFullDTO | null> {
  let data: unknown = null;
  let error: unknown = null;
  try {
    const res = await supabase
      .from('returns_admin')
      .select(RETURNS_ADMIN_COLUMNS)
      .eq('id', id)
      .maybeSingle();
    data = res.data;
    error = res.error;
  } catch (err) {
    handleReturnError(err);
  }
  if (error) handleReturnError(error);
  return data ? mapReturnAdminRowToDTO(data as DbReturnAdminRow) : null;
}

export const supabaseReturnService: ReturnService = {
  async list(actor) {
    const res = await this.listPaged(actor, { page: 0, pageSize: 200 });
    return res.items;
  },

  async listPaged(actor, params) {
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const from = page * pageSize;
    const to = from + pageSize - 1;

    if (actor.role === 'storekeeper') {
      let q = supabase
        .from('returns_store_queue')
        .select(RETURNS_STORE_QUEUE_COLUMNS, { count: 'exact' })
        .order('status', { ascending: true })
        .order('created_at', { ascending: false });

      if (params?.status) {
        q = q.eq('status', toDbReturnStatus(params.status));
      }

      if (params?.search && params.search.trim()) {
        const escaped = escapeIlikePattern(params.search);
        if (escaped) {
          q = q.or(`vin.ilike.%${escaped}%,brand.ilike.%${escaped}%,model_name.ilike.%${escaped}%`);
        }
      }

      let data: DbReturnStoreQueueRow[] | null = null;
      let count: number | null = null;
      let error: unknown = null;

      try {
        const res = await q.range(from, to);
        data = (res.data ?? null) as DbReturnStoreQueueRow[] | null;
        count = res.count ?? null;
        error = res.error;
      } catch (err) {
        handleReturnError(err);
      }

      if (error) handleReturnError(error);
      const rows = data ?? [];
      return {
        items: rows.map(mapReturnStoreQueueRowToDTO),
        totalCount: count ?? rows.length,
        page,
        pageSize,
      };
    }

    const sortColumn = params?.sortBy
      ? RETURN_SORT_MAP[params.sortBy] ?? 'created_at'
      : 'created_at';
    const ascending = params?.sortDir === 'asc';

    let query = supabase
      .from('returns_admin')
      .select(RETURNS_ADMIN_COLUMNS, { count: 'exact' });

    if (params?.status) {
      query = query.eq('status', toDbReturnStatus(params.status));
    }

    if (params?.saleId) {
      query = query.eq('sale_id', params.saleId);
    }

    if (params?.startDate) {
      query = query.gte('created_on', params.startDate);
    }

    if (params?.endDate) {
      query = query.lte('created_on', params.endDate);
    }

    if (params?.search && params.search.trim()) {
      const trimmed = params.search.trim();
      const escaped = escapeIlikePattern(trimmed);
      if (escaped) {
        const orParts = [
          `customer_name.ilike.%${escaped}%`,
          `customer_phone.ilike.%${escaped}%`,
          `vin.ilike.%${escaped}%`,
        ];
        if (/^\d+$/.test(trimmed)) {
          orParts.push(`sale_no.eq.${trimmed}`);
        }
        query = query.or(orParts.join(','));
      }
    }

    query = query.order(sortColumn, { ascending });
    if (sortColumn !== 'created_at') {
      query = query.order('created_at', { ascending: false });
    }

    let data: DbReturnAdminRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    try {
      const res = await query.range(from, to);
      data = (res.data ?? null) as DbReturnAdminRow[] | null;
      count = res.count ?? null;
      error = res.error;
    } catch (err) {
      handleReturnError(err);
    }

    if (error) handleReturnError(error);
    const rows = data ?? [];
    return {
      items: rows.map(mapReturnAdminRowToDTO),
      totalCount: count ?? rows.length,
      page,
      pageSize,
    };
  },

  async findEligibleSales(_actor, search) {
    let salesQuery = supabase
      .from('sales_admin')
      .select(SALES_ADMIN_COLUMNS)
      .in('status', ['completed', 'reserved', 'active'])
      .gt('paid', 0)
      .order('created_at', { ascending: false });

    if (search && search.trim()) {
      const escaped = escapeIlikePattern(search);
      if (escaped) {
        salesQuery = salesQuery.or(
          `customer_name.ilike.%${escaped}%,vin.ilike.%${escaped}%,receipt_nos.ilike.%${escaped}%`,
        );
      }
    }

    let salesRes: { data: unknown; error: unknown };
    let openReturnsRes: { data: unknown; error: unknown };

    try {
      [salesRes, openReturnsRes] = await Promise.all([
        salesQuery.range(0, 99),
        supabase
          .from('returns_admin')
          .select('sale_id,status')
          .in('status', ['pending', 'approved'])
          .range(0, 499),
      ]);
    } catch (err) {
      handleReturnError(err);
    }

    if (salesRes.error) handleReturnError(salesRes.error);
    if (openReturnsRes.error) handleReturnError(openReturnsRes.error);

    const openSaleIds = new Set(
      ((openReturnsRes.data ?? []) as { sale_id: string }[]).map((r) => r.sale_id),
    );

    const rows = (salesRes.data ?? []) as DbSaleAdminRow[];
    return rows
      .filter((r) => !openSaleIds.has(r.id))
      .map((r) => mapSaleAdminRowToDTO(r));
  },

  async getById(actor, id) {
    if (actor.role === 'storekeeper') {
      let data: unknown = null;
      let error: unknown = null;
      try {
        const res = await supabase
          .from('returns_store_queue')
          .select(RETURNS_STORE_QUEUE_COLUMNS)
          .eq('id', id)
          .maybeSingle();
        data = res.data;
        error = res.error;
      } catch (err) {
        handleReturnError(err);
      }
      if (error) handleReturnError(error);
      return data ? mapReturnStoreQueueRowToDTO(data as DbReturnStoreQueueRow) : null;
    }

    return fetchReturnAdminById(id);
  },

  async getRefundPayment(_actor, returnId): Promise<PaymentEnrichedDTO | null> {
    let data: unknown = null;
    let error: unknown = null;
    try {
      const res = await supabase
        .from('sale_payments')
        .select(SALE_PAYMENTS_COLUMNS)
        .eq('return_id', returnId)
        .maybeSingle();
      data = res.data;
      error = res.error;
    } catch (err) {
      handleReturnError(err);
    }
    if (error) handleReturnError(error);
    return data ? mapSalePaymentRowToDTO(data as DbSalePaymentRow) : null;
  },

  async requestReturn(_actor, input) {
    const rpcParams = buildRequestReturnRpcParams(input);
    let data: unknown = null;
    let error: unknown = null;

    try {
      const res = await supabase.rpc('returns_request', rpcParams);
      data = res.data;
      error = res.error;
    } catch (err) {
      handleReturnError(err);
    }

    if (error) handleReturnError(error);
    const returnId = typeof data === 'string' ? data : '';
    if (!returnId) {
      throw new ServiceError('Return request was saved, but no ID was returned.', 500);
    }
    const created = await fetchReturnAdminById(returnId);
    if (!created) {
      throw new ServiceError('Return request was submitted, but could not be loaded.', 500);
    }
    return created;
  },

  async approveReturn(actor, returnId, options) {
    const rpcParams = buildDecideReturnRpcParams(returnId, true, options);
    let data: unknown = null;
    let error: unknown = null;

    try {
      const res = await supabase.rpc('returns_decide', rpcParams);
      data = res.data;
      error = res.error;
    } catch (err) {
      handleReturnError(err);
    }

    if (error) handleReturnError(error);

    const rpcResult = (data && typeof data === 'object' ? data : {}) as ReturnsDecideRpcResult;
    const updated = await fetchReturnAdminById(returnId);
    if (!updated) {
      throw new ServiceError('Return was approved, but the updated record could not be loaded.', 500);
    }

    const [refundPayment, voidedWarranty] = await Promise.all([
      rpcResult.refund_receipt_no ? this.getRefundPayment(actor, returnId) : Promise.resolve(null),
      rpcResult.warranty_voided
        ? supabaseWarrantyService.getBySaleId(actor, updated.sale_id)
        : Promise.resolve(null),
    ]);

    const effects = mapReturnDecideFallbackEffects(updated, rpcResult);
    return {
      ...effects,
      ...(refundPayment ? { refund_payment: refundPayment } : {}),
      ...(voidedWarranty ? { voided_warranty: voidedWarranty } : {}),
    };
  },

  async rejectReturn(_actor, returnId, reason) {
    const rpcParams = buildDecideReturnRpcParams(returnId, false, { note: reason });
    let error: unknown = null;

    try {
      const res = await supabase.rpc('returns_decide', rpcParams);
      error = res.error;
    } catch (err) {
      handleReturnError(err);
    }

    if (error) handleReturnError(error);
    const updated = await fetchReturnAdminById(returnId);
    if (!updated) {
      throw new ServiceError('Return was rejected, but the updated record could not be loaded.', 500);
    }
    return updated;
  },

  async completeInspection(actor, returnId, outcome, note) {
    const rpcParams = buildInspectReturnRpcParams(returnId, outcome, note);
    let error: unknown = null;

    try {
      const res = await supabase.rpc('returns_inspect', rpcParams);
      error = res.error;
    } catch (err) {
      handleReturnError(err);
    }

    if (error) handleReturnError(error);
    const updated = await this.getById(actor, returnId);
    if (!updated) {
      throw new ServiceError('Inspection saved, but the return record could not be loaded.', 500);
    }
    return updated;
  },

  async linkExchangeSale(_actor, returnId, saleId) {
    let error: unknown = null;

    try {
      const res = await supabase.rpc('returns_link_exchange', {
        p_return_id: returnId,
        p_sale_id: saleId,
      });
      error = res.error;
    } catch (err) {
      handleReturnError(err);
    }

    if (error) handleReturnError(error);
    const updated = await fetchReturnAdminById(returnId);
    if (!updated) {
      throw new ServiceError('Exchange sale linked, but the return record could not be loaded.', 500);
    }
    return updated;
  },
};

export const supabaseWarrantyService: WarrantyService = {
  async list(actor, search) {
    const res = await this.listPaged(actor, { search, page: 0, pageSize: 200 });
    return res.items;
  },

  async listPaged(_actor, params) {
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const sortColumn = params?.sortBy
      ? WARRANTY_SORT_MAP[params.sortBy] ?? 'created_at'
      : 'created_at';
    const ascending = params?.sortDir === 'asc';

    let query = supabase
      .from('warranties_admin')
      .select(WARRANTIES_ADMIN_COLUMNS, { count: 'exact' });

    if (params?.status) {
      query = query.eq('effective_status', toDbWarrantyStatus(params.status));
    }

    if (params?.search && params.search.trim()) {
      const escaped = escapeIlikePattern(params.search);
      if (escaped) {
        query = query.or(
          `customer_name.ilike.%${escaped}%,customer_phone.ilike.%${escaped}%,vin.ilike.%${escaped}%`,
        );
      }
    }

    query = query.order(sortColumn, { ascending });
    if (sortColumn !== 'created_at') {
      query = query.order('created_at', { ascending: false });
    }

    let data: DbWarrantyAdminRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    try {
      const res = await query.range(from, to);
      data = (res.data ?? null) as DbWarrantyAdminRow[] | null;
      count = res.count ?? null;
      error = res.error;
    } catch (err) {
      handleWarrantyError(err);
    }

    if (error) handleWarrantyError(error);
    const rows = data ?? [];
    return {
      items: rows.map((row) => mapWarrantyAdminRowToDTO(row)),
      totalCount: count ?? rows.length,
      page,
      pageSize,
    };
  },

  async getById(_actor, id): Promise<WarrantyEnrichedDTO | null> {
    let warrantyRes: { data: unknown; error: unknown };
    let claimsRes: { data: unknown; error: unknown };

    try {
      [warrantyRes, claimsRes] = await Promise.all([
        supabase
          .from('warranties_admin')
          .select(WARRANTIES_ADMIN_COLUMNS)
          .eq('id', id)
          .maybeSingle(),
        supabase
          .from('warranty_claims_admin')
          .select(WARRANTY_CLAIMS_ADMIN_COLUMNS)
          .eq('warranty_id', id)
          .order('claim_date', { ascending: false })
          .order('created_at', { ascending: false }),
      ]);
    } catch (err) {
      handleWarrantyError(err);
    }

    if (warrantyRes.error) handleWarrantyError(warrantyRes.error);
    if (claimsRes.error) handleWarrantyError(claimsRes.error);
    if (!warrantyRes.data) return null;

    return mapWarrantyAdminRowToDTO(
      warrantyRes.data as DbWarrantyAdminRow,
      (claimsRes.data ?? []) as DbWarrantyClaimAdminRow[],
    );
  },

  async getBySaleId(_actor, saleId): Promise<WarrantyEnrichedDTO | null> {
    let data: unknown = null;
    let error: unknown = null;

    try {
      const res = await supabase
        .from('warranties_admin')
        .select(WARRANTIES_ADMIN_COLUMNS)
        .eq('sale_id', saleId)
        .maybeSingle();
      data = res.data;
      error = res.error;
    } catch (err) {
      handleWarrantyError(err);
    }

    if (error) handleWarrantyError(error);
    return data ? mapWarrantyAdminRowToDTO(data as DbWarrantyAdminRow) : null;
  },

  async addClaim(actor, warrantyId, input) {
    const rpcParams = buildAddWarrantyClaimRpcParams(warrantyId, input);
    let error: unknown = null;

    try {
      const res = await supabase.rpc('warranty_add_claim', rpcParams);
      error = res.error;
    } catch (err) {
      handleWarrantyError(err);
    }

    if (error) handleWarrantyError(error);
    const updated = await this.getById(actor, warrantyId);
    if (!updated) {
      throw new ServiceError('Claim logged, but warranty record could not be loaded.', 500);
    }
    return updated;
  },

  async updateClaim(actor, warrantyId, claimId, patch) {
    const rpcParams = buildUpdateWarrantyClaimRpcParams(claimId, patch);
    let error: unknown = null;

    try {
      const res = await supabase.rpc('warranty_update_claim', rpcParams);
      error = res.error;
    } catch (err) {
      handleWarrantyError(err);
    }

    if (error) handleWarrantyError(error);
    const updated = await this.getById(actor, warrantyId);
    if (!updated) {
      throw new ServiceError('Claim updated, but warranty record could not be loaded.', 500);
    }
    return updated;
  },
};

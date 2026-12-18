import { supabase } from '@/lib/supabase';
import type { PaymentService, SalesService } from '@/services/api';
import { ServiceError } from '@/services/mock/store';
import type {
  PaymentEnrichedDTO,
  PaymentSortField,
  PaymentSummaryDTO,
  SaleDTO,
  SaleRepOptionDTO,
  SaleSortField,
  WarrantyEnrichedDTO,
} from '@/types';
import { escapeIlikePattern } from './errors';
import {
  buildCreateSaleRpcParams,
  buildRecordPaymentRpcParams,
  type DbSaleAdminRow,
  type DbSaleEligibleBikeRow,
  type DbSaleInstallmentRow,
  type DbSalePaymentRow,
  mapEligibleBikeRowToDTO,
  mapPaymentSummaryResponse,
  mapSaleAdminRowToDTO,
  mapSalePaymentRowToDTO,
  mapSupabasePaymentError,
  mapSupabaseSaleError,
  toDbDiscountApproval,
  toDbSaleStatus,
} from './salesMapper';
import { handleSupabaseSessionExpired } from './session';

export const SALES_ADMIN_COLUMNS =
  'id,sale_no,customer_id,customer_name,customer_phone,motorcycle_id,brand,model_name,color,year,vin,sold_by,sold_by_name,list_price,discount,discount_reason,discount_approval,discount_approved_by_name,discount_decided_at,discount_decision_note,final_price,payment_plan,status,cancelled_reason,cancelled_by_name,cancelled_at,exchange_of_return_id,paid,balance,receipt_nos,overdue_count,next_due_date,warranty_id,warranty_status,warranty_end_date,bike_cost_at_sale,gross_profit,created_at,created_on,updated_at';

export const SALE_INSTALLMENTS_COLUMNS =
  'id,sale_id,installment_no,due_date,amount,is_paid,is_overdue';

export const SALE_PAYMENTS_COLUMNS =
  'id,receipt_no,sale_id,sale_no,customer_id,customer_name,brand,model_name,vin,amount,method,reference_no,paid_at,paid_on,note,return_id,is_refund,received_by_name,balance_after';

export const SALE_ELIGIBLE_BIKES_COLUMNS =
  'id,vin,brand,model_name,engine_cc,color,year,list_price,status,open_sale_id,reserved_for_customer_id,is_available';

const SALE_SORT_MAP: Record<SaleSortField, string> = {
  created_at: 'created_at',
  sale_no: 'sale_no',
  customer_name: 'customer_name',
  final_price: 'final_price',
  paid_amount: 'paid',
  balance_due: 'balance',
  status: 'status',
};

const PAYMENT_SORT_MAP: Record<PaymentSortField, string> = {
  paid_at: 'paid_at',
  receipt_no: 'receipt_no',
  sale_no: 'sale_no',
  customer_name: 'customer_name',
  amount: 'amount',
  method: 'method',
};

function handleSaleError(err: unknown): never {
  throw mapSupabaseSaleError(err, handleSupabaseSessionExpired);
}

function handlePaymentError(err: unknown): never {
  throw mapSupabasePaymentError(err, handleSupabaseSessionExpired);
}

async function fetchPaymentRowById(id: string): Promise<PaymentEnrichedDTO | null> {
  const { data, error } = await supabase
    .from('sale_payments')
    .select(SALE_PAYMENTS_COLUMNS)
    .eq('id', id)
    .maybeSingle();

  if (error) handlePaymentError(error);
  return data ? mapSalePaymentRowToDTO(data as DbSalePaymentRow) : null;
}

function buildWarrantyStub(sale: SaleDTO): WarrantyEnrichedDTO | undefined {
  if (!sale.warranty_id || !sale.warranty_end_date) return undefined;
  return {
    id: sale.warranty_id,
    sale_id: sale.id,
    motorcycle_id: sale.motorcycle_id,
    customer_id: sale.customer_id,
    start_date: sale.created_on ?? sale.created_at.slice(0, 10),
    end_date: sale.warranty_end_date,
    terms: '',
    claims: [],
    status: sale.warranty_status === 'voided' ? 'Voided' : 'Active',
    days_remaining: 0,
    sale_no: sale.sale_no,
    bike_vin: sale.bike_vin,
    bike_label: sale.bike_label,
    customer_name: sale.customer_name,
    customer_phone: sale.customer_phone,
  };
}

export const supabaseSalesService: SalesService = {
  async list(actor, filters) {
    const res = await this.listPaged(actor, {
      ...filters,
      page: 0,
      pageSize: 200,
    });
    return res.items;
  },

  async listPaged(actor, params) {
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const sortColumn = params?.sortBy
      ? SALE_SORT_MAP[params.sortBy] ?? 'created_at'
      : 'created_at';
    const ascending = params?.sortDir === 'asc';

    let query = supabase
      .from('sales_admin')
      .select(SALES_ADMIN_COLUMNS, { count: 'exact' });

    if (params?.status) {
      query = query.eq('status', toDbSaleStatus(params.status));
    }

    if (params?.discountApproval) {
      query = query.eq(
        'discount_approval',
        toDbDiscountApproval(params.discountApproval),
      );
    }

    // Do not apply a client-side user filter for Sales role (the DB restricts Sales automatically)
    if (params?.soldBy && actor.role !== 'sales' && !params?.onlyMine) {
      query = query.eq('sold_by', params.soldBy);
    }

    if (params?.startDate) {
      query = query.gte('created_on', params.startDate);
    }

    if (params?.endDate) {
      query = query.lte('created_on', params.endDate);
    }

    if (params?.search && params.search.trim()) {
      const escaped = escapeIlikePattern(params.search);
      if (escaped) {
        query = query.or(
          `sale_no.ilike.%${escaped}%,customer_name.ilike.%${escaped}%,customer_phone.ilike.%${escaped}%,vin.ilike.%${escaped}%,receipt_nos.ilike.%${escaped}%`,
        );
      }
    }

    query = query.order(sortColumn, { ascending });
    if (sortColumn !== 'created_at') {
      query = query.order('created_at', { ascending: false });
    }

    let data: DbSaleAdminRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    try {
      const res = await query.range(from, to);
      data = (res.data ?? null) as DbSaleAdminRow[] | null;
      count = res.count ?? null;
      error = res.error;
    } catch (err) {
      handleSaleError(err);
    }

    if (error) handleSaleError(error);

    const rows = data ?? [];
    return {
      items: rows.map((r) => mapSaleAdminRowToDTO(r)),
      totalCount: count ?? rows.length,
      page,
      pageSize,
    };
  },

  async listSalesReps() {
    let data: { sold_by: string; sold_by_name: string | null }[] | null = null;
    let error: unknown = null;

    try {
      const res = await supabase
        .from('sales_admin')
        .select('sold_by,sold_by_name')
        .range(0, 499);
      data = (res.data ?? null) as { sold_by: string; sold_by_name: string | null }[] | null;
      error = res.error;
    } catch (err) {
      handleSaleError(err);
    }

    if (error) handleSaleError(error);

    const seen = new Map<string, SaleRepOptionDTO>();
    for (const row of data ?? []) {
      if (row.sold_by && !seen.has(row.sold_by)) {
        seen.set(row.sold_by, {
          id: row.sold_by,
          name: row.sold_by_name ?? 'Staff',
        });
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
  },

  async getEligibleBikes() {
    let data: DbSaleEligibleBikeRow[] | null = null;
    let error: unknown = null;

    try {
      const res = await supabase
        .from('sale_eligible_bikes')
        .select(SALE_ELIGIBLE_BIKES_COLUMNS)
        .order('brand', { ascending: true })
        .order('model_name', { ascending: true })
        .range(0, 499);
      data = (res.data ?? null) as DbSaleEligibleBikeRow[] | null;
      error = res.error;
    } catch (err) {
      handleSaleError(err);
    }

    if (error) handleSaleError(error);
    return (data ?? []).map(mapEligibleBikeRowToDTO);
  },

  async getById(_actor, id) {
    let saleRes: { data: unknown; error: unknown };
    let instRes: { data: unknown; error: unknown };

    try {
      [saleRes, instRes] = await Promise.all([
        supabase
          .from('sales_admin')
          .select(SALES_ADMIN_COLUMNS)
          .eq('id', id)
          .maybeSingle(),
        supabase
          .from('sale_installments')
          .select(SALE_INSTALLMENTS_COLUMNS)
          .eq('sale_id', id)
          .order('installment_no', { ascending: true }),
      ]);
    } catch (err) {
      handleSaleError(err);
    }

    if (saleRes.error) handleSaleError(saleRes.error);
    if (instRes.error) handleSaleError(instRes.error);

    if (!saleRes.data) return null;

    return mapSaleAdminRowToDTO(
      saleRes.data as DbSaleAdminRow,
      (instRes.data ?? []) as DbSaleInstallmentRow[],
    );
  },

  async create(actor, input) {
    const rpcParams = buildCreateSaleRpcParams(actor.role, input);

    let data: unknown = null;
    let error: unknown = null;

    try {
      const res = await supabase.rpc('sales_create', rpcParams);
      data = res.data;
      error = res.error;
    } catch (err) {
      handleSaleError(err);
    }

    if (error) handleSaleError(error);

    const obj = (data && typeof data === 'object' ? data : {}) as {
      sale_id?: string;
      sale_no?: string;
      discount_approval?: string;
      payment?: {
        payment_id?: string;
        warranty_created?: boolean;
      } | null;
    };

    const saleId = obj.sale_id;
    if (!saleId) {
      throw new ServiceError('Sale was created, but no sale ID was returned.', 500);
    }

    const [sale, initialReceipt] = await Promise.all([
      this.getById(actor, saleId),
      obj.payment?.payment_id ? fetchPaymentRowById(obj.payment.payment_id) : Promise.resolve(null),
    ]);

    if (!sale) {
      throw new ServiceError('Sale record not found after creation.', 404, 'P0002');
    }

    return {
      sale,
      ...(initialReceipt ? { initial_receipt: initialReceipt } : {}),
      ...(obj.payment?.warranty_created && buildWarrantyStub(sale)
        ? { warranty: buildWarrantyStub(sale) }
        : {}),
    };
  },

  async approveDiscount(actor, saleId, note) {
    let error: unknown = null;
    try {
      const res = await supabase.rpc('sales_decide_discount', {
        p_sale_id: saleId,
        p_approve: true,
        p_note: note?.trim() ? note.trim() : null,
      });
      error = res.error;
    } catch (err) {
      handleSaleError(err);
    }

    if (error) handleSaleError(error);
    const updated = await this.getById(actor, saleId);
    if (!updated) throw new ServiceError('Sale record not found.', 404, 'P0002');
    return updated;
  },

  async rejectDiscount(actor, saleId, reason) {
    const trimmed = reason.trim();
    if (!trimmed) {
      throw new ServiceError('Rejection reason is required.', 400, '23514', 'note');
    }

    let error: unknown = null;
    try {
      const res = await supabase.rpc('sales_decide_discount', {
        p_sale_id: saleId,
        p_approve: false,
        p_note: trimmed,
      });
      error = res.error;
    } catch (err) {
      handleSaleError(err);
    }

    if (error) handleSaleError(error);
    const updated = await this.getById(actor, saleId);
    if (!updated) throw new ServiceError('Sale record not found.', 404, 'P0002');
    return updated;
  },

  async cancelSale(actor, saleId, reason) {
    const trimmed = reason.trim();
    if (!trimmed) {
      throw new ServiceError('Cancellation reason is required.', 400, '23514', 'reason');
    }

    let error: unknown = null;
    try {
      const res = await supabase.rpc('sales_cancel', {
        p_sale_id: saleId,
        p_reason: trimmed,
      });
      error = res.error;
    } catch (err) {
      handleSaleError(err);
    }

    if (error) handleSaleError(error);
    const updated = await this.getById(actor, saleId);
    if (!updated) throw new ServiceError('Sale record not found.', 404, 'P0002');
    return updated;
  },
};

export const supabasePaymentService: PaymentService = {
  async list(actor, filters) {
    const res = await this.listPaged(actor, {
      ...filters,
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
      ? PAYMENT_SORT_MAP[params.sortBy] ?? 'paid_at'
      : 'paid_at';
    const ascending = params?.sortDir === 'asc';

    let query = supabase
      .from('sale_payments')
      .select(SALE_PAYMENTS_COLUMNS, { count: 'exact' });

    if (params?.saleId) {
      query = query.eq('sale_id', params.saleId);
    }

    if (params?.method) {
      query = query.eq('method', params.method);
    }

    if (params?.startDate) {
      query = query.gte('paid_on', params.startDate);
    }

    if (params?.endDate) {
      query = query.lte('paid_on', params.endDate);
    }

    if (params?.search && params.search.trim()) {
      const escaped = escapeIlikePattern(params.search);
      if (escaped) {
        query = query.or(
          `receipt_no.ilike.%${escaped}%,sale_no.ilike.%${escaped}%,customer_name.ilike.%${escaped}%,vin.ilike.%${escaped}%,reference_no.ilike.%${escaped}%`,
        );
      }
    }

    query = query.order(sortColumn, { ascending });
    if (sortColumn !== 'paid_at') {
      query = query.order('paid_at', { ascending: false });
    }

    let data: DbSalePaymentRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    try {
      const res = await query.range(from, to);
      data = (res.data ?? null) as DbSalePaymentRow[] | null;
      count = res.count ?? null;
      error = res.error;
    } catch (err) {
      handlePaymentError(err);
    }

    if (error) handlePaymentError(error);

    const rows = data ?? [];
    return {
      items: rows.map(mapSalePaymentRowToDTO),
      totalCount: count ?? rows.length,
      page,
      pageSize,
    };
  },

  async getSummary(_actor, period): Promise<PaymentSummaryDTO> {
    let data: unknown = null;
    let error: unknown = null;

    try {
      const res = await supabase.rpc('payments_summary', {
        p_from: period?.startDate ?? null,
        p_to: period?.endDate ?? null,
      });
      data = res.data;
      error = res.error;
    } catch (err) {
      handlePaymentError(err);
    }

    if (error) handlePaymentError(error);
    return mapPaymentSummaryResponse(data);
  },

  async recordPayment(actor, input) {
    // Check whether the target sale already has a payment plan set (`payment_plan !== null`)
    const { data: saleMeta, error: metaErr } = await supabase
      .from('sales_admin')
      .select('payment_plan')
      .eq('id', input.sale_id)
      .maybeSingle();

    if (metaErr) handlePaymentError(metaErr);
    if (!saleMeta) {
      throw new ServiceError('Sale record not found.', 404, 'P0002');
    }

    const hasExistingPlan = Boolean(
      (saleMeta as { payment_plan?: string | null }).payment_plan,
    );
    const rpcParams = buildRecordPaymentRpcParams(hasExistingPlan, input);

    let data: unknown = null;
    let error: unknown = null;
    try {
      const res = await supabase.rpc('sales_record_payment', rpcParams);
      data = res.data;
      error = res.error;
    } catch (err) {
      handlePaymentError(err);
    }

    if (error) handlePaymentError(error);

    const resultObj = (data && typeof data === 'object' ? data : {}) as {
      payment_id?: string;
      warranty_created?: boolean;
    };

    const paymentId = resultObj.payment_id;
    const [payment, sale] = await Promise.all([
      paymentId ? fetchPaymentRowById(paymentId) : Promise.resolve(null),
      supabaseSalesService.getById(actor, input.sale_id),
    ]);

    if (!payment) {
      throw new ServiceError('Payment recorded, but receipt details could not be loaded.', 500);
    }
    if (!sale) {
      throw new ServiceError('Sale record not found after payment.', 404, 'P0002');
    }

    return {
      payment,
      sale,
      ...(resultObj.warranty_created && buildWarrantyStub(sale)
        ? { warranty_created: buildWarrantyStub(sale) }
        : {}),
    };
  },
};

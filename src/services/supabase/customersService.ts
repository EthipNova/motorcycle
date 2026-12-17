import { supabase } from '@/lib/supabase';
import type { CustomerService } from '@/services/api';
import { ServiceError } from '@/services/mock/store';
import type { CustomerDetailDTO, CustomerListDTO, CustomerSortField } from '@/types';
import { escapeIlikePattern } from './errors';
import { formatLocalDateISO } from './leadsMapper';
import {
  buildCreateCustomerRpcParams,
  buildUpdateCustomerChanges,
  type DbCustomerAdminRow,
  type DbCustomerFollowUpRow,
  type DbCustomerPaymentRow,
  type DbCustomerPurchaseRow,
  type DbCustomerWarrantyRow,
  mapCustomerAdminRowToDTO,
  mapCustomerPaymentRowToDTO,
  mapCustomerPurchaseRowToSaleDTO,
  mapCustomerWarrantyRowToDTO,
  mapSupabaseCustomerError,
} from './customersMapper';
import { handleSupabaseSessionExpired } from './session';

export const CUSTOMERS_ADMIN_COLUMNS =
  'id,full_name,phone,email,address,national_id_no,created_at,updated_at,created_by_name,balance_owed,vins,next_follow_up_date,next_follow_up_note';

export const CUSTOMER_FOLLOW_UPS_COLUMNS =
  'id,customer_id,note,due_date,done_at,done_by_name,created_at';

export const CUSTOMER_PURCHASES_COLUMNS =
  'sale_id,sale_no,customer_id,motorcycle_id,brand,model_name,color,year,vin,list_price,discount,final_price,status,discount_approval,created_at,paid,balance';

export const CUSTOMER_PAYMENTS_COLUMNS =
  'id,sale_id,customer_id,receipt_no,amount,method,reference_no,paid_at,received_by_name,is_refund';

export const CUSTOMER_WARRANTIES_COLUMNS =
  'id,sale_id,customer_id,brand,model_name,vin,start_date,end_date,status,terms';

const CUSTOMER_SORT_MAP: Record<CustomerSortField, string> = {
  created_at: 'created_at',
  full_name: 'full_name',
  balance_owed: 'balance_owed',
  follow_up_date: 'next_follow_up_date',
};

function handleError(err: unknown): never {
  throw mapSupabaseCustomerError(err, handleSupabaseSessionExpired);
}

export async function fetchCustomerAdminById(id: string): Promise<CustomerListDTO> {
  const { data, error } = await supabase
    .from('customers_admin')
    .select(CUSTOMERS_ADMIN_COLUMNS)
    .eq('id', id)
    .maybeSingle();

  if (error) handleError(error);
  if (!data) {
    throw new ServiceError('Customer record not found.', 404, 'P0002');
  }
  return mapCustomerAdminRowToDTO(data as DbCustomerAdminRow);
}

export const supabaseCustomersService: CustomerService = {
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
      ? CUSTOMER_SORT_MAP[params.sortBy] ?? 'created_at'
      : 'created_at';
    const ascending = params?.sortDir === 'asc';

    let query = supabase
      .from('customers_admin')
      .select(CUSTOMERS_ADMIN_COLUMNS, { count: 'exact' });

    if (params?.search && params.search.trim()) {
      const escaped = escapeIlikePattern(params.search);
      if (escaped) {
        query = query.or(
          `full_name.ilike.%${escaped}%,phone.ilike.%${escaped}%,email.ilike.%${escaped}%,vins.ilike.%${escaped}%`,
        );
      }
    }

    if (sortColumn === 'next_follow_up_date') {
      query = query.order(sortColumn, { ascending, nullsFirst: false });
    } else {
      query = query.order(sortColumn, { ascending });
    }
    if (sortColumn !== 'created_at') {
      query = query.order('created_at', { ascending: false });
    }

    let data: DbCustomerAdminRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    try {
      const res = await query.range(from, to);
      data = (res.data ?? null) as DbCustomerAdminRow[] | null;
      count = res.count ?? null;
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);

    const rows = data ?? [];
    return {
      items: rows.map((r) => mapCustomerAdminRowToDTO(r)),
      totalCount: count ?? rows.length,
      page,
      pageSize,
    };
  },

  async getById(_actor, id): Promise<CustomerDetailDTO | null> {
    let customerRes: { data: unknown; error: unknown };
    let followUpsRes: { data: unknown; error: unknown };
    let purchasesRes: { data: unknown; error: unknown };
    let paymentsRes: { data: unknown; error: unknown };
    let warrantiesRes: { data: unknown; error: unknown };

    try {
      [customerRes, followUpsRes, purchasesRes, paymentsRes, warrantiesRes] =
        await Promise.all([
          supabase
            .from('customers_admin')
            .select(CUSTOMERS_ADMIN_COLUMNS)
            .eq('id', id)
            .maybeSingle(),
          supabase
            .from('customer_follow_ups')
            .select(CUSTOMER_FOLLOW_UPS_COLUMNS)
            .eq('customer_id', id)
            .order('done_at', { ascending: true, nullsFirst: true })
            .order('due_date', { ascending: true, nullsFirst: false })
            .order('created_at', { ascending: false }),
          supabase
            .from('customer_purchases')
            .select(CUSTOMER_PURCHASES_COLUMNS)
            .eq('customer_id', id)
            .order('created_at', { ascending: false }),
          supabase
            .from('customer_payments')
            .select(CUSTOMER_PAYMENTS_COLUMNS)
            .eq('customer_id', id)
            .order('paid_at', { ascending: false }),
          supabase
            .from('customer_warranties')
            .select(CUSTOMER_WARRANTIES_COLUMNS)
            .eq('customer_id', id)
            .order('end_date', { ascending: false }),
        ]);
    } catch (err) {
      handleError(err);
    }

    if (customerRes.error) handleError(customerRes.error);
    if (followUpsRes.error) handleError(followUpsRes.error);
    if (purchasesRes.error) handleError(purchasesRes.error);
    if (paymentsRes.error) handleError(paymentsRes.error);
    if (warrantiesRes.error) handleError(warrantiesRes.error);

    if (!customerRes.data) return null;

    const customerRow = customerRes.data as DbCustomerAdminRow;
    const followUpRows = (followUpsRes.data ?? []) as DbCustomerFollowUpRow[];
    const purchaseRows = (purchasesRes.data ?? []) as DbCustomerPurchaseRow[];
    const paymentRows = (paymentsRes.data ?? []) as DbCustomerPaymentRow[];
    const warrantyRows = (warrantiesRes.data ?? []) as DbCustomerWarrantyRow[];

    const customer = mapCustomerAdminRowToDTO(customerRow, followUpRows);
    const sales = purchaseRows.map((p) =>
      mapCustomerPurchaseRowToSaleDTO(p, customer.full_name, customer.phone),
    );

    const purchaseLookup = new Map<
      string,
      { saleNo: string; vin: string; bikeLabel: string }
    >();
    for (const s of sales) {
      purchaseLookup.set(s.id, {
        saleNo: s.sale_no,
        vin: s.bike_vin,
        bikeLabel: s.bike_label,
      });
    }

    const payments = paymentRows.map((p) =>
      mapCustomerPaymentRowToDTO(p, customer.full_name, purchaseLookup),
    );
    const warranties = warrantyRows.map((w) =>
      mapCustomerWarrantyRowToDTO(w, customer.full_name, customer.phone),
    );

    return {
      customer,
      sales,
      payments,
      warranties,
    };
  },

  async create(_actor, input) {
    const rpcParams = buildCreateCustomerRpcParams(input);
    let data: unknown = null;
    let error: unknown = null;

    try {
      const res = await supabase.rpc('customers_create', rpcParams);
      data = res.data;
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);

    const createdId =
      typeof data === 'string'
        ? data
        : data && typeof data === 'object' && 'id' in data
          ? String((data as { id: unknown }).id)
          : '';

    if (!createdId) {
      throw new ServiceError('Customer was created, but no ID was returned.', 500);
    }
    return fetchCustomerAdminById(createdId);
  },

  async update(_actor, id, patch) {
    const current = await fetchCustomerAdminById(id);
    const changes = buildUpdateCustomerChanges(current, patch);

    if (Object.keys(changes).length === 0) {
      return current;
    }

    let error: unknown = null;
    try {
      const res = await supabase.rpc('customers_update', {
        p_id: id,
        p_changes: changes,
      });
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);
    return fetchCustomerAdminById(id);
  },

  async addFollowUp(actor, customerId, input) {
    const note = input.note.trim();
    if (!note) {
      throw new ServiceError('Follow-up note is required.', 400, '23514');
    }
    const dueDate = input.due_date?.trim() || formatLocalDateISO();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      throw new ServiceError('Valid follow-up date (YYYY-MM-DD) is required.', 400, '22P02');
    }

    let error: unknown = null;
    try {
      const res = await supabase.rpc('customers_add_follow_up', {
        p_customer_id: customerId,
        p_note: note,
        p_due_date: dueDate,
      });
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);

    const detail = await this.getById(actor, customerId);
    if (!detail) {
      throw new ServiceError('Customer record not found.', 404, 'P0002');
    }
    return detail;
  },

  async completeFollowUp(actor, customerId, entryId) {
    let error: unknown = null;
    try {
      const res = await supabase.rpc('customers_complete_follow_up', {
        p_id: entryId,
      });
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);

    const detail = await this.getById(actor, customerId);
    if (!detail) {
      throw new ServiceError('Customer record not found.', 404, 'P0002');
    }
    return detail;
  },

  async toggleFollowUpDone(actor, customerId, entryId) {
    return this.completeFollowUp(actor, customerId, entryId);
  },
};

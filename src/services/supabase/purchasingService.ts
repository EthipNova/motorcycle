import { appConfig } from '@/config/app';
import { supabase } from '@/lib/supabase';
import type { PurchasingService } from '@/services/api';
import { ServiceError } from '@/services/mock/store';
import type {
  MotorcycleDTO,
  PurchaseOrderSortField,
  ReceivingBikeDTO,
  ReceivingSortField,
  SupplierSortField,
} from '@/types';
import { escapeIlikePattern } from './errors';
import type { DbModelLookupRow, DbSupplierLookupRow } from './inventoryMapper';
import { supabaseMotorcycleService } from './inventoryService';
import {
  buildCreatePORpcParams,
  buildCreateSupplierRpcParams,
  buildReceiveBikeRpcParams,
  buildRecordSupplierPaymentRpcParams,
  buildSetPOStatusRpcParams,
  buildSetSupplierActiveRpcParams,
  buildUpdatePOChanges,
  buildUpdateSupplierChanges,
  type DbPurchaseOrderAdminRow,
  type DbPurchaseOrderBikeRow,
  type DbPurchaseOrderLineAdminRow,
  type DbReceivingQueueRow,
  type DbSupplierAdminRow,
  type DbSupplierPaymentAdminRow,
  mapPOAdminRowToDTO,
  mapPurchasingLookups,
  mapReceivingQueueRowToDTO,
  mapSupabasePurchasingError,
  mapSupabaseReceivingError,
  mapSupabaseSupplierError,
  mapSupplierAdminRowToDTO,
  mapSupplierPaymentAdminRowToDTO,
  toDbPOStatus,
} from './purchasingMapper';
import { handleSupabaseSessionExpired } from './session';

export const SUPPLIERS_ADMIN_COLUMNS =
  'id,name,contact_person,phone,email,address,notes,is_active,deactivation_reason,created_at,po_count,total_ordered,total_paid,balance_owed,last_order_date';

export const PURCHASE_ORDERS_ADMIN_COLUMNS =
  'id,po_number,supplier_id,supplier_name,status,order_date,notes,cancelled_reason,created_by_name,created_at,updated_at,total,paid,balance,units_ordered,units_registered,units_received';

export const PURCHASE_ORDER_LINES_ADMIN_COLUMNS =
  'id,po_id,model_id,brand,model_name,quantity,unit_cost,line_total,registered,received';

export const PURCHASE_ORDER_BIKES_COLUMNS =
  'id,po_id,vin,engine_no,brand,model_name,color,year,status,location,arrived_on';

export const SUPPLIER_PAYMENTS_ADMIN_COLUMNS =
  'id,po_id,po_number,supplier_id,supplier_name,amount,method,reference_no,paid_at,paid_on,note,recorded_by_name';

export const RECEIVING_QUEUE_COLUMNS =
  'id,vin,engine_no,model_id,brand,model_name,color,year,status,location,condition_note,po_id,po_number,supplier_id,supplier_name,created_at,updated_at';

const SUPPLIER_SORT_MAP: Record<SupplierSortField, string> = {
  name: 'name',
  po_count: 'po_count',
  total_ordered: 'total_ordered',
  balance_owed: 'balance_owed',
  is_active: 'is_active',
  created_at: 'created_at',
};

const PO_SORT_MAP: Record<PurchaseOrderSortField, string> = {
  order_date: 'order_date',
  po_number: 'po_number',
  supplier_name: 'supplier_name',
  status: 'status',
  total: 'total',
  paid: 'paid',
  balance: 'balance',
};

const RECEIVING_SORT_MAP: Record<ReceivingSortField, string> = {
  created_at: 'created_at',
  vin: 'vin',
  model_name: 'model_name',
  supplier_name: 'supplier_name',
  po_number: 'po_number',
  status: 'status',
};

function handleSupplierError(err: unknown): never {
  throw mapSupabaseSupplierError(err, handleSupabaseSessionExpired);
}

function handlePurchasingError(err: unknown): never {
  throw mapSupabasePurchasingError(err, handleSupabaseSessionExpired);
}

function handleReceivingError(err: unknown): never {
  throw mapSupabaseReceivingError(err, handleSupabaseSessionExpired);
}

async function fetchSupplierByIdOrThrow(id: string) {
  const { data, error } = await supabase
    .from('suppliers_admin')
    .select(SUPPLIERS_ADMIN_COLUMNS)
    .eq('id', id)
    .maybeSingle();

  if (error) handleSupplierError(error);
  if (!data) {
    throw new ServiceError('Supplier record not found.', 404, 'P0002');
  }
  return mapSupplierAdminRowToDTO(data as DbSupplierAdminRow);
}

export const supabasePurchasingService: PurchasingService = {
  async listSuppliers(actor) {
    const res = await this.listSuppliersPaged(actor, { page: 0, pageSize: 200 });
    return res.items;
  },

  async listSuppliersPaged(_actor, params) {
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const sortColumn = params?.sortBy
      ? SUPPLIER_SORT_MAP[params.sortBy] ?? 'name'
      : 'name';
    const ascending = params?.sortDir ? params.sortDir === 'asc' : sortColumn === 'name';

    let query = supabase
      .from('suppliers_admin')
      .select(SUPPLIERS_ADMIN_COLUMNS, { count: 'exact' });

    if (params?.status === 'active') {
      query = query.eq('is_active', true);
    } else if (params?.status === 'deactivated') {
      query = query.eq('is_active', false);
    }

    if (params?.search && params.search.trim()) {
      const escaped = escapeIlikePattern(params.search);
      if (escaped) {
        query = query.or(
          `name.ilike.%${escaped}%,contact_person.ilike.%${escaped}%,phone.ilike.%${escaped}%,email.ilike.%${escaped}%`,
        );
      }
    }

    query = query.order(sortColumn, { ascending });
    if (sortColumn !== 'name') {
      query = query.order('name', { ascending: true });
    }

    let data: DbSupplierAdminRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    try {
      const res = await query.range(from, to);
      data = (res.data ?? null) as DbSupplierAdminRow[] | null;
      count = res.count ?? null;
      error = res.error;
    } catch (err) {
      handleSupplierError(err);
    }

    if (error) handleSupplierError(error);
    const rows = data ?? [];
    return {
      items: rows.map(mapSupplierAdminRowToDTO),
      totalCount: count ?? rows.length,
      page,
      pageSize,
    };
  },

  async getSupplierById(_actor, id) {
    let supRes: { data: unknown; error: unknown };
    let posRes: { data: unknown; error: unknown };
    let payRes: { data: unknown; error: unknown };

    try {
      [supRes, posRes, payRes] = await Promise.all([
        supabase
          .from('suppliers_admin')
          .select(SUPPLIERS_ADMIN_COLUMNS)
          .eq('id', id)
          .maybeSingle(),
        supabase
          .from('purchase_orders_admin')
          .select(PURCHASE_ORDERS_ADMIN_COLUMNS)
          .eq('supplier_id', id)
          .order('order_date', { ascending: false })
          .order('created_at', { ascending: false })
          .range(0, 199),
        supabase
          .from('supplier_payments_admin')
          .select(SUPPLIER_PAYMENTS_ADMIN_COLUMNS)
          .eq('supplier_id', id)
          .order('paid_at', { ascending: false })
          .range(0, 199),
      ]);
    } catch (err) {
      handleSupplierError(err);
    }

    if (supRes.error) handleSupplierError(supRes.error);
    if (!supRes.data) return null;
    if (posRes.error) handlePurchasingError(posRes.error);
    if (payRes.error) handlePurchasingError(payRes.error);

    const supplier = mapSupplierAdminRowToDTO(supRes.data as DbSupplierAdminRow);
    const purchase_orders = ((posRes.data ?? []) as DbPurchaseOrderAdminRow[]).map((row) =>
      mapPOAdminRowToDTO(row),
    );
    const payments = ((payRes.data ?? []) as DbSupplierPaymentAdminRow[]).map(
      mapSupplierPaymentAdminRowToDTO,
    );

    return { supplier, purchase_orders, payments };
  },

  async createSupplier(_actor, input) {
    const params = buildCreateSupplierRpcParams(input);
    let newId: string | null = null;
    let error: unknown = null;

    try {
      const res = await supabase.rpc('suppliers_create', params);
      newId = typeof res.data === 'string' ? res.data : null;
      error = res.error;
    } catch (err) {
      handleSupplierError(err);
    }

    if (error) handleSupplierError(error);
    if (!newId) {
      throw new ServiceError('Failed to create supplier.', 500);
    }

    return fetchSupplierByIdOrThrow(newId);
  },

  async updateSupplier(actor, id, patch) {
    const current = await this.getSupplierById(actor, id);
    if (!current) {
      throw new ServiceError('Supplier record not found.', 404, 'P0002');
    }

    const changes = buildUpdateSupplierChanges(current.supplier, patch);
    if (Object.keys(changes).length === 0) {
      return current.supplier;
    }

    let error: unknown = null;
    try {
      const res = await supabase.rpc('suppliers_update', {
        p_id: id,
        p_changes: changes,
      });
      error = res.error;
    } catch (err) {
      handleSupplierError(err);
    }

    if (error) handleSupplierError(error);
    return fetchSupplierByIdOrThrow(id);
  },

  async deactivateSupplier(_actor, id, reason) {
    const params = buildSetSupplierActiveRpcParams(id, false, reason);
    let error: unknown = null;
    try {
      const res = await supabase.rpc('suppliers_set_active', params);
      error = res.error;
    } catch (err) {
      handleSupplierError(err);
    }
    if (error) handleSupplierError(error);
    return fetchSupplierByIdOrThrow(id);
  },

  async reactivateSupplier(_actor, id, reason) {
    const params = buildSetSupplierActiveRpcParams(id, true, reason);
    let error: unknown = null;
    try {
      const res = await supabase.rpc('suppliers_set_active', params);
      error = res.error;
    } catch (err) {
      handleSupplierError(err);
    }
    if (error) handleSupplierError(error);
    return fetchSupplierByIdOrThrow(id);
  },

  async addSupplierAttachment() {
    throw new ServiceError('File uploads are not connected yet.', 400);
  },

  async getPurchasingLookups() {
    let supRes: { data: unknown; error: unknown };
    let mdlRes: { data: unknown; error: unknown };

    try {
      [supRes, mdlRes] = await Promise.all([
        supabase
          .from('suppliers_lookup')
          .select('id,name,is_active')
          .eq('is_active', true)
          .order('name', { ascending: true }),
        supabase
          .from('models_lookup')
          .select('id,brand,name,engine_cc,warranty_months,photo_path,is_active,default_price')
          .eq('is_active', true)
          .order('brand', { ascending: true })
          .order('name', { ascending: true }),
      ]);
    } catch (err) {
      handlePurchasingError(err);
    }

    if (supRes.error) handlePurchasingError(supRes.error);
    if (mdlRes.error) handlePurchasingError(mdlRes.error);

    return mapPurchasingLookups(
      (supRes.data ?? []) as DbSupplierLookupRow[],
      (mdlRes.data ?? []) as DbModelLookupRow[],
    );
  },

  async listPOs(actor) {
    const res = await this.listPOsPaged(actor, { page: 0, pageSize: 200 });
    return res.items;
  },

  async listPOsPaged(_actor, params) {
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const sortColumn = params?.sortBy
      ? PO_SORT_MAP[params.sortBy] ?? 'order_date'
      : 'order_date';
    const ascending = params?.sortDir === 'asc';

    let query = supabase
      .from('purchase_orders_admin')
      .select(PURCHASE_ORDERS_ADMIN_COLUMNS, { count: 'exact' });

    if (params?.status) {
      query = query.eq('status', toDbPOStatus(params.status));
    }
    if (params?.supplierId && params.supplierId !== 'all') {
      query = query.eq('supplier_id', params.supplierId);
    }
    if (params?.startDate) {
      query = query.gte('order_date', params.startDate);
    }
    if (params?.endDate) {
      query = query.lte('order_date', params.endDate);
    }
    if (params?.search && params.search.trim()) {
      const escaped = escapeIlikePattern(params.search);
      if (escaped) {
        query = query.or(
          `po_number.ilike.%${escaped}%,supplier_name.ilike.%${escaped}%`,
        );
      }
    }

    query = query.order(sortColumn, { ascending });
    if (sortColumn !== 'created_at') {
      query = query.order('created_at', { ascending: false });
    }

    let data: DbPurchaseOrderAdminRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    try {
      const res = await query.range(from, to);
      data = (res.data ?? null) as DbPurchaseOrderAdminRow[] | null;
      count = res.count ?? null;
      error = res.error;
    } catch (err) {
      handlePurchasingError(err);
    }

    if (error) handlePurchasingError(error);
    const rows = data ?? [];
    return {
      items: rows.map((row) => mapPOAdminRowToDTO(row)),
      totalCount: count ?? rows.length,
      page,
      pageSize,
    };
  },

  async getPOById(_actor, id) {
    let poRes: { data: unknown; error: unknown };
    let linesRes: { data: unknown; error: unknown };
    let bikesRes: { data: unknown; error: unknown };
    let paymentsRes: { data: unknown; error: unknown };

    try {
      [poRes, linesRes, bikesRes, paymentsRes] = await Promise.all([
        supabase
          .from('purchase_orders_admin')
          .select(PURCHASE_ORDERS_ADMIN_COLUMNS)
          .eq('id', id)
          .maybeSingle(),
        supabase
          .from('purchase_order_lines_admin')
          .select(PURCHASE_ORDER_LINES_ADMIN_COLUMNS)
          .eq('po_id', id)
          .order('brand', { ascending: true })
          .order('model_name', { ascending: true }),
        supabase
          .from('purchase_order_bikes')
          .select(PURCHASE_ORDER_BIKES_COLUMNS)
          .eq('po_id', id)
          .order('vin', { ascending: true }),
        supabase
          .from('supplier_payments_admin')
          .select(SUPPLIER_PAYMENTS_ADMIN_COLUMNS)
          .eq('po_id', id)
          .order('paid_at', { ascending: false }),
      ]);
    } catch (err) {
      handlePurchasingError(err);
    }

    if (poRes.error) handlePurchasingError(poRes.error);
    if (!poRes.data) return null;
    if (linesRes.error) handlePurchasingError(linesRes.error);
    if (bikesRes.error) handlePurchasingError(bikesRes.error);
    if (paymentsRes.error) handlePurchasingError(paymentsRes.error);

    return mapPOAdminRowToDTO(
      poRes.data as DbPurchaseOrderAdminRow,
      (linesRes.data ?? []) as DbPurchaseOrderLineAdminRow[],
      (bikesRes.data ?? []) as DbPurchaseOrderBikeRow[],
      (paymentsRes.data ?? []) as DbSupplierPaymentAdminRow[],
    );
  },

  async createPO(actor, input) {
    const params = buildCreatePORpcParams(input);
    let result: { id?: string; po_number?: string } | null = null;
    let error: unknown = null;

    try {
      const res = await supabase.rpc('purchasing_create_po', params);
      result = (res.data ?? null) as { id?: string; po_number?: string } | null;
      error = res.error;
    } catch (err) {
      handlePurchasingError(err);
    }

    if (error) handlePurchasingError(error);
    if (!result?.id) {
      throw new ServiceError('Failed to create purchase order.', 500);
    }

    const created = await this.getPOById(actor, result.id);
    if (!created) {
      throw new ServiceError('Created purchase order could not be loaded.', 404, 'P0002');
    }
    return created;
  },

  async updatePO(actor, id, patch) {
    const existing = await this.getPOById(actor, id);
    if (!existing) {
      throw new ServiceError('Purchase order record not found.', 404, 'P0002');
    }

    const changes = buildUpdatePOChanges(existing, patch);
    if (Object.keys(changes).length === 0) {
      return existing;
    }

    let error: unknown = null;
    try {
      const res = await supabase.rpc('purchasing_update_po', {
        p_id: id,
        p_changes: changes,
      });
      error = res.error;
    } catch (err) {
      handlePurchasingError(err);
    }

    if (error) handlePurchasingError(error);
    const updated = await this.getPOById(actor, id);
    if (!updated) {
      throw new ServiceError('Purchase order record not found.', 404, 'P0002');
    }
    return updated;
  },

  async markPOInTransit(actor, id) {
    const params = buildSetPOStatusRpcParams(id, 'in_transit');
    let error: unknown = null;
    try {
      const res = await supabase.rpc('purchasing_set_po_status', params);
      error = res.error;
    } catch (err) {
      handlePurchasingError(err);
    }
    if (error) handlePurchasingError(error);
    const updated = await this.getPOById(actor, id);
    if (!updated) {
      throw new ServiceError('Purchase order record not found.', 404, 'P0002');
    }
    return updated;
  },

  async cancelPO(actor, id, reason) {
    const params = buildSetPOStatusRpcParams(id, 'cancelled', reason);
    let error: unknown = null;
    try {
      const res = await supabase.rpc('purchasing_set_po_status', params);
      error = res.error;
    } catch (err) {
      handlePurchasingError(err);
    }
    if (error) handlePurchasingError(error);
    const updated = await this.getPOById(actor, id);
    if (!updated) {
      throw new ServiceError('Purchase order record not found.', 404, 'P0002');
    }
    return updated;
  },

  async addPOAttachment() {
    throw new ServiceError('File uploads are not connected yet.', 400);
  },

  async recordSupplierPayment(_actor, input) {
    const params = buildRecordSupplierPaymentRpcParams(input);
    let result: { payment_id?: string; po_id?: string; paid?: number; balance?: number } | null = null;
    let error: unknown = null;

    try {
      const res = await supabase.rpc('purchasing_record_payment', params);
      result = (res.data ?? null) as {
        payment_id?: string;
        po_id?: string;
        paid?: number;
        balance?: number;
      } | null;
      error = res.error;
    } catch (err) {
      handlePurchasingError(err);
    }

    if (error) handlePurchasingError(error);
    if (!result?.payment_id) {
      throw new ServiceError('Failed to record supplier payment.', 500);
    }

    const { data, error: fetchError } = await supabase
      .from('supplier_payments_admin')
      .select(SUPPLIER_PAYMENTS_ADMIN_COLUMNS)
      .eq('id', result.payment_id)
      .maybeSingle();

    if (fetchError) handlePurchasingError(fetchError);
    if (data) {
      return mapSupplierPaymentAdminRowToDTO(data as DbSupplierPaymentAdminRow);
    }

    return {
      id: result.payment_id,
      supplier_id: input.supplier_id,
      po_id: input.po_id,
      amount: params.p_amount,
      method: params.p_method,
      ...(params.p_reference_no ? { reference_no: params.p_reference_no } : {}),
      paid_at: params.p_paid_at,
      recorded_by: '',
      recorded_by_name: 'Staff',
      ...(params.p_note ? { note: params.p_note } : {}),
      supplier_name: '',
      po_number: '',
    };
  },

  async listReceivingQueue(actor) {
    const res = await this.listReceivingQueuePaged(actor, { page: 0, pageSize: 200 });
    return res.items;
  },

  async listReceivingQueuePaged(_actor, params) {
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const sortColumn = params?.sortBy
      ? RECEIVING_SORT_MAP[params.sortBy] ?? 'created_at'
      : 'created_at';
    const ascending = params?.sortDir === 'asc';

    let query = supabase
      .from('receiving_queue')
      .select(RECEIVING_QUEUE_COLUMNS, { count: 'exact' });

    if (params?.status) {
      query = query.eq('status', params.status === 'In Transit' ? 'in_transit' : 'ordered');
    }
    if (params?.supplierId && params.supplierId !== 'all') {
      query = query.eq('supplier_id', params.supplierId);
    }
    if (params?.search && params.search.trim()) {
      const escaped = escapeIlikePattern(params.search);
      if (escaped) {
        query = query.or(
          `vin.ilike.%${escaped}%,engine_no.ilike.%${escaped}%,po_number.ilike.%${escaped}%`,
        );
      }
    }

    query = query.order(sortColumn, { ascending });
    if (sortColumn !== 'created_at') {
      query = query.order('created_at', { ascending: false });
    }

    let data: DbReceivingQueueRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    try {
      const res = await query.range(from, to);
      data = (res.data ?? null) as DbReceivingQueueRow[] | null;
      count = res.count ?? null;
      error = res.error;
    } catch (err) {
      handleReceivingError(err);
    }

    if (error) handleReceivingError(error);
    const rows = data ?? [];
    return {
      items: rows.map(mapReceivingQueueRowToDTO),
      totalCount: count ?? rows.length,
      page,
      pageSize,
    };
  },

  async getReceivingFilterOptions() {
    let data: { supplier_id: string | null; supplier_name: string | null }[] | null = null;
    let error: unknown = null;

    try {
      const res = await supabase
        .from('receiving_queue')
        .select('supplier_id,supplier_name')
        .range(0, 499);
      data = (res.data ?? null) as
        | { supplier_id: string | null; supplier_name: string | null }[]
        | null;
      error = res.error;
    } catch (err) {
      handleReceivingError(err);
    }

    if (error) handleReceivingError(error);
    const seen = new Map<string, { id: string; name: string }>();
    for (const row of data ?? []) {
      if (row.supplier_id && row.supplier_name && !seen.has(row.supplier_id)) {
        seen.set(row.supplier_id, { id: row.supplier_id, name: row.supplier_name });
      }
    }
    return {
      suppliers: Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name)),
    };
  },

  async markBikeInTransit(actor, bikeId, note) {
    const detail = await supabaseMotorcycleService.changeStatus(
      actor,
      bikeId,
      'In Transit',
      note,
    );
    const bike = detail.bike;
    const dto: ReceivingBikeDTO = {
      id: bike.id,
      vin: bike.vin,
      engine_no: bike.engine_no,
      model_id: bike.model_id,
      brand: bike.brand,
      model_name: bike.model_name,
      color: bike.color,
      year: bike.year,
      status: 'In Transit',
      location: bike.location,
      ...(bike.condition_note ? { condition_note: bike.condition_note } : {}),
      ...(bike.po_id ? { po_id: bike.po_id } : {}),
      ...(bike.po_number ? { po_number: bike.po_number } : {}),
      ...(bike.supplier_id ? { supplier_id: bike.supplier_id } : {}),
      ...(bike.supplier_name ? { supplier_name: bike.supplier_name } : {}),
      created_at: bike.created_at,
    };
    return dto;
  },

  async receiveBike(actor, bikeId, input) {
    const params = buildReceiveBikeRpcParams(bikeId, input);
    let error: unknown = null;

    try {
      const res = await supabase.rpc('receiving_receive_bike', params);
      error = res.error;
    } catch (err) {
      handleReceivingError(err);
    }

    if (error) handleReceivingError(error);

    if (actor.role !== 'storekeeper') {
      try {
        const detail = await supabaseMotorcycleService.getById(actor, bikeId);
        if (detail) return detail.bike;
      } catch {
        // Return confirmed Storekeeper-safe DTO fallback below
      }
    }

    const receivedDto: MotorcycleDTO = {
      id: bikeId,
      vin: params.p_vin,
      engine_no: params.p_engine_no,
      model_id: '',
      brand: appConfig.brand.name,
      model_name: 'Motorcycle',
      engine_cc: 0,
      body_type: 'sport',
      color: '',
      year: new Date().getFullYear(),
      status: 'In Stock',
      location: params.p_location,
      arrived_on: params.p_arrived_on,
      ...(params.p_condition_note ? { condition_note: params.p_condition_note } : {}),
      show_on_website: false,
      photos: [],
      attachments: [],
      created_at: new Date().toISOString(),
    };
    return receivedDto;
  },
};

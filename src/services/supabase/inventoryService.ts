import { supabase } from '@/lib/supabase';
import type { MotorcycleService } from '@/services/api';
import { ServiceError } from '@/services/mock/store';
import type { InventorySortField } from '@/types';
import { handleSupabaseSessionExpired } from './session';
import {
  buildAddBikeRpcPayload,
  buildUpdateBikeChanges,
  type DbInventoryEventRow,
  type DbInventoryRow,
  type DbModelLookupRow,
  type DbPOLineLookupRow,
  type DbPOLookupRow,
  type DbSupplierLookupRow,
  escapeIlikePattern,
  mapFormLookups,
  mapInventoryEventRow,
  mapInventoryRowToDTO,
  mapInventoryRowToModelInfo,
  mapSupabaseInventoryError,
  toDbBikeStatus,
} from './inventoryMapper';

const INVENTORY_VIEW_COLUMNS =
  'id,vin,engine_no,model_id,brand,model_name,engine_cc,warranty_months,model_photo_path,color,year,status,location,condition_note,show_on_website,arrived_on,list_price,cost,supplier_id,supplier_name,po_id,po_number,created_at,updated_at';

const INVENTORY_EVENT_COLUMNS =
  'id,motorcycle_id,from_status,to_status,note,created_at,changed_by_name';

const SORT_COLUMN_MAP: Record<InventorySortField, string> = {
  created_at: 'created_at',
  list_price: 'list_price',
  year: 'year',
  arrived_on: 'arrived_on',
  status: 'status',
  location: 'location',
  brand: 'brand',
};

function handleError(err: unknown): never {
  throw mapSupabaseInventoryError(err, handleSupabaseSessionExpired);
}

export const supabaseMotorcycleService: MotorcycleService = {
  async list(_actor, filters) {
    const res = await this.listPaged(_actor, {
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
      ? SORT_COLUMN_MAP[params.sortBy] ?? 'created_at'
      : 'created_at';
    const ascending = params?.sortDir === 'asc';

    let query = supabase
      .from('inventory')
      .select(INVENTORY_VIEW_COLUMNS, { count: 'exact' });

    if (params?.status) {
      query = query.eq('status', toDbBikeStatus(params.status));
    }
    if (params?.brand && params.brand !== 'all') {
      query = query.eq('brand', params.brand);
    }
    if (params?.modelId && params.modelId !== 'all') {
      query = query.eq('model_id', params.modelId);
    }
    if (params?.location && params.location !== 'all') {
      query = query.eq('location', params.location);
    }
    if (params?.year) {
      query = query.eq('year', params.year);
    }
    if (params?.search && params.search.trim()) {
      const escaped = escapeIlikePattern(params.search);
      if (escaped) {
        query = query.or(`vin.ilike.%${escaped}%,engine_no.ilike.%${escaped}%`);
      }
    }

    let data: DbInventoryRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    try {
      const result = await query
        .order(sortColumn, { ascending, nullsFirst: false })
        .order('id', { ascending: true })
        .range(from, to);
      data = result.data as DbInventoryRow[] | null;
      count = result.count;
      error = result.error;
    } catch (err) {
      handleError(err);
    }

    if (error) {
      handleError(error);
    }

    const rows = data ?? [];
    return {
      items: rows.map(mapInventoryRowToDTO),
      totalCount: count ?? rows.length,
      page,
      pageSize,
    };
  },

  async getFilterOptions() {
    let data: { brand: string | null; location: string | null; year: number | null }[] | null =
      null;
    let error: unknown = null;

    try {
      const res = await supabase
        .from('inventory')
        .select('brand,location,year');
      data = res.data as
        | { brand: string | null; location: string | null; year: number | null }[]
        | null;
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) {
      handleError(error);
    }

    const rows = data ?? [];
    const brands = Array.from(
      new Set(rows.map((r) => r.brand).filter((v): v is string => Boolean(v))),
    ).sort();
    const locations = Array.from(
      new Set(rows.map((r) => r.location).filter((v): v is string => Boolean(v))),
    ).sort();
    const years = Array.from(
      new Set(rows.map((r) => r.year).filter((v): v is number => typeof v === 'number')),
    ).sort((a, b) => b - a);

    return { brands, locations, years };
  },

  async getFormLookups() {
    try {
      const [modelsRes, suppliersRes, posRes, poLinesRes] = await Promise.all([
        supabase
          .from('models_lookup')
          .select('id,brand,name,engine_cc,warranty_months,photo_path,is_active,default_price')
          .eq('is_active', true)
          .order('brand', { ascending: true })
          .order('name', { ascending: true }),
        supabase
          .from('suppliers_lookup')
          .select('id,name,is_active')
          .eq('is_active', true)
          .order('name', { ascending: true }),
        supabase
          .from('po_lookup')
          .select('id,po_number,supplier_id,supplier_name,status,order_date')
          .order('order_date', { ascending: false }),
        supabase
          .from('po_lines_lookup')
          .select('id,po_id,model_id,quantity,unit_cost,registered'),
      ]);

      if (modelsRes.error) handleError(modelsRes.error);
      if (suppliersRes.error) handleError(suppliersRes.error);
      if (posRes.error) handleError(posRes.error);
      if (poLinesRes.error) handleError(poLinesRes.error);

      return mapFormLookups({
        models: (modelsRes.data ?? []) as DbModelLookupRow[],
        suppliers: (suppliersRes.data ?? []) as DbSupplierLookupRow[],
        purchaseOrders: (posRes.data ?? []) as DbPOLookupRow[],
        poLines: (poLinesRes.data ?? []) as DbPOLineLookupRow[],
      });
    } catch (err) {
      handleError(err);
    }
  },

  async getById(_actor, id) {
    let bikeRow: DbInventoryRow | null = null;
    let eventsRows: DbInventoryEventRow[] | null = null;

    try {
      const [bikeRes, eventsRes] = await Promise.all([
        supabase
          .from('inventory')
          .select(INVENTORY_VIEW_COLUMNS)
          .eq('id', id)
          .maybeSingle(),
        supabase
          .from('inventory_events')
          .select(INVENTORY_EVENT_COLUMNS)
          .eq('motorcycle_id', id)
          .order('created_at', { ascending: false }),
      ]);

      if (bikeRes.error) handleError(bikeRes.error);
      if (!bikeRes.data) return null;
      if (eventsRes.error) handleError(eventsRes.error);

      bikeRow = bikeRes.data as DbInventoryRow;
      eventsRows = (eventsRes.data ?? []) as DbInventoryEventRow[];
    } catch (err) {
      handleError(err);
    }

    return {
      bike: mapInventoryRowToDTO(bikeRow),
      events: eventsRows.map(mapInventoryEventRow),
      model: mapInventoryRowToModelInfo(bikeRow),
    };
  },

  async create(actor, input) {
    const rpcPayload = buildAddBikeRpcPayload(actor.role, input);

    let newBikeId: string | null = null;
    let rpcError: unknown = null;
    try {
      const res = await supabase.rpc('inventory_add_bike', rpcPayload);
      newBikeId = typeof res.data === 'string' ? res.data : null;
      rpcError = res.error;
    } catch (err) {
      handleError(err);
    }

    if (rpcError) {
      handleError(rpcError);
    }
    if (!newBikeId) {
      throw new ServiceError('Failed to create motorcycle record.', 500);
    }

    const { data, error } = await supabase
      .from('inventory')
      .select(INVENTORY_VIEW_COLUMNS)
      .eq('id', newBikeId)
      .maybeSingle();

    if (error) {
      handleError(error);
    }
    if (!data) {
      throw new ServiceError('Created motorcycle could not be loaded.', 404, 'P0002');
    }

    return mapInventoryRowToDTO(data as DbInventoryRow);
  },

  async update(actor, id, patch) {
    const changes = buildUpdateBikeChanges(actor.role, patch);
    if (Object.keys(changes).length === 0) {
      const existing = await this.getById(actor, id);
      if (!existing) throw new ServiceError('Motorcycle record not found.', 404, 'P0002');
      return existing.bike;
    }

    let rpcError: unknown = null;
    try {
      const res = await supabase.rpc('inventory_update_bike', {
        p_id: id,
        p_changes: changes,
      });
      rpcError = res.error;
    } catch (err) {
      handleError(err);
    }

    if (rpcError) {
      handleError(rpcError);
    }

    const { data, error } = await supabase
      .from('inventory')
      .select(INVENTORY_VIEW_COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (error) {
      handleError(error);
    }
    if (!data) {
      throw new ServiceError('Motorcycle record not found.', 404, 'P0002');
    }

    return mapInventoryRowToDTO(data as DbInventoryRow);
  },

  async changeStatus(actor, id, toStatus, note) {
    let rpcError: unknown = null;
    try {
      const res = await supabase.rpc('inventory_change_status', {
        p_id: id,
        p_to: toDbBikeStatus(toStatus),
        p_note: note?.trim() || null,
      });
      rpcError = res.error;
    } catch (err) {
      handleError(err);
    }

    if (rpcError) {
      handleError(rpcError);
    }

    const detail = await this.getById(actor, id);
    if (!detail) {
      throw new ServiceError('Motorcycle record not found.', 404, 'P0002');
    }
    return detail;
  },

  async addAttachment() {
    throw new ServiceError('File uploads are not connected yet.', 400);
  },
};

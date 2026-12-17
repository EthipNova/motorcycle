import { permissions } from '@/config/permissions';
import { ServiceError } from '@/services/mock/store';
import type {
  BikeBodyType,
  InventoryFormLookupsDTO,
  InventoryModelLookupDTO,
  InventoryPOLineLookupDTO,
  InventoryPOLookupDTO,
  InventorySupplierLookupDTO,
  Model,
  ModelStorekeeperDTO,
  MotorcycleDTO,
  MotorcycleEvent,
  MotorcycleNoCostDTO,
  MotorcycleOwnerDTO,
  MotorcycleStatus,
  MotorcycleStoreDTO,
  UserRole,
} from '@/types';

export type DbMotorcycleStatus =
  | 'ordered'
  | 'in_transit'
  | 'in_stock'
  | 'reserved'
  | 'sold'
  | 'returned'
  | 'workshop';

export interface DbInventoryRow {
  id: string;
  vin: string;
  engine_no: string;
  model_id: string;
  brand: string;
  model_name: string;
  engine_cc: number;
  warranty_months: number | null;
  model_photo_path: string | null;
  color: string;
  year: number;
  status: string;
  location: string;
  condition_note: string | null;
  show_on_website: boolean | null;
  arrived_on: string | null;
  list_price: number | null;
  cost: number | null;
  supplier_id: string | null;
  supplier_name: string | null;
  po_id: string | null;
  po_number: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface DbInventoryEventRow {
  id: string;
  motorcycle_id: string;
  from_status: string | null;
  to_status: string;
  note: string | null;
  created_at: string;
  changed_by_name: string | null;
}

export interface DbModelLookupRow {
  id: string;
  brand: string;
  name: string;
  engine_cc: number;
  warranty_months: number | null;
  photo_path: string | null;
  is_active: boolean;
  default_price: number | null;
}

export interface DbSupplierLookupRow {
  id: string;
  name: string;
  is_active: boolean;
}

export interface DbPOLookupRow {
  id: string;
  po_number: string;
  supplier_id: string | null;
  supplier_name: string | null;
  status: string;
  order_date: string | null;
}

export interface DbPOLineLookupRow {
  id: string;
  po_id: string;
  model_id: string;
  quantity: number;
  unit_cost: number | null;
  registered: number | null;
}

const DB_TO_UI_STATUS: Record<string, MotorcycleStatus> = {
  ordered: 'Ordered',
  in_transit: 'In Transit',
  in_stock: 'In Stock',
  reserved: 'Reserved',
  sold: 'Sold',
  returned: 'Returned',
  workshop: 'Workshop',
};

const UI_TO_DB_STATUS: Record<MotorcycleStatus, DbMotorcycleStatus> = {
  Ordered: 'ordered',
  'In Transit': 'in_transit',
  'In Stock': 'in_stock',
  Reserved: 'reserved',
  Sold: 'sold',
  Returned: 'returned',
  Workshop: 'workshop',
};

export function fromDbBikeStatus(raw: string): MotorcycleStatus {
  const key = raw.trim().toLowerCase();
  return DB_TO_UI_STATUS[key] ?? 'Ordered';
}

export function toDbBikeStatus(status: MotorcycleStatus): DbMotorcycleStatus {
  return UI_TO_DB_STATUS[status];
}

import {
  escapeIlikePattern as sharedEscapeIlikePattern,
  mapSupabaseError,
} from './errors';

export const escapeIlikePattern = sharedEscapeIlikePattern;

function inferBodyTypeFromPhoto(photoPath: string | null): BikeBodyType {
  if (photoPath && photoPath.startsWith('bike:')) {
    const [, body] = photoPath.split(':');
    if (
      body === 'sport' ||
      body === 'naked' ||
      body === 'adventure' ||
      body === 'cruiser' ||
      body === 'commuter'
    ) {
      return body;
    }
  }
  return 'sport';
}

/**
 * Maps a row from `public.inventory` into the role-masked frontend MotorcycleDTO.
 * Money columns (`cost`, `list_price`) are already stored as minor-unit integers in
 * Supabase, matching frontend `Money`; `null` masked columns are omitted (never zeroed).
 */
export function mapInventoryRowToDTO(row: DbInventoryRow): MotorcycleDTO {
  const bodyType = inferBodyTypeFromPhoto(row.model_photo_path);
  const photos = row.model_photo_path
    ? [row.model_photo_path]
    : [`bike:${bodyType}:${row.color}:side`];

  const base = {
    id: row.id,
    vin: row.vin,
    engine_no: row.engine_no,
    model_id: row.model_id,
    brand: row.brand,
    model_name: row.model_name,
    engine_cc: row.engine_cc,
    body_type: bodyType,
    color: row.color,
    year: row.year,
    ...(row.supplier_id ? { supplier_id: row.supplier_id } : {}),
    ...(row.supplier_name ? { supplier_name: row.supplier_name } : {}),
    ...(row.po_id ? { po_id: row.po_id } : {}),
    ...(row.po_number ? { po_number: row.po_number } : {}),
    status: fromDbBikeStatus(row.status),
    location: row.location,
    show_on_website: Boolean(row.show_on_website),
    ...(row.arrived_on ? { arrived_on: row.arrived_on } : {}),
    ...(row.condition_note ? { condition_note: row.condition_note } : {}),
    photos,
    // Storage buckets / document uploads are not connected yet for Supabase bikes
    attachments: [],
    created_at: row.created_at,
  };

  if (row.list_price === null || row.list_price === undefined) {
    return base as MotorcycleStoreDTO;
  }

  if (row.cost === null || row.cost === undefined) {
    return {
      ...base,
      list_price: row.list_price,
    } as MotorcycleNoCostDTO;
  }

  return {
    ...base,
    list_price: row.list_price,
    cost: row.cost,
  } as MotorcycleOwnerDTO;
}

export function mapInventoryRowToModelInfo(
  row: DbInventoryRow,
): Model | ModelStorekeeperDTO {
  const base: ModelStorekeeperDTO = {
    id: row.model_id,
    brand: row.brand,
    name: row.model_name,
    engine_cc: row.engine_cc,
    body_type: inferBodyTypeFromPhoto(row.model_photo_path),
    warranty_months: row.warranty_months ?? 12,
    photo: row.model_photo_path ?? '',
    is_active: true,
    created_at: row.created_at,
  };

  if (row.list_price === null || row.list_price === undefined) {
    return base;
  }

  return {
    ...base,
    default_price: row.list_price,
  };
}

export function mapInventoryEventRow(row: DbInventoryEventRow): MotorcycleEvent {
  return {
    id: row.id,
    motorcycle_id: row.motorcycle_id,
    from_status: row.from_status ? fromDbBikeStatus(row.from_status) : null,
    to_status: fromDbBikeStatus(row.to_status),
    changed_by: '',
    changed_by_name: row.changed_by_name?.trim() || 'System',
    ...(row.note ? { note: row.note } : {}),
    created_at: row.created_at,
  };
}

export function mapFormLookups(rows: {
  models: DbModelLookupRow[];
  suppliers: DbSupplierLookupRow[];
  purchaseOrders: DbPOLookupRow[];
  poLines: DbPOLineLookupRow[];
}): InventoryFormLookupsDTO {
  const models: InventoryModelLookupDTO[] = rows.models
    .filter((m) => m.is_active)
    .map((m) => ({
      id: m.id,
      brand: m.brand,
      name: m.name,
      engine_cc: m.engine_cc,
      warranty_months: m.warranty_months ?? 12,
      ...(m.photo_path ? { photo_path: m.photo_path } : {}),
      is_active: m.is_active,
      ...(m.default_price !== null && m.default_price !== undefined
        ? { default_price: m.default_price }
        : {}),
    }));

  const suppliers: InventorySupplierLookupDTO[] = rows.suppliers
    .filter((s) => s.is_active)
    .map((s) => ({
      id: s.id,
      name: s.name,
      is_active: s.is_active,
    }));

  const purchaseOrders: InventoryPOLookupDTO[] = rows.purchaseOrders
    .filter((po) => po.status.trim().toLowerCase() !== 'cancelled')
    .map((po) => ({
      id: po.id,
      po_number: po.po_number,
      ...(po.supplier_id ? { supplier_id: po.supplier_id } : {}),
      ...(po.supplier_name ? { supplier_name: po.supplier_name } : {}),
      status: po.status,
      ...(po.order_date ? { order_date: po.order_date } : {}),
    }));

  const poLines: InventoryPOLineLookupDTO[] = rows.poLines.map((line) => ({
    id: line.id,
    po_id: line.po_id,
    model_id: line.model_id,
    quantity: line.quantity,
    registered: line.registered ?? 0,
    ...(line.unit_cost !== null && line.unit_cost !== undefined
      ? { unit_cost: line.unit_cost }
      : {}),
  }));

  return { models, suppliers, purchaseOrders, poLines };
}

export interface AddBikeInput {
  model_id: string;
  vin: string;
  engine_no: string;
  color: string;
  year: number;
  cost?: number;
  list_price?: number;
  supplier_id?: string;
  po_id?: string;
  status: 'Ordered' | 'In Transit' | 'In Stock';
  location: string;
  arrived_on?: string;
  condition_note?: string;
  show_on_website: boolean;
}

export interface AddBikeRpcParams {
  p_vin: string;
  p_engine_no: string;
  p_model_id: string;
  p_color: string;
  p_year: number;
  p_status: 'ordered' | 'in_transit' | 'in_stock';
  p_location: string;
  p_condition_note: string | null;
  p_show_on_website: boolean;
  p_arrived_on: string | null;
  p_supplier_id?: string | null;
  p_po_id?: string | null;
  p_cost?: number;
  p_list_price?: number;
}

/**
 * Builds role-enforced parameters for `inventory_add_bike`.
 * Storekeeper must select a Purchase Order and NEVER sends `p_cost` or `p_list_price`.
 */
export function buildAddBikeRpcPayload(
  actorRole: UserRole,
  input: AddBikeInput,
): AddBikeRpcParams {
  if (!permissions.canEditInventory(actorRole)) {
    throw new ServiceError('You do not have permission to add motorcycles.', 403, '42501');
  }

  const dbStatus = toDbBikeStatus(input.status);
  if (dbStatus !== 'ordered' && dbStatus !== 'in_transit' && dbStatus !== 'in_stock') {
    throw new ServiceError(
      'Initial status must be Ordered, In Transit, or In Stock.',
      400,
      '23514',
    );
  }

  const isStorekeeper = actorRole === 'storekeeper';
  if (isStorekeeper && !input.po_id) {
    throw new ServiceError(
      'Storekeeper must select a Purchase Order when adding a motorcycle.',
      400,
      '23514',
    );
  }

  const arrivedOn =
    input.arrived_on?.trim() ||
    (dbStatus === 'in_stock' ? new Date().toISOString().slice(0, 10) : null);

  const payload: AddBikeRpcParams = {
    p_vin: input.vin.trim().toUpperCase(),
    p_engine_no: input.engine_no.trim().toUpperCase(),
    p_model_id: input.model_id,
    p_color: input.color.trim(),
    p_year: input.year,
    p_status: dbStatus,
    p_location: input.location.trim(),
    p_condition_note: input.condition_note?.trim() || null,
    p_show_on_website: permissions.canToggleWebsite(actorRole)
      ? Boolean(input.show_on_website)
      : false,
    p_arrived_on: arrivedOn,
    p_po_id: input.po_id || null,
  };

  if (isStorekeeper) {
    // Storekeeper never sends supplier, cost, or price (DB fills cost from PO line & price from model)
    return payload;
  }

  payload.p_supplier_id = input.supplier_id || null;
  if (input.cost !== undefined && Number.isFinite(input.cost)) {
    payload.p_cost = Math.round(input.cost);
  }
  if (input.list_price !== undefined && Number.isFinite(input.list_price)) {
    payload.p_list_price = Math.round(input.list_price);
  }

  return payload;
}

const OWNER_MANAGER_UPDATE_FIELDS = new Set([
  'vin',
  'engine_no',
  'model_id',
  'color',
  'year',
  'cost',
  'list_price',
  'supplier_id',
  'po_id',
  'location',
  'condition_note',
  'show_on_website',
  'arrived_on',
]);

const STOREKEEPER_UPDATE_FIELDS = new Set([
  'engine_no',
  'color',
  'year',
  'location',
  'condition_note',
]);

export interface UpdateBikePatch {
  vin?: string;
  engine_no?: string;
  model_id?: string;
  color?: string;
  year?: number;
  cost?: number;
  list_price?: number;
  supplier_id?: string | null;
  po_id?: string | null;
  location?: string;
  arrived_on?: string;
  condition_note?: string;
  show_on_website?: boolean;
}

/**
 * Builds the `p_changes` JSONB object for `inventory_update_bike`, sending ONLY
 * changed fields and enforcing role-level field allowlists before hitting the RPC.
 */
export function buildUpdateBikeChanges(
  actorRole: UserRole,
  patch: UpdateBikePatch,
  currentBike?: MotorcycleDTO,
): Record<string, unknown> {
  if (!permissions.canEditInventory(actorRole)) {
    throw new ServiceError('You do not have permission to edit motorcycles.', 403, '42501');
  }

  const allowedSet =
    actorRole === 'storekeeper' ? STOREKEEPER_UPDATE_FIELDS : OWNER_MANAGER_UPDATE_FIELDS;
  const changes: Record<string, unknown> = {};

  for (const [key, rawVal] of Object.entries(patch)) {
    if (rawVal === undefined) continue;
    if (key === 'photos') continue;

    if (!allowedSet.has(key)) {
      throw new ServiceError(
        `Your role does not have permission to update "${key}".`,
        403,
        '42501',
      );
    }

    let nextVal: unknown = rawVal;
    if ((key === 'vin' || key === 'engine_no') && typeof rawVal === 'string') {
      nextVal = rawVal.trim().toUpperCase();
    } else if (
      (key === 'color' || key === 'location' || key === 'condition_note') &&
      typeof rawVal === 'string'
    ) {
      nextVal = rawVal.trim();
    } else if ((key === 'cost' || key === 'list_price') && typeof rawVal === 'number') {
      nextVal = Math.round(rawVal);
    }

    if (currentBike) {
      const currentVal = (currentBike as unknown as Record<string, unknown>)[key];
      const normalizedCurrent =
        key === 'condition_note' && currentVal === undefined ? '' : currentVal;
      if (normalizedCurrent === nextVal) {
        continue;
      }
    }

    changes[key] = key === 'condition_note' && nextVal === '' ? null : nextVal;
  }

  return changes;
}

/**
 * Maps Supabase / PostgREST / PostgreSQL errors to clean UI errors without exposing
 * SQL, relation names, or stack traces. Triggers session expiry handling for 401/PGRST301.
 */
export function mapSupabaseInventoryError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'inventory',
    recordLabel: 'Motorcycle',
    onSessionExpired,
    duplicateField: 'vin',
    duplicateMessage: 'A motorcycle with this VIN already exists.',
    foreignKeyMessage: 'Selected model, supplier, or purchase order reference is invalid.',
    validationFallback: 'Validation failed. Check your motorcycle details and try again.',
  });
}

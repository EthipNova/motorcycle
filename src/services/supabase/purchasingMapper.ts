import {
  formatAddisAbabaDateISO,
  normalizePhone,
  toAddisAbabaPaidAtISO,
} from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import type {
  MotorcycleNoCostDTO,
  POLineEnriched,
  POStatus,
  PaymentMethod,
  PurchaseOrderEnrichedDTO,
  PurchasingLookupsDTO,
  ReceivingBikeDTO,
  Supplier,
  SupplierListDTO,
  SupplierPaymentEnrichedDTO,
} from '@/types';
import { mapSupabaseError } from './errors';
import { fromDbBikeStatus, type DbModelLookupRow, type DbSupplierLookupRow } from './inventoryMapper';
import { fromDbPaymentMethod } from './salesMapper';

export interface DbSupplierAdminRow {
  id: string;
  name: string;
  contact_person: string;
  phone: string;
  email: string | null;
  address: string;
  notes: string | null;
  is_active: boolean;
  deactivation_reason: string | null;
  created_at: string;
  po_count: number;
  total_ordered: number;
  total_paid: number;
  balance_owed: number;
  last_order_date: string | null;
}

export interface DbPurchaseOrderAdminRow {
  id: string;
  po_number: string;
  supplier_id: string;
  supplier_name: string | null;
  status: string;
  order_date: string;
  notes: string | null;
  cancelled_reason: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string | null;
  total: number;
  paid: number;
  balance: number;
  units_ordered: number;
  units_registered: number;
  units_received: number;
}

export interface DbPurchaseOrderLineAdminRow {
  id: string;
  po_id: string;
  model_id: string;
  brand: string | null;
  model_name: string | null;
  quantity: number;
  unit_cost: number;
  line_total: number;
  registered: number;
  received: number;
}

export interface DbPurchaseOrderBikeRow {
  id: string;
  po_id: string;
  vin: string;
  engine_no: string;
  brand: string | null;
  model_name: string | null;
  color: string;
  year: number;
  status: string;
  location: string;
  arrived_on: string | null;
}

export interface DbSupplierPaymentAdminRow {
  id: string;
  po_id: string;
  po_number: string | null;
  supplier_id: string;
  supplier_name: string | null;
  amount: number;
  method: string;
  reference_no: string | null;
  paid_at: string;
  paid_on: string | null;
  note: string | null;
  recorded_by_name: string | null;
}

export interface DbReceivingQueueRow {
  id: string;
  vin: string;
  engine_no: string;
  model_id: string;
  brand: string | null;
  model_name: string | null;
  color: string;
  year: number;
  status: string;
  location: string;
  condition_note: string | null;
  po_id: string | null;
  po_number: string | null;
  supplier_id: string | null;
  supplier_name: string | null;
  created_at: string;
  updated_at: string | null;
}

export type DbPOStatus =
  | 'ordered'
  | 'in_transit'
  | 'partially_received'
  | 'received'
  | 'cancelled';

const DB_TO_UI_PO_STATUS: Record<string, POStatus> = {
  ordered: 'Ordered',
  in_transit: 'In Transit',
  partially_received: 'Partially Received',
  received: 'Received',
  cancelled: 'Cancelled',
};

const UI_TO_DB_PO_STATUS: Record<POStatus, DbPOStatus> = {
  Ordered: 'ordered',
  'In Transit': 'in_transit',
  'Partially Received': 'partially_received',
  Received: 'received',
  Cancelled: 'cancelled',
};

export function fromDbPOStatus(raw: string | null | undefined): POStatus {
  if (!raw) return 'Ordered';
  return DB_TO_UI_PO_STATUS[raw.trim().toLowerCase()] ?? 'Ordered';
}

export function toDbPOStatus(status: POStatus): DbPOStatus {
  return UI_TO_DB_PO_STATUS[status];
}

export function mapSupplierAdminRowToDTO(row: DbSupplierAdminRow): SupplierListDTO {
  return {
    id: row.id,
    name: row.name,
    contact_person: row.contact_person,
    phone: row.phone,
    ...(row.email ? { email: row.email } : {}),
    address: row.address,
    ...(row.notes ? { notes: row.notes } : {}),
    is_active: Boolean(row.is_active),
    ...(row.deactivation_reason ? { deactivation_reason: row.deactivation_reason } : {}),
    attachments: [],
    created_at: row.created_at,
    po_count: row.po_count ?? 0,
    total_ordered: row.total_ordered ?? 0,
    total_paid: row.total_paid ?? 0,
    balance_owed: row.balance_owed ?? 0,
    ...(row.last_order_date ? { last_order_date: row.last_order_date } : {}),
  };
}

export function mapPOLineAdminRowToDTO(row: DbPurchaseOrderLineAdminRow): POLineEnriched {
  return {
    id: row.id,
    model_id: row.model_id,
    quantity: row.quantity,
    unit_cost: row.unit_cost,
    brand: row.brand ?? 'Unknown',
    model_name: row.model_name ?? 'Model',
    received_units: row.received ?? 0,
    registered_units: row.registered ?? 0,
    line_total: row.line_total ?? row.quantity * row.unit_cost,
  };
}

export function mapPOBikeRowToDTO(row: DbPurchaseOrderBikeRow): MotorcycleNoCostDTO {
  return {
    id: row.id,
    vin: row.vin,
    engine_no: row.engine_no,
    model_id: '',
    brand: row.brand ?? 'Unknown',
    model_name: row.model_name ?? 'Motorcycle',
    engine_cc: 0,
    body_type: 'sport',
    color: row.color,
    year: row.year,
    po_id: row.po_id,
    status: fromDbBikeStatus(row.status),
    location: row.location,
    list_price: 0,
    show_on_website: false,
    ...(row.arrived_on ? { arrived_on: row.arrived_on } : {}),
    photos: [],
    attachments: [],
    created_at: row.arrived_on ?? '',
  };
}

export function mapSupplierPaymentAdminRowToDTO(
  row: DbSupplierPaymentAdminRow,
): SupplierPaymentEnrichedDTO {
  return {
    id: row.id,
    supplier_id: row.supplier_id,
    po_id: row.po_id,
    amount: row.amount,
    method: fromDbPaymentMethod(row.method),
    ...(row.reference_no ? { reference_no: row.reference_no } : {}),
    paid_at: row.paid_at,
    ...(row.paid_on ? { paid_on: row.paid_on } : {}),
    recorded_by: '',
    recorded_by_name: row.recorded_by_name ?? 'Staff',
    ...(row.note ? { note: row.note } : {}),
    supplier_name: row.supplier_name ?? 'Supplier',
    po_number: row.po_number ?? '',
  };
}

export function mapPOAdminRowToDTO(
  row: DbPurchaseOrderAdminRow,
  lines: DbPurchaseOrderLineAdminRow[] = [],
  linkedBikes: DbPurchaseOrderBikeRow[] = [],
  payments: DbSupplierPaymentAdminRow[] = [],
): PurchaseOrderEnrichedDTO {
  return {
    id: row.id,
    po_number: row.po_number,
    supplier_id: row.supplier_id,
    supplier_name: row.supplier_name ?? 'Supplier',
    status: fromDbPOStatus(row.status),
    lines: lines.map(mapPOLineAdminRowToDTO),
    ordered_at: row.order_date,
    order_date: row.order_date,
    ...(row.notes ? { notes: row.notes } : {}),
    ...(row.cancelled_reason ? { cancel_reason: row.cancelled_reason } : {}),
    attachments: [],
    created_by: '',
    ...(row.created_by_name ? { created_by_name: row.created_by_name } : {}),
    ...(row.updated_at ? { updated_at: row.updated_at } : {}),
    total_amount: row.total ?? 0,
    paid_amount: row.paid ?? 0,
    balance_owed: row.balance ?? 0,
    total_units: row.units_ordered ?? 0,
    registered_units: row.units_registered ?? 0,
    received_units: row.units_received ?? 0,
    linked_bikes: linkedBikes.map(mapPOBikeRowToDTO),
    payments: payments.map(mapSupplierPaymentAdminRowToDTO),
  };
}

export function mapReceivingQueueRowToDTO(row: DbReceivingQueueRow): ReceivingBikeDTO {
  const mappedStatus = fromDbBikeStatus(row.status);
  return {
    id: row.id,
    vin: row.vin,
    engine_no: row.engine_no,
    model_id: row.model_id,
    brand: row.brand ?? 'Unknown',
    model_name: row.model_name ?? 'Motorcycle',
    color: row.color,
    year: row.year,
    status: mappedStatus === 'In Transit' ? 'In Transit' : 'Ordered',
    location: row.location,
    ...(row.condition_note ? { condition_note: row.condition_note } : {}),
    ...(row.po_id ? { po_id: row.po_id } : {}),
    ...(row.po_number ? { po_number: row.po_number } : {}),
    ...(row.supplier_id ? { supplier_id: row.supplier_id } : {}),
    ...(row.supplier_name ? { supplier_name: row.supplier_name } : {}),
    created_at: row.created_at,
    ...(row.updated_at ? { updated_at: row.updated_at } : {}),
  };
}

export function mapPurchasingLookups(
  suppliers: DbSupplierLookupRow[],
  models: DbModelLookupRow[],
): PurchasingLookupsDTO {
  return {
    suppliers: suppliers
      .filter((s) => s.is_active)
      .map((s) => ({ id: s.id, name: s.name })),
    models: models
      .filter((m) => m.is_active)
      .map((m) => ({
        id: m.id,
        brand: m.brand,
        name: m.name,
        engine_cc: m.engine_cc,
        ...(m.default_price !== null && m.default_price !== undefined
          ? { default_price: m.default_price }
          : {}),
      })),
  };
}

export interface CreateSupplierRpcParams {
  p_name: string;
  p_contact_person: string;
  p_phone: string;
  p_email: string | null;
  p_address: string;
  p_notes: string | null;
}

export function buildCreateSupplierRpcParams(
  input: Omit<Supplier, 'id' | 'created_at' | 'is_active' | 'attachments'>,
): CreateSupplierRpcParams {
  return {
    p_name: input.name.trim(),
    p_contact_person: input.contact_person.trim(),
    p_phone: normalizePhone(input.phone),
    p_email: input.email?.trim() ? input.email.trim() : null,
    p_address: input.address.trim(),
    p_notes: input.notes?.trim() ? input.notes.trim() : null,
  };
}

export function buildUpdateSupplierChanges(
  existing: SupplierListDTO,
  patch: Partial<Omit<Supplier, 'id' | 'created_at' | 'attachments'>>,
): Record<string, unknown> {
  const changes: Record<string, unknown> = {};

  if (patch.name !== undefined && patch.name.trim() !== existing.name) {
    changes.name = patch.name.trim();
  }
  if (patch.contact_person !== undefined && patch.contact_person.trim() !== existing.contact_person) {
    changes.contact_person = patch.contact_person.trim();
  }
  if (patch.phone !== undefined) {
    const nextPhone = normalizePhone(patch.phone);
    if (nextPhone !== existing.phone) {
      changes.phone = nextPhone;
    }
  }
  if (patch.email !== undefined) {
    const nextEmail = patch.email?.trim() || null;
    if (nextEmail !== (existing.email ?? null)) {
      changes.email = nextEmail;
    }
  }
  if (patch.address !== undefined && patch.address.trim() !== existing.address) {
    changes.address = patch.address.trim();
  }
  if (patch.notes !== undefined) {
    const nextNotes = patch.notes?.trim() || null;
    if (nextNotes !== (existing.notes ?? null)) {
      changes.notes = nextNotes;
    }
  }

  return changes;
}

export function buildSetSupplierActiveRpcParams(
  id: string,
  active: boolean,
  reason?: string,
): { p_id: string; p_active: boolean; p_reason: string | null } {
  const trimmed = reason?.trim() ?? '';
  if (!active && !trimmed) {
    throw new ServiceError('Deactivation reason is required.', 400, '23514', 'reason');
  }
  return {
    p_id: id,
    p_active: active,
    p_reason: trimmed || null,
  };
}

export interface CreatePORpcParams {
  p_supplier_id: string;
  p_order_date: string;
  p_notes: string | null;
  p_lines: { model_id: string; quantity: number; unit_cost: number }[];
}

export function buildCreatePORpcParams(input: {
  supplier_id: string;
  order_date?: string;
  notes?: string;
  lines: { model_id: string; quantity: number; unit_cost: number }[];
}): CreatePORpcParams {
  if (!input.supplier_id) {
    throw new ServiceError('Select a supplier.', 400, '23514', 'supplier_id');
  }
  if (input.lines.length === 0) {
    throw new ServiceError('Add at least one model line.', 400, '23514', 'lines');
  }

  const seenModels = new Set<string>();
  const lines = input.lines.map((l) => {
    if (!l.model_id) {
      throw new ServiceError('Each order line must specify a model.', 400, '23514', 'lines');
    }
    if (seenModels.has(l.model_id)) {
      throw new ServiceError(
        'Each model can appear only once per purchase order.',
        400,
        '23514',
        'lines',
      );
    }
    seenModels.add(l.model_id);
    const quantity = Math.round(l.quantity);
    const unitCost = Math.round(l.unit_cost);
    if (!Number.isFinite(quantity) || quantity < 1) {
      throw new ServiceError('Line quantity must be at least 1.', 400, '23514', 'lines');
    }
    if (!Number.isFinite(unitCost) || unitCost <= 0) {
      throw new ServiceError('Unit cost must be greater than zero.', 400, '23514', 'lines');
    }
    return { model_id: l.model_id, quantity, unit_cost: unitCost };
  });

  const orderDate = input.order_date?.trim() || formatAddisAbabaDateISO();
  if (orderDate > formatAddisAbabaDateISO()) {
    throw new ServiceError('Order date cannot be in the future.', 400, '23514', 'order_date');
  }

  return {
    p_supplier_id: input.supplier_id,
    p_order_date: orderDate,
    p_notes: input.notes?.trim() ? input.notes.trim() : null,
    p_lines: lines,
  };
}

export function buildUpdatePOChanges(
  existing: PurchaseOrderEnrichedDTO,
  patch: {
    supplier_id?: string;
    order_date?: string;
    notes?: string;
    lines?: { model_id: string; quantity: number; unit_cost: number }[];
  },
): Record<string, unknown> {
  if (existing.status === 'Cancelled') {
    throw new ServiceError('Cancelled purchase orders cannot be modified.', 400, '23514', 'status');
  }

  const changes: Record<string, unknown> = {};
  const isReceived = existing.status === 'Received';

  if (patch.notes !== undefined) {
    const nextNotes = patch.notes.trim() || null;
    if (nextNotes !== (existing.notes ?? null)) {
      changes.notes = nextNotes;
    }
  }

  if (isReceived) {
    if (
      (patch.supplier_id !== undefined && patch.supplier_id !== existing.supplier_id) ||
      (patch.order_date !== undefined && patch.order_date !== (existing.order_date ?? existing.ordered_at.slice(0, 10))) ||
      patch.lines !== undefined
    ) {
      throw new ServiceError(
        'Received purchase orders can only update notes.',
        400,
        '23514',
        'status',
      );
    }
    return changes;
  }

  if (patch.supplier_id !== undefined && patch.supplier_id !== existing.supplier_id) {
    const hasPaymentsOrBikes =
      existing.paid_amount > 0 ||
      existing.linked_bikes.length > 0 ||
      (existing.registered_units ?? 0) > 0;
    if (hasPaymentsOrBikes) {
      throw new ServiceError(
        'Supplier cannot be changed once payments or motorcycles exist.',
        400,
        '23514',
        'supplier_id',
      );
    }
    changes.supplier_id = patch.supplier_id;
  }

  const existingDate = existing.order_date ?? existing.ordered_at.slice(0, 10);
  if (patch.order_date !== undefined && patch.order_date.trim() !== existingDate) {
    const nextDate = patch.order_date.trim();
    if (nextDate > formatAddisAbabaDateISO()) {
      throw new ServiceError('Order date cannot be in the future.', 400, '23514', 'order_date');
    }
    changes.order_date = nextDate;
  }

  if (patch.lines !== undefined) {
    const existingByModel = new Map(existing.lines.map((l) => [l.model_id, l]));
    const nextIds = new Set(patch.lines.map((l) => l.model_id));

    for (const orig of existing.lines) {
      if (!nextIds.has(orig.model_id)) {
        throw new ServiceError(
          'Existing purchase order lines cannot be removed.',
          400,
          '23514',
          'lines',
        );
      }
    }

    const seenModels = new Set<string>();
    const changedOrAddedLines: { model_id: string; quantity: number; unit_cost: number }[] = [];

    for (const line of patch.lines) {
      if (!line.model_id || seenModels.has(line.model_id)) {
        throw new ServiceError(
          'Each model can appear only once per purchase order.',
          400,
          '23514',
          'lines',
        );
      }
      seenModels.add(line.model_id);
      const quantity = Math.round(line.quantity);
      const unitCost = Math.round(line.unit_cost);
      if (!Number.isFinite(quantity) || quantity < 1) {
        throw new ServiceError('Line quantity must be at least 1.', 400, '23514', 'lines');
      }
      if (!Number.isFinite(unitCost) || unitCost <= 0) {
        throw new ServiceError('Unit cost must be greater than zero.', 400, '23514', 'lines');
      }

      const orig = existingByModel.get(line.model_id);
      if (!orig) {
        changedOrAddedLines.push({ model_id: line.model_id, quantity, unit_cost: unitCost });
        continue;
      }

      const registered = orig.registered_units ?? 0;
      if (quantity < registered) {
        throw new ServiceError(
          `Quantity for ${orig.brand} ${orig.model_name} cannot be less than ${registered} registered motorcycle(s).`,
          400,
          '23514',
          'lines',
        );
      }
      if (registered > 0 && unitCost !== orig.unit_cost) {
        throw new ServiceError(
          `Unit cost for ${orig.brand} ${orig.model_name} cannot change once motorcycles are registered.`,
          400,
          '23514',
          'lines',
        );
      }

      if (quantity !== orig.quantity || unitCost !== orig.unit_cost) {
        changedOrAddedLines.push({ model_id: line.model_id, quantity, unit_cost: unitCost });
      }
    }

    if (changedOrAddedLines.length > 0) {
      changes.lines = changedOrAddedLines;
    }
  }

  return changes;
}

export function buildSetPOStatusRpcParams(
  id: string,
  toStatus: 'in_transit' | 'cancelled',
  reason?: string,
): { p_id: string; p_to: 'in_transit' | 'cancelled'; p_reason: string | null } {
  if (toStatus === 'cancelled') {
    const trimmed = reason?.trim() ?? '';
    if (!trimmed) {
      throw new ServiceError('Cancellation reason is required.', 400, '23514', 'reason');
    }
    return { p_id: id, p_to: 'cancelled', p_reason: trimmed };
  }
  return { p_id: id, p_to: 'in_transit', p_reason: null };
}

export interface RecordSupplierPaymentRpcParams {
  p_po_id: string;
  p_amount: number;
  p_method: PaymentMethod;
  p_reference_no: string | null;
  p_paid_at: string;
  p_note: string | null;
}

export function buildRecordSupplierPaymentRpcParams(input: {
  po_id: string;
  amount: number;
  method: PaymentMethod;
  reference_no?: string;
  paid_at?: string;
  note?: string;
}): RecordSupplierPaymentRpcParams {
  const amount = Math.round(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ServiceError('Payment amount must be greater than zero.', 400, '23514', 'amount');
  }
  const ref = input.reference_no?.trim() ?? '';
  if ((input.method === 'bank' || input.method === 'mobile') && !ref) {
    throw new ServiceError(
      'Reference number is required for bank and mobile payments.',
      400,
      '23514',
      'reference_no',
    );
  }
  const rawPaidAt = input.paid_at?.trim() ?? '';
  const paidAt = rawPaidAt.includes('T') ? rawPaidAt : toAddisAbabaPaidAtISO(rawPaidAt);

  return {
    p_po_id: input.po_id,
    p_amount: amount,
    p_method: input.method,
    p_reference_no: input.method === 'cash' ? null : ref,
    p_paid_at: paidAt,
    p_note: input.note?.trim() ? input.note.trim() : null,
  };
}

export interface ReceiveBikeRpcParams {
  p_bike_id: string;
  p_vin: string;
  p_engine_no: string;
  p_location: string;
  p_condition_note: string | null;
  p_arrived_on: string;
}

export function buildReceiveBikeRpcParams(
  bikeId: string,
  input: {
    vin: string;
    engine_no: string;
    location: string;
    condition_note?: string;
    arrived_on?: string;
  },
): ReceiveBikeRpcParams {
  const vin = input.vin.trim().toUpperCase();
  const engineNo = input.engine_no.trim().toUpperCase();
  const location = input.location.trim();
  if (!vin) {
    throw new ServiceError('VIN is required.', 400, '23514', 'vin');
  }
  if (!engineNo) {
    throw new ServiceError('Engine number is required.', 400, '23514', 'engine_no');
  }
  if (!location) {
    throw new ServiceError('Storage location is required.', 400, '23514', 'location');
  }
  const arrivedOn = input.arrived_on?.trim() || formatAddisAbabaDateISO();
  if (arrivedOn > formatAddisAbabaDateISO()) {
    throw new ServiceError('Arrival date cannot be in the future.', 400, '23514', 'arrived_on');
  }

  return {
    p_bike_id: bikeId,
    p_vin: vin,
    p_engine_no: engineNo,
    p_location: location,
    p_condition_note: input.condition_note?.trim() ? input.condition_note.trim() : null,
    p_arrived_on: arrivedOn,
  };
}

const PURCHASING_HINT_FIELD_MAP: Record<string, string> = {
  name: 'name',
  phone: 'phone',
  email: 'email',
  reason: 'reason',
  supplier_id: 'supplier_id',
  order_date: 'order_date',
  lines: 'lines',
  status: 'status',
  amount: 'amount',
  method: 'method',
  reference_no: 'reference_no',
  paid_at: 'paid_at',
  vin: 'vin',
  engine_no: 'engine_no',
  location: 'location',
  arrived_on: 'arrived_on',
};

export function mapSupabaseSupplierError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'suppliers',
    recordLabel: 'Supplier',
    onSessionExpired,
    hintFieldMap: PURCHASING_HINT_FIELD_MAP,
    duplicateMessagesByField: {
      name: 'A supplier with this company name already exists.',
      phone: 'A supplier with this phone number already exists.',
      email: 'A supplier with this email address already exists.',
    },
    duplicateMessage: 'A supplier with these details already exists.',
    foreignKeyMessage: 'Invalid supplier reference.',
    validationFallback: 'Validation failed. Check the supplier details and try again.',
  });
}

export function mapSupabasePurchasingError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'purchasing',
    recordLabel: 'Purchase order',
    onSessionExpired,
    hintFieldMap: PURCHASING_HINT_FIELD_MAP,
    balanceDetailLabel: 'Maximum payable',
    paidDetailLabel: 'Amount already paid',
    duplicateMessage: 'A purchase order with these details already exists.',
    foreignKeyMessage: 'Selected supplier or model reference is invalid.',
    validationFallback: 'Validation failed. Check the purchase order details and try again.',
  });
}

export function mapSupabaseReceivingError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'receiving',
    recordLabel: 'Motorcycle',
    onSessionExpired,
    hintFieldMap: PURCHASING_HINT_FIELD_MAP,
    duplicateField: 'vin',
    duplicateMessagesByField: {
      vin: 'A motorcycle with this VIN already exists.',
    },
    duplicateMessage: 'A motorcycle with this VIN already exists.',
    foreignKeyMessage: 'Selected motorcycle or purchase order reference is invalid.',
    validationFallback: 'Validation failed. Check the receiving details and try again.',
  });
}

import { ServiceError } from '@/services/mock/store';
import type {
  MotorcycleStatus,
  PaymentMethod,
  ReturnApprovalEffects,
  ReturnFullDTO,
  ReturnStatus,
  ReturnStorekeeperDTO,
  WarrantyClaim,
  WarrantyClaimStatus,
  WarrantyEnrichedDTO,
  WarrantyStatus,
} from '@/types';
import { mapSupabaseError } from './errors';
import { fromDbBikeStatus } from './inventoryMapper';
import { fromDbPaymentMethod, fromDbSaleStatus } from './salesMapper';

export interface DbReturnAdminRow {
  id: string;
  sale_id: string;
  sale_no: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string | null;
  brand: string | null;
  model_name: string | null;
  color: string | null;
  year: number | null;
  vin: string | null;
  reason: string;
  bike_condition: string | null;
  refund_amount: number;
  refund_method: string | null;
  is_exchange: boolean;
  status: string;
  requested_by_name: string | null;
  decided_by_name: string | null;
  decided_at: string | null;
  decision_note: string | null;
  inspected_by_name: string | null;
  inspected_at: string | null;
  inspection_note: string | null;
  inspection_result: string | null;
  completed_at: string | null;
  sale_status: string | null;
  sale_final_price: number | null;
  sale_net_paid: number | null;
  exchange_sale_id: string | null;
  exchange_sale_no: string | null;
  created_at: string;
  created_on: string | null;
  updated_at: string | null;
}

export interface DbReturnStoreQueueRow {
  id: string;
  vin: string | null;
  brand: string | null;
  model_name: string | null;
  color: string | null;
  year: number | null;
  bike_condition: string | null;
  status: string;
  approved_at: string | null;
  inspection_note: string | null;
  inspection_result: string | null;
  inspected_at: string | null;
  completed_at: string | null;
  created_at: string;
  bike_status: string | null;
}

export interface DbWarrantyAdminRow {
  id: string;
  sale_id: string;
  sale_no: string | null;
  customer_id: string;
  customer_name: string | null;
  customer_phone: string | null;
  brand: string | null;
  model_name: string | null;
  color: string | null;
  year: number | null;
  vin: string | null;
  start_date: string;
  end_date: string;
  terms: string;
  status: string;
  effective_status: string;
  days_remaining: number;
  voided_at: string | null;
  void_reason: string | null;
  voided_by_return_id: string | null;
  claims_count: number | null;
  open_claims_count: number | null;
  created_at: string;
}

export interface DbWarrantyClaimAdminRow {
  id: string;
  warranty_id: string;
  claim_date: string;
  issue: string;
  status: string;
  resolution_note: string | null;
  recorded_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface RequestReturnRpcParams {
  p_sale_id: string;
  p_reason: string;
  p_condition: string | null;
  p_refund_amount: number;
  p_refund_method: string | null;
  p_is_exchange: boolean;
}

export interface DecideReturnRpcParams {
  p_return_id: string;
  p_approve: boolean;
  p_note: string | null;
  p_refund_reference_no: string | null;
}

export interface InspectReturnRpcParams {
  p_return_id: string;
  p_result: 'in_stock' | 'workshop';
  p_note: string | null;
}

export interface AddWarrantyClaimRpcParams {
  p_warranty_id: string;
  p_issue: string;
  p_claim_date?: string;
}

export interface UpdateWarrantyClaimRpcParams {
  p_claim_id: string;
  p_status: 'open' | 'in_review' | 'resolved' | 'rejected';
  p_resolution_note: string | null;
}

export function formatSyntheticReturnNo(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase();
  return clean ? `RET-${clean}` : id;
}

export function formatBikeTitle(brand: string | null, modelName: string | null): string {
  return [brand, modelName].filter(Boolean).join(' ') || 'Motorcycle';
}

const DB_TO_UI_RETURN_STATUS: Record<string, ReturnStatus> = {
  pending: 'Pending',
  approved: 'Approved',
  completed: 'Completed',
  rejected: 'Rejected',
};

const UI_TO_DB_RETURN_STATUS: Record<ReturnStatus, string> = {
  Pending: 'pending',
  Approved: 'approved',
  Completed: 'completed',
  Rejected: 'rejected',
};

export function fromDbReturnStatus(raw: string | null | undefined): ReturnStatus {
  if (!raw) return 'Pending';
  return DB_TO_UI_RETURN_STATUS[raw.trim().toLowerCase()] ?? 'Pending';
}

export function toDbReturnStatus(status: ReturnStatus): string {
  return UI_TO_DB_RETURN_STATUS[status];
}

export function getReturnStatusDisplayLabel(status: ReturnStatus): string {
  switch (status) {
    case 'Pending':
      return 'Pending approval';
    case 'Approved':
      return 'Approved: awaiting inspection';
    case 'Completed':
      return 'Completed';
    case 'Rejected':
      return 'Rejected';
  }
}

export function fromDbInspectionResult(
  raw: string | null | undefined,
): 'In Stock' | 'Workshop' | undefined {
  if (!raw) return undefined;
  const norm = raw.trim().toLowerCase();
  if (norm === 'in_stock') return 'In Stock';
  if (norm === 'workshop') return 'Workshop';
  return undefined;
}

export function toDbInspectionResult(outcome: 'In Stock' | 'Workshop'): 'in_stock' | 'workshop' {
  return outcome === 'Workshop' ? 'workshop' : 'in_stock';
}

const DB_TO_UI_WARRANTY_STATUS: Record<string, WarrantyStatus> = {
  active: 'Active',
  expired: 'Expired',
  voided: 'Voided',
};

const UI_TO_DB_WARRANTY_STATUS: Record<WarrantyStatus, string> = {
  Active: 'active',
  Expired: 'expired',
  Voided: 'voided',
};

export function fromDbWarrantyStatus(raw: string | null | undefined): WarrantyStatus {
  if (!raw) return 'Active';
  return DB_TO_UI_WARRANTY_STATUS[raw.trim().toLowerCase()] ?? 'Active';
}

export function toDbWarrantyStatus(status: WarrantyStatus): string {
  return UI_TO_DB_WARRANTY_STATUS[status];
}

const DB_TO_UI_CLAIM_STATUS: Record<string, WarrantyClaimStatus> = {
  open: 'Open',
  in_review: 'In Review',
  resolved: 'Resolved',
  rejected: 'Rejected',
};

const UI_TO_DB_CLAIM_STATUS: Record<
  WarrantyClaimStatus,
  'open' | 'in_review' | 'resolved' | 'rejected'
> = {
  Open: 'open',
  'In Review': 'in_review',
  Resolved: 'resolved',
  Rejected: 'rejected',
};

export function fromDbWarrantyClaimStatus(raw: string | null | undefined): WarrantyClaimStatus {
  if (!raw) return 'Open';
  return DB_TO_UI_CLAIM_STATUS[raw.trim().toLowerCase()] ?? 'Open';
}

export function toDbWarrantyClaimStatus(
  status: WarrantyClaimStatus,
): 'open' | 'in_review' | 'resolved' | 'rejected' {
  return UI_TO_DB_CLAIM_STATUS[status];
}

export function mapReturnAdminRowToDTO(row: DbReturnAdminRow): ReturnFullDTO {
  const uiStatus = fromDbReturnStatus(row.status);
  const bikeTitle = formatBikeTitle(row.brand, row.model_name);
  const bikeLabel = row.color ? `${bikeTitle} (${row.color})` : bikeTitle;

  return {
    id: row.id,
    return_no: formatSyntheticReturnNo(row.id),
    sale_id: row.sale_id,
    sale_no: row.sale_no,
    motorcycle_id: '',
    customer_id: row.customer_id,
    customer_name: row.customer_name,
    customer_phone: row.customer_phone ?? '',
    bike_vin: row.vin ?? '',
    bike_label: bikeLabel,
    ...(row.color ? { bike_color: row.color } : {}),
    ...(row.year !== null ? { bike_year: row.year } : {}),
    reason: row.reason,
    condition: row.bike_condition ?? 'Not delivered',
    refund_amount: row.refund_amount,
    ...(row.refund_method ? { refund_method: fromDbPaymentMethod(row.refund_method) } : {}),
    requested_by: '',
    requested_by_name: row.requested_by_name ?? 'Staff',
    ...(row.decided_by_name
      ? { approved_by_name: row.decided_by_name, decided_by_name: row.decided_by_name }
      : {}),
    ...(row.decided_at ? { approved_at: row.decided_at, decided_at: row.decided_at } : {}),
    ...(row.decision_note ? { decision_note: row.decision_note } : {}),
    ...(uiStatus === 'Rejected' && row.decision_note
      ? { rejection_reason: row.decision_note }
      : {}),
    status: uiStatus,
    is_exchange: Boolean(row.is_exchange),
    ...(row.exchange_sale_id ? { exchange_sale_id: row.exchange_sale_id } : {}),
    ...(row.exchange_sale_no ? { exchange_sale_no: row.exchange_sale_no } : {}),
    ...(row.inspection_result
      ? { inspection_outcome: fromDbInspectionResult(row.inspection_result) }
      : {}),
    ...(row.inspection_note ? { inspection_note: row.inspection_note } : {}),
    ...(row.inspected_by_name ? { inspected_by_name: row.inspected_by_name } : {}),
    ...(row.inspected_at ? { inspected_at: row.inspected_at } : {}),
    ...(row.completed_at ? { completed_at: row.completed_at } : {}),
    ...(row.sale_status ? { sale_status: fromDbSaleStatus(row.sale_status) } : {}),
    ...(row.sale_final_price !== null ? { sale_final_price: row.sale_final_price } : {}),
    ...(row.sale_net_paid !== null ? { sale_net_paid: row.sale_net_paid } : {}),
    created_at: row.created_at,
    ...(row.created_on ? { created_on: row.created_on } : {}),
    ...(row.updated_at ? { updated_at: row.updated_at } : {}),
  };
}

export function mapReturnStoreQueueRowToDTO(row: DbReturnStoreQueueRow): ReturnStorekeeperDTO {
  return {
    id: row.id,
    return_no: formatSyntheticReturnNo(row.id),
    bike_vin: row.vin ?? '',
    bike_label: formatBikeTitle(row.brand, row.model_name),
    bike_color: row.color ?? '',
    ...(row.year !== null ? { bike_year: row.year } : {}),
    ...(row.bike_status ? { bike_status: fromDbBikeStatus(row.bike_status) } : {}),
    condition: row.bike_condition ?? 'Not specified',
    status: fromDbReturnStatus(row.status),
    ...(row.approved_at ? { approved_at: row.approved_at } : {}),
    ...(row.inspection_result
      ? { inspection_outcome: fromDbInspectionResult(row.inspection_result) }
      : {}),
    ...(row.inspection_note ? { inspection_note: row.inspection_note } : {}),
    ...(row.inspected_at ? { inspected_at: row.inspected_at } : {}),
    ...(row.completed_at ? { completed_at: row.completed_at } : {}),
    created_at: row.created_at,
  };
}

export function mapWarrantyClaimAdminRowToModel(row: DbWarrantyClaimAdminRow): WarrantyClaim {
  return {
    id: row.id,
    date: row.claim_date,
    issue: row.issue,
    status: fromDbWarrantyClaimStatus(row.status),
    ...(row.resolution_note ? { resolution_note: row.resolution_note } : {}),
    logged_by: '',
    ...(row.recorded_by_name ? { logged_by_name: row.recorded_by_name } : {}),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function mapWarrantyAdminRowToDTO(
  row: DbWarrantyAdminRow,
  claims: DbWarrantyClaimAdminRow[] = [],
): WarrantyEnrichedDTO {
  const effectiveStatus = fromDbWarrantyStatus(row.effective_status ?? row.status);
  const bikeTitle = formatBikeTitle(row.brand, row.model_name);

  return {
    id: row.id,
    sale_id: row.sale_id,
    sale_no: row.sale_no ?? '',
    motorcycle_id: '',
    customer_id: row.customer_id,
    customer_name: row.customer_name ?? '',
    customer_phone: row.customer_phone ?? '',
    bike_vin: row.vin ?? '',
    bike_label: row.color ? `${bikeTitle} (${row.color})` : bikeTitle,
    ...(row.color ? { bike_color: row.color } : {}),
    ...(row.year !== null ? { bike_year: row.year } : {}),
    start_date: row.start_date,
    end_date: row.end_date,
    terms: row.terms,
    status: effectiveStatus,
    days_remaining: Math.max(0, row.days_remaining ?? 0),
    ...(row.voided_at ? { voided_at: row.voided_at } : {}),
    ...(row.void_reason ? { void_reason: row.void_reason } : {}),
    ...(row.voided_by_return_id
      ? {
          return_id: row.voided_by_return_id,
          return_no: formatSyntheticReturnNo(row.voided_by_return_id),
        }
      : {}),
    claims: claims.map(mapWarrantyClaimAdminRowToModel),
    ...(row.claims_count !== null ? { claims_count: row.claims_count } : {}),
    ...(row.open_claims_count !== null ? { open_claims_count: row.open_claims_count } : {}),
    created_at: row.created_at,
  };
}

export function buildRequestReturnRpcParams(input: {
  sale_id: string;
  reason: string;
  condition?: string;
  refund_amount: number;
  refund_method?: PaymentMethod;
  is_exchange: boolean;
}): RequestReturnRpcParams {
  const refundAmount = Math.max(0, Math.round(input.refund_amount));
  if (!input.reason.trim()) {
    throw new ServiceError('Return reason is required.', 400, '23514', 'reason');
  }

  return {
    p_sale_id: input.sale_id,
    p_reason: input.reason.trim(),
    p_condition: input.condition?.trim() ? input.condition.trim() : null,
    p_refund_amount: refundAmount,
    p_refund_method: refundAmount > 0 ? input.refund_method ?? null : null,
    p_is_exchange: Boolean(input.is_exchange),
  };
}

export function buildDecideReturnRpcParams(
  returnId: string,
  approve: boolean,
  options?: { note?: string; refund_reference_no?: string },
): DecideReturnRpcParams {
  if (!approve && (!options?.note || !options.note.trim())) {
    throw new ServiceError('Rejection reason is required.', 400, '23514', 'note');
  }

  return {
    p_return_id: returnId,
    p_approve: approve,
    p_note: options?.note?.trim() ? options.note.trim() : null,
    p_refund_reference_no:
      approve && options?.refund_reference_no?.trim()
        ? options.refund_reference_no.trim()
        : null,
  };
}

export function buildInspectReturnRpcParams(
  returnId: string,
  outcome: 'In Stock' | 'Workshop',
  note?: string,
): InspectReturnRpcParams {
  const trimmedNote = note?.trim() ?? '';
  if (outcome === 'Workshop' && !trimmedNote) {
    throw new ServiceError(
      'An inspection note is required when routing a bike to Workshop.',
      400,
      '23514',
      'note',
    );
  }
  return {
    p_return_id: returnId,
    p_result: toDbInspectionResult(outcome),
    p_note: trimmedNote || null,
  };
}

export function buildAddWarrantyClaimRpcParams(
  warrantyId: string,
  input: { date?: string; issue: string },
): AddWarrantyClaimRpcParams {
  if (!input.issue.trim()) {
    throw new ServiceError('Issue description is required.', 400, '23514', 'issue');
  }
  const params: AddWarrantyClaimRpcParams = {
    p_warranty_id: warrantyId,
    p_issue: input.issue.trim(),
  };
  if (input.date?.trim()) {
    params.p_claim_date = input.date.trim();
  }
  return params;
}

export function buildUpdateWarrantyClaimRpcParams(
  claimId: string,
  patch: { status: WarrantyClaimStatus; resolution_note?: string },
): UpdateWarrantyClaimRpcParams {
  const trimmedNote = patch.resolution_note?.trim() ?? '';
  if ((patch.status === 'Resolved' || patch.status === 'Rejected') && !trimmedNote) {
    throw new ServiceError(
      'A resolution note is required when closing a claim.',
      400,
      '23514',
      'resolution_note',
    );
  }
  return {
    p_claim_id: claimId,
    p_status: toDbWarrantyClaimStatus(patch.status),
    p_resolution_note: trimmedNote || null,
  };
}

export interface ReturnsDecideRpcResult {
  return_id: string;
  status: string;
  awaiting_inspection: boolean;
  refund_receipt_no: string | null;
  bike_status: string | null;
  warranty_voided: boolean;
}

export function mapReturnDecideFallbackEffects(
  returnRecord: ReturnFullDTO,
  rpcResult: ReturnsDecideRpcResult,
  bikeNewStatusOverride?: MotorcycleStatus,
): ReturnApprovalEffects {
  const bikeNewStatus: MotorcycleStatus =
    bikeNewStatusOverride ??
    (rpcResult.bike_status ? fromDbBikeStatus(rpcResult.bike_status) : 'Returned');

  return {
    return_record: returnRecord,
    bike_new_status: bikeNewStatus,
    awaiting_inspection: Boolean(rpcResult.awaiting_inspection),
    ...(rpcResult.refund_receipt_no ? { refund_receipt_no: rpcResult.refund_receipt_no } : {}),
    warranty_voided: Boolean(rpcResult.warranty_voided),
  };
}

const RETURNS_AND_WARRANTY_HINT_FIELD_MAP: Record<string, string> = {
  reason: 'reason',
  condition: 'condition',
  refund_amount: 'refund_amount',
  refund_method: 'refund_method',
  refund_reference_no: 'refund_reference_no',
  note: 'note',
  result: 'result',
  issue: 'issue',
  claim_date: 'claim_date',
  status: 'status',
  resolution_note: 'resolution_note',
};

export function mapSupabaseReturnError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'returns',
    recordLabel: 'Return',
    onSessionExpired,
    hintFieldMap: RETURNS_AND_WARRANTY_HINT_FIELD_MAP,
    duplicateMessage: 'An open return or duplicate exchange link already exists.',
    foreignKeyMessage: 'Referenced sale or return record could not be found.',
    validationFallback: 'Validation failed. Check your return details and try again.',
  });
}

export function mapSupabaseWarrantyError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'warranty',
    recordLabel: 'Warranty',
    onSessionExpired,
    hintFieldMap: RETURNS_AND_WARRANTY_HINT_FIELD_MAP,
    duplicateMessage: 'A duplicate warranty claim entry was detected.',
    foreignKeyMessage: 'Referenced warranty record could not be found.',
    validationFallback: 'Validation failed. Check your warranty claim details and try again.',
  });
}

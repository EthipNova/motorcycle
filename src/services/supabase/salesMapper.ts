import { ServiceError } from '@/services/mock/store';
import type {
  DiscountApprovalStatus,
  InstallmentInterval,
  InstallmentRowStatus,
  PaymentEnrichedDTO,
  PaymentMethod,
  PaymentSummaryDTO,
  SaleDTO,
  SaleEligibleBikeDTO,
  SaleEnrichedBase,
  SalePlanType,
  SaleStatus,
  SaleWithCostDTO,
  SaleWithoutCostDTO,
  UserRole,
} from '@/types';
import { mapSupabaseError } from './errors';
import { fromDbBikeStatus } from './inventoryMapper';

export interface DbSaleAdminRow {
  id: string;
  sale_no: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string | null;
  motorcycle_id: string;
  brand: string | null;
  model_name: string | null;
  color: string | null;
  year: number | null;
  vin: string | null;
  sold_by: string;
  sold_by_name: string | null;
  list_price: number;
  discount: number;
  discount_reason: string | null;
  discount_approval: string;
  discount_approved_by_name: string | null;
  discount_decided_at: string | null;
  discount_decision_note: string | null;
  final_price: number;
  payment_plan: string | null;
  status: string;
  cancelled_reason: string | null;
  cancelled_by_name: string | null;
  cancelled_at: string | null;
  exchange_of_return_id: string | null;
  paid: number;
  balance: number;
  receipt_nos: string | null;
  overdue_count: number | null;
  next_due_date: string | null;
  warranty_id: string | null;
  warranty_status: string | null;
  warranty_end_date: string | null;
  bike_cost_at_sale: number | null;
  gross_profit: number | null;
  created_at: string;
  created_on: string | null;
  updated_at: string | null;
}

export interface DbSaleInstallmentRow {
  id: string;
  sale_id: string;
  installment_no: number;
  due_date: string;
  amount: number;
  is_paid: boolean;
  is_overdue: boolean;
}

export interface DbSalePaymentRow {
  id: string;
  receipt_no: string;
  sale_id: string;
  sale_no: string;
  customer_id: string;
  customer_name: string;
  brand: string | null;
  model_name: string | null;
  vin: string | null;
  amount: number;
  method: string;
  reference_no: string | null;
  paid_at: string;
  paid_on: string | null;
  note: string | null;
  return_id: string | null;
  is_refund: boolean;
  received_by_name: string | null;
  balance_after: number | null;
}

export interface DbSaleEligibleBikeRow {
  id: string;
  vin: string;
  brand: string;
  model_name: string;
  engine_cc: number;
  color: string;
  year: number;
  list_price: number;
  status: string;
  open_sale_id: string | null;
  reserved_for_customer_id: string | null;
  is_available: boolean;
}

export interface CreateSaleRpcParams {
  p_customer_id: string;
  p_motorcycle_id: string;
  p_discount: number;
  p_discount_reason: string | null;
  p_payment_plan?: SalePlanType;
  p_amount?: number;
  p_method?: PaymentMethod;
  p_reference_no?: string | null;
  p_paid_at?: string;
  p_installment_count?: number;
  p_interval?: InstallmentInterval;
  p_first_due_date?: string;
}

export interface RecordPaymentRpcParams {
  p_sale_id: string;
  p_amount: number;
  p_method: PaymentMethod;
  p_reference_no: string | null;
  p_paid_at: string;
  p_note: string | null;
  p_payment_plan?: SalePlanType;
  p_installment_count?: number;
  p_interval?: InstallmentInterval;
  p_first_due_date?: string;
}

const DB_TO_UI_SALE_STATUS: Record<string, SaleStatus> = {
  reserved: 'Reserved',
  active: 'Active',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const UI_TO_DB_SALE_STATUS: Record<SaleStatus, string> = {
  Reserved: 'reserved',
  Active: 'active',
  Completed: 'completed',
  Cancelled: 'cancelled',
};

const DB_TO_UI_DISCOUNT: Record<string, DiscountApprovalStatus> = {
  none: 'None',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

const UI_TO_DB_DISCOUNT: Record<DiscountApprovalStatus, string> = {
  None: 'none',
  Pending: 'pending',
  Approved: 'approved',
  Rejected: 'rejected',
};

const DB_TO_UI_PLAN: Record<string, SalePlanType> = {
  full: 'full',
  deposit: 'deposit',
  installments: 'installments',
};

const DB_TO_UI_METHOD: Record<string, PaymentMethod> = {
  cash: 'cash',
  bank: 'bank',
  mobile: 'mobile',
};

export function fromDbSaleStatus(raw: string): SaleStatus {
  return DB_TO_UI_SALE_STATUS[raw.trim().toLowerCase()] ?? 'Reserved';
}

export function toDbSaleStatus(status: SaleStatus): string {
  return UI_TO_DB_SALE_STATUS[status];
}

export function fromDbDiscountApproval(raw: string): DiscountApprovalStatus {
  return DB_TO_UI_DISCOUNT[raw.trim().toLowerCase()] ?? 'None';
}

export function toDbDiscountApproval(status: DiscountApprovalStatus): string {
  return UI_TO_DB_DISCOUNT[status];
}

export function fromDbPaymentPlan(raw: string | null): SalePlanType | undefined {
  if (!raw) return undefined;
  return DB_TO_UI_PLAN[raw.trim().toLowerCase()];
}

export function fromDbPaymentMethod(raw: string): PaymentMethod {
  return DB_TO_UI_METHOD[raw.trim().toLowerCase()] ?? 'cash';
}

export function formatSaleBikeLabel(
  brand: string | null,
  modelName: string | null,
  color: string | null,
): string {
  const base = [brand, modelName].filter(Boolean).join(' ') || 'Motorcycle';
  return color ? `${base} (${color})` : base;
}

export function mapSaleInstallmentRowToStatus(row: DbSaleInstallmentRow): InstallmentRowStatus {
  const state: InstallmentRowStatus['state'] = row.is_paid
    ? 'Paid'
    : row.is_overdue
      ? 'Overdue'
      : 'Due';
  return {
    number: row.installment_no,
    due_date: row.due_date,
    amount: row.amount,
    paid_toward: row.is_paid ? row.amount : 0,
    remaining: row.is_paid ? 0 : row.amount,
    state,
  };
}

/**
 * Maps a `sales_admin` row plus optional `sale_installments` rows into role-masked `SaleDTO`.
 * Per DB masking (`OWNER ONLY`), `bike_cost_at_sale` and `gross_profit` are omitted unless present.
 */
export function mapSaleAdminRowToDTO(
  row: DbSaleAdminRow,
  installments: DbSaleInstallmentRow[] = [],
): SaleDTO {
  const uiStatus = fromDbSaleStatus(row.status);
  const uiDiscountApproval = fromDbDiscountApproval(row.discount_approval);
  const overdueCount = row.overdue_count ?? 0;

  const base: SaleEnrichedBase = {
    id: row.id,
    sale_no: row.sale_no,
    customer_id: row.customer_id,
    customer_name: row.customer_name,
    customer_phone: row.customer_phone ?? '',
    motorcycle_id: row.motorcycle_id,
    bike_vin: row.vin ?? '',
    bike_label: formatSaleBikeLabel(row.brand, row.model_name, row.color),
    bike_color: row.color ?? '',
    bike_year: row.year ?? new Date().getFullYear(),
    bike_status:
      uiStatus === 'Completed'
        ? 'Sold'
        : uiStatus === 'Cancelled'
          ? 'In Stock'
          : 'Reserved',
    sold_by: row.sold_by,
    sold_by_name: row.sold_by_name ?? 'Staff',
    list_price: row.list_price,
    discount: row.discount,
    ...(row.discount_reason ? { discount_reason: row.discount_reason } : {}),
    discount_approval_status: uiDiscountApproval,
    ...(row.discount_approved_by_name
      ? { discount_approved_by_name: row.discount_approved_by_name }
      : {}),
    ...(row.discount_decided_at ? { discount_decided_at: row.discount_decided_at } : {}),
    ...(row.discount_decision_note ? { discount_decision_note: row.discount_decision_note } : {}),
    ...(uiDiscountApproval === 'Rejected' && row.discount_decision_note
      ? { discount_rejection_reason: row.discount_decision_note }
      : {}),
    final_price: row.final_price,
    plan_type: fromDbPaymentPlan(row.payment_plan),
    status: uiStatus,
    ...(row.cancelled_reason ? { cancel_reason: row.cancelled_reason } : {}),
    ...(row.cancelled_by_name ? { cancelled_by_name: row.cancelled_by_name } : {}),
    ...(row.cancelled_at ? { cancelled_at: row.cancelled_at } : {}),
    ...(row.exchange_of_return_id ? { exchange_return_id: row.exchange_of_return_id } : {}),
    created_at: row.created_at,
    ...(row.created_on ? { created_on: row.created_on } : {}),
    paid_amount: row.paid,
    balance_due: row.balance,
    overdue_count: overdueCount,
    ...(row.next_due_date ? { next_due_date: row.next_due_date } : {}),
    has_overdue_installment:
      overdueCount > 0 || installments.some((inst) => !inst.is_paid && inst.is_overdue),
    installment_schedule_status: installments.map(mapSaleInstallmentRowToStatus),
    ...(row.warranty_id ? { warranty_id: row.warranty_id } : {}),
    ...(row.warranty_status ? { warranty_status: row.warranty_status } : {}),
    ...(row.warranty_end_date ? { warranty_end_date: row.warranty_end_date } : {}),
    has_approved_return: false,
  };

  if (
    row.bike_cost_at_sale !== null &&
    row.bike_cost_at_sale !== undefined &&
    row.gross_profit !== null &&
    row.gross_profit !== undefined
  ) {
    return {
      ...base,
      bike_cost_at_sale: row.bike_cost_at_sale,
      gross_profit: row.gross_profit,
    } as SaleWithCostDTO;
  }

  return base as SaleWithoutCostDTO;
}

export function mapSalePaymentRowToDTO(row: DbSalePaymentRow): PaymentEnrichedDTO {
  return {
    id: row.id,
    sale_id: row.sale_id,
    amount: row.amount,
    method: fromDbPaymentMethod(row.method),
    ...(row.reference_no ? { reference_no: row.reference_no } : {}),
    receipt_no: row.receipt_no,
    received_by: '',
    paid_at: row.paid_at,
    ...(row.paid_on ? { paid_on: row.paid_on } : {}),
    is_refund: Boolean(row.is_refund || row.amount < 0),
    ...(row.note ? { note: row.note } : {}),
    ...(row.return_id ? { return_id: row.return_id } : {}),
    sale_no: row.sale_no,
    customer_id: row.customer_id,
    customer_name: row.customer_name,
    bike_vin: row.vin ?? '',
    bike_label: [row.brand, row.model_name].filter(Boolean).join(' ') || 'Motorcycle',
    received_by_name: row.received_by_name ?? 'Staff',
    ...(row.balance_after !== null && row.balance_after !== undefined
      ? { remaining_balance_after: row.balance_after }
      : {}),
  };
}

export function mapEligibleBikeRowToDTO(row: DbSaleEligibleBikeRow): SaleEligibleBikeDTO {
  return {
    id: row.id,
    vin: row.vin,
    brand: row.brand,
    model_name: row.model_name,
    engine_cc: row.engine_cc,
    color: row.color,
    year: row.year,
    list_price: row.list_price,
    status: fromDbBikeStatus(row.status),
    ...(row.open_sale_id ? { open_sale_id: row.open_sale_id } : {}),
    ...(row.reserved_for_customer_id
      ? { reserved_for_customer_id: row.reserved_for_customer_id }
      : {}),
    is_available: Boolean(row.is_available),
  };
}

export function mapPaymentSummaryResponse(raw: unknown): PaymentSummaryDTO {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    cash_collected: typeof obj.cash_collected === 'number' ? obj.cash_collected : 0,
    outstanding_balances:
      typeof obj.outstanding_balances === 'number' ? obj.outstanding_balances : 0,
    overdue_installments:
      typeof obj.overdue_installments === 'number' ? obj.overdue_installments : 0,
  };
}

/**
 * Builds the `sales_create` RPC payload according to role and discount rules:
 * - Sales staff with `discount > 0` sends NO payment or plan parameters so the sale
 *   saves as `pending` approval.
 * - Discount 0 or Owner/Manager discount sends payment & plan parameters atomically.
 */
export function buildCreateSaleRpcParams(
  actorRole: UserRole,
  input: {
    customer_id: string;
    motorcycle_id: string;
    discount: number;
    discount_reason?: string;
    plan_type?: SalePlanType;
    installment_config?: {
      installment_count: number;
      interval: InstallmentInterval;
      first_due_date: string;
      downpayment: number;
    };
    initial_payment?: {
      amount: number;
      method: PaymentMethod;
      reference_no?: string;
      paid_at?: string;
      note?: string;
    };
  },
): CreateSaleRpcParams {
  const discount = Math.max(0, Math.round(input.discount));
  if (discount > 0 && (!input.discount_reason || !input.discount_reason.trim())) {
    throw new ServiceError(
      'A reason is required whenever a discount is applied.',
      400,
      '23514',
      'discount_reason',
    );
  }

  const base: CreateSaleRpcParams = {
    p_customer_id: input.customer_id,
    p_motorcycle_id: input.motorcycle_id,
    p_discount: discount,
    p_discount_reason: discount > 0 ? input.discount_reason!.trim() : null,
  };

  const isSalesPendingDiscount = actorRole === 'sales' && discount > 0;
  if (isSalesPendingDiscount) {
    return base;
  }

  const plan = input.plan_type ?? 'full';
  const method = input.initial_payment?.method ?? 'cash';
  const amount = Math.round(input.initial_payment?.amount ?? 0);
  const referenceNo =
    method === 'bank' || method === 'mobile'
      ? input.initial_payment?.reference_no?.trim() || null
      : null;

  const withPayment: CreateSaleRpcParams = {
    ...base,
    p_payment_plan: plan,
    p_amount: amount,
    p_method: method,
    p_reference_no: referenceNo,
    p_paid_at: input.initial_payment?.paid_at || new Date().toISOString(),
  };

  if (plan === 'installments' && input.installment_config) {
    withPayment.p_installment_count = Math.round(input.installment_config.installment_count);
    withPayment.p_interval = input.installment_config.interval;
    withPayment.p_first_due_date = input.installment_config.first_due_date;
  }

  return withPayment;
}

/**
 * Builds the `sales_record_payment` RPC payload:
 * - Plan fields are included ONLY when `!hasExistingPlan` (i.e. `payment_plan === null`).
 * - Later payments omit plan parameters completely.
 */
export function buildRecordPaymentRpcParams(
  hasExistingPlan: boolean,
  input: {
    sale_id: string;
    amount: number;
    method: PaymentMethod;
    reference_no?: string;
    paid_at?: string;
    note?: string;
    plan_type?: SalePlanType;
    installment_count?: number;
    interval?: InstallmentInterval;
    first_due_date?: string;
  },
): RecordPaymentRpcParams {
  const method = input.method;
  const referenceNo =
    method === 'bank' || method === 'mobile' ? input.reference_no?.trim() || null : null;

  const params: RecordPaymentRpcParams = {
    p_sale_id: input.sale_id,
    p_amount: Math.round(input.amount),
    p_method: method,
    p_reference_no: referenceNo,
    p_paid_at: input.paid_at || new Date().toISOString(),
    p_note: input.note?.trim() ? input.note.trim() : null,
  };

  if (!hasExistingPlan) {
    const plan = input.plan_type ?? 'full';
    params.p_payment_plan = plan;
    if (plan === 'installments') {
      if (input.installment_count !== undefined) {
        params.p_installment_count = Math.round(input.installment_count);
      }
      if (input.interval) {
        params.p_interval = input.interval;
      }
      if (input.first_due_date) {
        params.p_first_due_date = input.first_due_date;
      }
    }
  }

  return params;
}

const SALE_HINT_FIELD_MAP: Record<string, string> = {
  customer_id: 'customer_id',
  motorcycle_id: 'motorcycle_id',
  discount: 'discount',
  discount_reason: 'discount_reason',
  amount: 'amount',
  method: 'method',
  reference_no: 'reference_no',
  paid_at: 'paid_at',
  payment_plan: 'payment_plan',
  installment_count: 'installment_count',
  interval: 'interval',
  first_due_date: 'first_due_date',
  note: 'note',
  reason: 'reason',
  date_range: 'date_range',
};

export function mapSupabaseSaleError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'sales',
    recordLabel: 'Sale',
    onSessionExpired,
    hintFieldMap: SALE_HINT_FIELD_MAP,
    duplicateMessage: 'This motorcycle already has an open reservation or sale.',
    foreignKeyMessage: 'Selected customer or motorcycle reference is invalid.',
    validationFallback: 'Validation failed. Check your sale details and try again.',
  });
}

export function mapSupabasePaymentError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'payments',
    recordLabel: 'Payment',
    onSessionExpired,
    hintFieldMap: SALE_HINT_FIELD_MAP,
    duplicateMessage: 'A duplicate payment receipt was detected. Please try again.',
    foreignKeyMessage: 'Selected sale reference is invalid.',
    validationFallback: 'Validation failed. Check the payment details and try again.',
  });
}

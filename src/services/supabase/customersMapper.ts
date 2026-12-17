import { differenceInDays, parseISO, startOfDay } from 'date-fns';
import { ServiceError } from '@/services/mock/store';
import type {
  Customer,
  CustomerListDTO,
  DiscountApprovalStatus,
  FollowUpEntry,
  PaymentEnrichedDTO,
  PaymentMethod,
  SaleDTO,
  SaleStatus,
  WarrantyEnrichedDTO,
  WarrantyStatus,
} from '@/types';
import { mapSupabaseError } from './errors';
import { formatLocalDateISO } from './leadsMapper';

export interface DbCustomerAdminRow {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  address: string;
  national_id_no: string;
  created_at: string;
  updated_at: string | null;
  created_by_name: string | null;
  balance_owed: number;
  vins: string | null;
  next_follow_up_date: string | null;
  next_follow_up_note: string | null;
}

export interface DbCustomerFollowUpRow {
  id: string;
  customer_id: string;
  note: string;
  due_date: string | null;
  done_at: string | null;
  done_by_name: string | null;
  created_at: string;
}

export interface DbCustomerPurchaseRow {
  sale_id: string;
  sale_no: string;
  customer_id: string;
  motorcycle_id: string;
  brand: string | null;
  model_name: string | null;
  color: string | null;
  year: number | null;
  vin: string | null;
  list_price: number;
  discount: number;
  final_price: number;
  status: string;
  discount_approval: string | null;
  created_at: string;
  paid: number;
  balance: number;
}

export interface DbCustomerPaymentRow {
  id: string;
  sale_id: string;
  customer_id: string;
  receipt_no: string;
  amount: number;
  method: string;
  reference_no: string | null;
  paid_at: string;
  received_by_name: string | null;
  is_refund: boolean;
}

export interface DbCustomerWarrantyRow {
  id: string;
  sale_id: string;
  customer_id: string;
  brand: string | null;
  model_name: string | null;
  vin: string | null;
  start_date: string;
  end_date: string;
  status: string;
  terms: string | null;
}

export interface CreateCustomerRpcParams {
  p_full_name: string;
  p_phone: string;
  p_email: string | null;
  p_address: string;
  p_national_id_no: string;
}

export type CustomerUpdateChanges = Partial<{
  full_name: string;
  phone: string;
  email: string | null;
  address: string;
  national_id_no: string;
}>;

const DB_SALE_STATUS_MAP: Record<string, SaleStatus> = {
  reserved: 'Reserved',
  active: 'Active',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const DB_DISCOUNT_APPROVAL_MAP: Record<string, DiscountApprovalStatus> = {
  none: 'None',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

const DB_PAYMENT_METHOD_MAP: Record<string, PaymentMethod> = {
  cash: 'cash',
  bank: 'bank',
  mobile: 'mobile',
};

export function fromDbSaleStatus(raw: string): SaleStatus {
  return DB_SALE_STATUS_MAP[raw.trim().toLowerCase()] ?? 'Reserved';
}

export function fromDbDiscountApproval(raw: string | null): DiscountApprovalStatus {
  if (!raw) return 'None';
  return DB_DISCOUNT_APPROVAL_MAP[raw.trim().toLowerCase()] ?? 'None';
}

export function fromDbPaymentMethod(raw: string): PaymentMethod {
  return DB_PAYMENT_METHOD_MAP[raw.trim().toLowerCase()] ?? 'cash';
}

export function parseVinsText(vins: string | null): string[] {
  if (!vins || !vins.trim()) return [];
  return vins.trim().split(/\s+/).filter(Boolean);
}

export function mapCustomerFollowUpRowToEntry(row: DbCustomerFollowUpRow): FollowUpEntry {
  return {
    id: row.id,
    note: row.note,
    ...(row.due_date ? { due_date: row.due_date } : {}),
    done: Boolean(row.done_at),
    ...(row.done_at ? { done_at: row.done_at } : {}),
    ...(row.done_by_name ? { done_by_name: row.done_by_name } : {}),
    created_by: row.done_by_name ?? '',
    created_at: row.created_at,
  };
}

/**
 * Maps a row from `customers_admin` into frontend `CustomerListDTO`.
 * Money values (`balance_owed`) are integer minor units.
 * `has_overdue` and `purchases_count` are left `undefined` because installment/sales
 * data is not connected in Supabase yet.
 */
export function mapCustomerAdminRowToDTO(
  row: DbCustomerAdminRow,
  followUps: DbCustomerFollowUpRow[] = [],
): CustomerListDTO {
  return {
    id: row.id,
    full_name: row.full_name,
    phone: row.phone,
    ...(row.email ? { email: row.email } : {}),
    address: row.address,
    national_id_number: row.national_id_no,
    ...(row.next_follow_up_date ? { follow_up_date: row.next_follow_up_date } : {}),
    ...(row.next_follow_up_note ? { follow_up_note: row.next_follow_up_note } : {}),
    follow_up_history: followUps.map(mapCustomerFollowUpRowToEntry),
    created_at: row.created_at,
    ...(row.updated_at ? { updated_at: row.updated_at } : {}),
    ...(row.created_by_name ? { created_by_name: row.created_by_name } : {}),
    balance_owed: row.balance_owed ?? 0,
    purchased_vins: parseVinsText(row.vins),
  };
}

export function mapCustomerPurchaseRowToSaleDTO(
  row: DbCustomerPurchaseRow,
  customerName: string,
  customerPhone: string,
): SaleDTO {
  const modelText = [row.brand, row.model_name].filter(Boolean).join(' ') || 'Motorcycle';
  const bikeLabel = row.color ? `${modelText} (${row.color})` : modelText;
  return {
    id: row.sale_id,
    sale_no: row.sale_no,
    customer_id: row.customer_id,
    customer_name: customerName,
    customer_phone: customerPhone,
    motorcycle_id: row.motorcycle_id,
    bike_vin: row.vin ?? '',
    bike_label: bikeLabel,
    bike_color: row.color ?? '',
    bike_year: row.year ?? new Date().getFullYear(),
    bike_status: 'Sold',
    sold_by: '',
    sold_by_name: 'Staff',
    list_price: row.list_price,
    discount: row.discount,
    discount_approval_status: fromDbDiscountApproval(row.discount_approval),
    final_price: row.final_price,
    plan_type: 'full',
    status: fromDbSaleStatus(row.status),
    created_at: row.created_at,
    paid_amount: row.paid,
    balance_due: row.balance,
    has_overdue_installment: false,
    installment_schedule_status: [],
    has_approved_return: false,
  };
}

export function mapCustomerPaymentRowToDTO(
  row: DbCustomerPaymentRow,
  customerName: string,
  purchaseLookup?: Map<string, { saleNo: string; vin: string; bikeLabel: string }>,
): PaymentEnrichedDTO {
  const linked = purchaseLookup?.get(row.sale_id);
  return {
    id: row.id,
    sale_id: row.sale_id,
    amount: row.amount,
    method: fromDbPaymentMethod(row.method),
    ...(row.reference_no ? { reference_no: row.reference_no } : {}),
    receipt_no: row.receipt_no,
    received_by: '',
    paid_at: row.paid_at,
    is_refund: Boolean(row.is_refund || row.amount < 0),
    sale_no: linked?.saleNo ?? '',
    customer_id: row.customer_id,
    customer_name: customerName,
    bike_vin: linked?.vin ?? '',
    bike_label: linked?.bikeLabel ?? 'Motorcycle',
    received_by_name: row.received_by_name ?? 'Staff',
  };
}

export function mapCustomerWarrantyRowToDTO(
  row: DbCustomerWarrantyRow,
  customerName: string,
  customerPhone: string,
  localToday = formatLocalDateISO(),
): WarrantyEnrichedDTO {
  const rawStatus = row.status.trim().toLowerCase();
  const status: WarrantyStatus =
    rawStatus === 'voided'
      ? 'Voided'
      : row.end_date < localToday
        ? 'Expired'
        : 'Active';

  let daysRemaining = 0;
  if (status === 'Active') {
    const endParsed = parseISO(row.end_date);
    const todayParsed = parseISO(localToday);
    if (!Number.isNaN(endParsed.getTime()) && !Number.isNaN(todayParsed.getTime())) {
      daysRemaining = Math.max(0, differenceInDays(startOfDay(endParsed), startOfDay(todayParsed)));
    }
  }

  return {
    id: row.id,
    sale_id: row.sale_id,
    motorcycle_id: '',
    customer_id: row.customer_id,
    start_date: row.start_date,
    end_date: row.end_date,
    terms: row.terms ?? '',
    claims: [],
    status,
    days_remaining: daysRemaining,
    sale_no: '',
    bike_vin: row.vin ?? '',
    bike_label: [row.brand, row.model_name].filter(Boolean).join(' ') || 'Motorcycle',
    customer_name: customerName,
    customer_phone: customerPhone,
  };
}

export function buildCreateCustomerRpcParams(input: {
  full_name: string;
  phone: string;
  email?: string;
  address: string;
  national_id_number: string;
}): CreateCustomerRpcParams {
  return {
    p_full_name: input.full_name.trim(),
    p_phone: input.phone.trim(),
    p_email: input.email?.trim() ? input.email.trim() : null,
    p_address: input.address.trim(),
    p_national_id_no: input.national_id_number.trim(),
  };
}

/**
 * Builds minimal-diff `p_changes` payload for `customers_update`.
 * Only changed fields among `full_name`, `phone`, `email`, `address`, `national_id_no` are sent.
 */
export function buildUpdateCustomerChanges(
  current: Pick<
    Customer,
    'full_name' | 'phone' | 'email' | 'address' | 'national_id_number'
  > | null,
  patch: Partial<
    Pick<Customer, 'full_name' | 'phone' | 'email' | 'address' | 'national_id_number'>
  >,
): CustomerUpdateChanges {
  const changes: CustomerUpdateChanges = {};

  if (patch.full_name !== undefined) {
    const next = patch.full_name.trim();
    if (!current || next !== current.full_name) {
      changes.full_name = next;
    }
  }

  if (patch.phone !== undefined) {
    const next = patch.phone.trim();
    if (!current || next !== current.phone) {
      changes.phone = next;
    }
  }

  if (patch.email !== undefined) {
    const next = patch.email.trim() ? patch.email.trim() : null;
    const prev = current?.email?.trim() ? current.email.trim() : null;
    if (!current || next !== prev) {
      changes.email = next;
    }
  }

  if (patch.address !== undefined) {
    const next = patch.address.trim();
    if (!current || next !== current.address) {
      changes.address = next;
    }
  }

  if (patch.national_id_number !== undefined) {
    const next = patch.national_id_number.trim();
    if (!current || next !== current.national_id_number) {
      changes.national_id_no = next;
    }
  }

  return changes;
}

export function mapSupabaseCustomerError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'customers',
    recordLabel: 'Customer',
    onSessionExpired,
    hintFieldMap: {
      phone: 'phone',
      national_id_no: 'national_id_number',
      full_name: 'full_name',
      email: 'email',
      address: 'address',
    },
    duplicateMessagesByField: {
      phone: 'A customer with this phone number already exists.',
      national_id_no: 'A customer with this National ID number already exists.',
      national_id_number: 'A customer with this National ID number already exists.',
    },
    duplicateMessage: 'A customer with this phone number or National ID already exists.',
    validationFallback: 'Validation failed. Check the customer details and try again.',
  });
}

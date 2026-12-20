export type UserRole = 'owner' | 'manager' | 'sales' | 'cashier' | 'storekeeper';
export type UserStatus = 'active' | 'deactivated';

export type BikeBodyType = 'sport' | 'naked' | 'adventure' | 'cruiser' | 'commuter';

export type MotorcycleStatus =
  | 'Ordered'
  | 'In Transit'
  | 'In Stock'
  | 'Reserved'
  | 'Sold'
  | 'Returned'
  | 'Workshop';

export type LeadStatus = 'New' | 'Contacted' | 'Converted' | 'Closed';
export type LeadSource = 'Website inquiry' | 'Book a Visit' | 'Contact form';

export type DiscountApprovalStatus = 'None' | 'Pending' | 'Approved' | 'Rejected';
export type SaleStatus = 'Reserved' | 'Active' | 'Completed' | 'Cancelled';
export type SalePlanType = 'full' | 'deposit' | 'installments';
export type InstallmentInterval = 'weekly' | 'biweekly' | 'monthly';

export type PaymentMethod = 'cash' | 'bank' | 'mobile';

export type WarrantyStatus = 'Active' | 'Expired' | 'Voided';
export type WarrantyClaimStatus = 'Open' | 'In Review' | 'Resolved' | 'Rejected';

export type ReturnStatus = 'Pending' | 'Approved' | 'Rejected' | 'Completed';

export type POStatus = 'Ordered' | 'In Transit' | 'Partially Received' | 'Received' | 'Cancelled';

export type ExpenseCategory =
  | 'Rent'
  | 'Salaries'
  | 'Utilities'
  | 'Transport'
  | 'Marketing'
  | 'Maintenance'
  | 'Licenses and Taxes'
  | 'Other';

export interface Attachment {
  id: string;
  name: string;
  category: 'photo' | 'invoice' | 'customs' | 'inspection' | 'other';
  mime_type: string;
  size_bytes: number;
  url: string;
  uploaded_by: string;
  uploaded_at: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  username: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
  deactivation_reason?: string;
  password_hash: string;
  created_at: string;
  last_login_at?: string;
}

export type SafeUser = Omit<User, 'password_hash'>;

export interface Model {
  id: string;
  brand: string;
  name: string;
  engine_cc: number;
  body_type: BikeBodyType;
  default_price: number; // integer minor units
  warranty_months: number;
  photo: string;
  is_active: boolean;
  deactivation_reason?: string;
  created_at: string;
}

export interface Motorcycle {
  id: string;
  vin: string;
  engine_no: string;
  model_id: string;
  color: string;
  year: number;
  cost: number; // integer minor units
  supplier_id?: string;
  po_id?: string;
  status: MotorcycleStatus;
  location: string;
  list_price: number; // integer minor units
  show_on_website: boolean;
  arrived_on?: string;
  condition_note?: string;
  photos: string[];
  attachments: Attachment[];
  created_at: string;
}

export interface MotorcycleEvent {
  id: string;
  motorcycle_id: string;
  from_status: MotorcycleStatus | null;
  to_status: MotorcycleStatus;
  changed_by: string;
  changed_by_name: string;
  note?: string;
  created_at: string;
}

export interface Supplier {
  id: string;
  name: string;
  contact_person: string;
  phone: string;
  email?: string;
  address: string;
  notes?: string;
  is_active: boolean;
  deactivation_reason?: string;
  attachments: Attachment[];
  created_at: string;
}

export interface POLine {
  id: string;
  model_id: string;
  quantity: number;
  unit_cost: number; // integer minor units
}

export interface PurchaseOrder {
  id: string;
  po_number: string;
  supplier_id: string;
  status: POStatus;
  lines: POLine[];
  ordered_at: string;
  expected_at?: string;
  notes?: string;
  cancel_reason?: string;
  attachments: Attachment[];
  created_by: string;
}

export interface SupplierPayment {
  id: string;
  supplier_id: string;
  po_id: string;
  amount: number; // integer minor units
  method: PaymentMethod;
  reference_no?: string;
  paid_at: string;
  recorded_by: string;
  note?: string;
}

export interface FollowUpEntry {
  id: string;
  note: string;
  due_date?: string;
  done: boolean;
  done_at?: string;
  done_by_name?: string;
  created_by: string;
  created_at: string;
}

export interface Customer {
  id: string;
  full_name: string;
  phone: string;
  email?: string;
  address: string;
  national_id_number: string;
  follow_up_date?: string;
  follow_up_note?: string;
  follow_up_history: FollowUpEntry[];
  created_at: string;
}

export interface InstallmentScheduleItem {
  number: number;
  due_date: string;
  amount: number; // integer minor units
}

export interface InstallmentPlan {
  installment_count: number;
  interval: InstallmentInterval;
  first_due_date: string;
  schedule: InstallmentScheduleItem[];
}

export interface Sale {
  id: string;
  sale_no: string;
  customer_id: string;
  motorcycle_id: string;
  sold_by: string;
  list_price: number;
  discount: number;
  requested_discount?: number;
  discount_reason?: string;
  discount_approval_status: DiscountApprovalStatus;
  discount_approved_by?: string;
  discount_rejection_reason?: string;
  final_price: number;
  bike_cost_at_sale: number;
  plan_type: SalePlanType;
  installment_plan?: InstallmentPlan;
  status: SaleStatus;
  cancel_reason?: string;
  cancelled_by?: string;
  exchange_return_id?: string;
  created_at: string;
  completed_at?: string;
}

export interface Payment {
  id: string;
  sale_id: string;
  amount: number; // negative for refunds
  method: PaymentMethod;
  reference_no?: string;
  receipt_no: string;
  received_by: string;
  paid_at: string;
  is_refund: boolean;
  note?: string;
}

export interface WarrantyClaim {
  id: string;
  date: string;
  issue: string;
  status: WarrantyClaimStatus;
  resolution_note?: string;
  logged_by: string;
  logged_by_name?: string;
  created_at?: string;
  updated_at: string;
}

export interface Warranty {
  id: string;
  sale_id: string;
  motorcycle_id: string;
  customer_id: string;
  start_date: string;
  end_date: string;
  terms: string;
  voided_at?: string;
  void_reason?: string;
  return_id?: string;
  claims: WarrantyClaim[];
}

export interface ReturnRecord {
  id: string;
  return_no: string;
  sale_id: string;
  motorcycle_id: string;
  customer_id: string;
  reason: string;
  condition: string;
  refund_amount: number;
  refund_method?: PaymentMethod;
  requested_by: string;
  approved_by?: string;
  rejection_reason?: string;
  status: ReturnStatus;
  is_exchange: boolean;
  exchange_sale_id?: string;
  inspection_outcome?: 'In Stock' | 'Workshop';
  inspection_note?: string;
  inspected_by?: string;
  inspected_at?: string;
  created_at: string;
  approved_at?: string;
}

export interface Expense {
  id: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
  note: string;
  recorded_by: string;
  status: 'Active' | 'Voided';
  void_reason?: string;
  voided_by?: string;
  voided_at?: string;
  created_at: string;
}

export interface LeadNote {
  id: string;
  text: string;
  author_name: string;
  created_at: string;
}

export interface Lead {
  id: string;
  name: string;
  phone: string;
  email?: string;
  source: LeadSource;
  motorcycle_id?: string;
  preferred_date?: string;
  message: string;
  status: LeadStatus;
  notes: LeadNote[];
  follow_up_date?: string;
  close_reason?: string;
  converted_customer_id?: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  user_id: string | null;
  user_name: string;
  user_email?: string;
  user_role: UserRole | null;
  action: string;
  table: string;
  record_id: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  timestamp: string;
  created_on?: string;
}

import type {
  Attachment,
  AuditLog,
  BikeBodyType,
  Customer,
  DiscountApprovalStatus,
  Expense,
  ExpenseCategory,
  InstallmentPlan,
  Lead,
  LeadStatus,
  Model,
  Motorcycle,
  MotorcycleEvent,
  MotorcycleStatus,
  Payment,
  PaymentMethod,
  POLine,
  PurchaseOrder,
  ReturnRecord,
  ReturnStatus,
  SafeUser,
  Sale,
  SalePlanType,
  SaleStatus,
  Supplier,
  SupplierPayment,
  UserRole,
  Warranty,
  WarrantyClaim,
  WarrantyStatus,
} from './domain';

/** Public website bike DTO: strictly omits VIN, engine_no, cost, supplier, PO, arrived_on, and customer data */
export interface PublicMotorcycleDTO {
  id: string;
  model_id: string;
  brand: string;
  model_name: string;
  engine_cc: number;
  body_type: BikeBodyType;
  warranty_months: number;
  color: string;
  year: number;
  list_price: number;
  status: 'In Stock' | 'Reserved';
  photos: string[];
  created_at: string;
}

/** Public warranty lookup result: strictly omits customer PII */
export interface PublicWarrantyCheckDTO {
  found: boolean;
  status?: WarrantyStatus;
  model_name?: string;
  start_date?: string;
  end_date?: string;
  days_remaining?: number;
  void_reason?: string;
  terms?: string;
}

/** Role-masked Model DTO: Storekeeper never receives default_price */
export interface ModelPublicDTO extends Omit<Model, 'default_price'> {
  default_price?: number;
}

export type ModelStorekeeperDTO = Omit<Model, 'default_price'>;

/** Role-masked Motorcycle DTOs */
export interface MotorcycleBaseEnriched {
  id: string;
  vin: string;
  engine_no: string;
  model_id: string;
  brand: string;
  model_name: string;
  engine_cc: number;
  body_type: BikeBodyType;
  color: string;
  year: number;
  supplier_id?: string;
  supplier_name?: string;
  po_id?: string;
  po_number?: string;
  status: MotorcycleStatus;
  location: string;
  show_on_website: boolean;
  arrived_on?: string;
  condition_note?: string;
  photos: string[];
  attachments: Attachment[];
  created_at: string;
  open_sale_id?: string;
  open_sale_customer_id?: string;
  completed_sale_id?: string;
}

export interface MotorcycleOwnerDTO extends MotorcycleBaseEnriched {
  cost: number;
  list_price: number;
}

export interface MotorcycleNoCostDTO extends MotorcycleBaseEnriched {
  list_price: number;
  cost?: never;
}

export interface MotorcycleStoreDTO extends MotorcycleBaseEnriched {
  list_price?: never;
  cost?: never;
}

export type MotorcycleDTO = MotorcycleOwnerDTO | MotorcycleNoCostDTO | MotorcycleStoreDTO;

export interface MotorcycleDetailDTO {
  bike: MotorcycleDTO;
  events: MotorcycleEvent[];
  model: Model | ModelStorekeeperDTO;
}

export type InventorySortField =
  | 'created_at'
  | 'list_price'
  | 'year'
  | 'arrived_on'
  | 'status'
  | 'location'
  | 'brand';

export interface InventoryListResultDTO {
  items: MotorcycleDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface InventoryFilterOptionsDTO {
  brands: string[];
  locations: string[];
  years: number[];
}

export interface InventoryModelLookupDTO {
  id: string;
  brand: string;
  name: string;
  engine_cc: number;
  warranty_months: number;
  photo_path?: string;
  is_active: boolean;
  default_price?: number;
}

export interface InventorySupplierLookupDTO {
  id: string;
  name: string;
  is_active: boolean;
}

export interface InventoryPOLookupDTO {
  id: string;
  po_number: string;
  supplier_id?: string;
  supplier_name?: string;
  status: string;
  order_date?: string;
}

export interface InventoryPOLineLookupDTO {
  id: string;
  po_id: string;
  model_id: string;
  quantity: number;
  unit_cost?: number;
  registered: number;
}

export interface InventoryFormLookupsDTO {
  models: InventoryModelLookupDTO[];
  suppliers: InventorySupplierLookupDTO[];
  purchaseOrders: InventoryPOLookupDTO[];
  poLines: InventoryPOLineLookupDTO[];
}

/** Installment computed row */
export interface InstallmentRowStatus {
  number: number;
  due_date: string;
  amount: number;
  paid_toward: number;
  remaining: number;
  state: 'Paid' | 'Partial' | 'Due' | 'Overdue';
}

/** Role-masked Sale DTO */
export interface SaleEnrichedBase {
  id: string;
  sale_no: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  motorcycle_id: string;
  bike_vin: string;
  bike_label: string;
  bike_color: string;
  bike_year: number;
  bike_status: MotorcycleStatus;
  sold_by: string;
  sold_by_name: string;
  list_price: number;
  discount: number;
  requested_discount?: number;
  discount_reason?: string;
  discount_approval_status: DiscountApprovalStatus;
  discount_approved_by?: string;
  discount_approved_by_name?: string;
  discount_rejection_reason?: string;
  discount_decided_at?: string;
  discount_decision_note?: string;
  final_price: number;
  plan_type?: SalePlanType;
  installment_plan?: InstallmentPlan;
  status: SaleStatus;
  cancel_reason?: string;
  cancelled_by?: string;
  cancelled_by_name?: string;
  cancelled_at?: string;
  exchange_return_id?: string;
  created_at: string;
  created_on?: string;
  completed_at?: string;
  paid_amount: number;
  balance_due: number;
  overdue_count?: number;
  next_due_date?: string;
  has_overdue_installment: boolean;
  installment_schedule_status: InstallmentRowStatus[];
  warranty_id?: string;
  warranty_status?: string;
  warranty_end_date?: string;
  return_id?: string;
  has_approved_return: boolean;
}

export interface SaleWithCostDTO extends SaleEnrichedBase {
  bike_cost_at_sale: number;
  gross_profit: number;
}

export interface SaleWithoutCostDTO extends SaleEnrichedBase {
  bike_cost_at_sale?: never;
  gross_profit?: never;
}

export type SaleDTO = SaleWithCostDTO | SaleWithoutCostDTO;

export type SaleSortField =
  | 'created_at'
  | 'sale_no'
  | 'customer_name'
  | 'final_price'
  | 'paid_amount'
  | 'balance_due'
  | 'status';

export interface SaleListResultDTO {
  items: SaleDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface SaleRepOptionDTO {
  id: string;
  name: string;
}

export interface SaleEligibleBikeDTO {
  id: string;
  vin: string;
  brand: string;
  model_name: string;
  engine_cc: number;
  color: string;
  year: number;
  list_price: number;
  status: MotorcycleStatus;
  open_sale_id?: string;
  reserved_for_customer_id?: string;
  is_available: boolean;
}

export interface PaymentEnrichedDTO extends Payment {
  sale_no: string;
  customer_id: string;
  customer_name: string;
  bike_vin: string;
  bike_label: string;
  received_by_name: string;
  remaining_balance_after?: number;
  paid_on?: string;
  return_id?: string;
}

export type PaymentSortField =
  | 'paid_at'
  | 'receipt_no'
  | 'sale_no'
  | 'customer_name'
  | 'amount'
  | 'method';

export interface PaymentListResultDTO {
  items: PaymentEnrichedDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface PaymentSummaryDTO {
  cash_collected: number;
  outstanding_balances: number;
  overdue_installments: number;
}

export type CustomerSortField =
  | 'created_at'
  | 'full_name'
  | 'balance_owed'
  | 'follow_up_date';

/** Customer enriched */
export interface CustomerListDTO extends Customer {
  purchases_count?: number;
  balance_owed: number;
  has_overdue?: boolean;
  purchased_vins: string[];
  created_by_name?: string;
  updated_at?: string;
}

export interface CustomerListResultDTO {
  items: CustomerListDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface CustomerDetailDTO {
  customer: CustomerListDTO;
  sales: SaleDTO[];
  payments: PaymentEnrichedDTO[];
  warranties: WarrantyEnrichedDTO[];
}

/** Warranty enriched */
export interface WarrantyEnrichedDTO extends Warranty {
  status: WarrantyStatus;
  days_remaining: number;
  sale_no: string;
  bike_vin: string;
  bike_label: string;
  bike_color?: string;
  bike_year?: number;
  customer_name: string;
  customer_phone: string;
  return_no?: string;
  claims_count?: number;
  open_claims_count?: number;
  created_at?: string;
}

export type WarrantySortField =
  | 'created_at'
  | 'start_date'
  | 'end_date'
  | 'effective_status'
  | 'customer_name';

export interface WarrantyListResultDTO {
  items: WarrantyEnrichedDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
}

/** Return DTOs */
export interface ReturnFullDTO extends ReturnRecord {
  sale_no: string;
  bike_vin: string;
  bike_label: string;
  bike_color?: string;
  bike_year?: number;
  customer_name: string;
  customer_phone: string;
  requested_by_name: string;
  approved_by_name?: string;
  decided_by_name?: string;
  decided_at?: string;
  decision_note?: string;
  inspected_by_name?: string;
  exchange_sale_no?: string;
  sale_status?: SaleStatus;
  sale_final_price?: number;
  sale_net_paid?: number;
  completed_at?: string;
  created_on?: string;
  updated_at?: string;
}

export interface ReturnStorekeeperDTO {
  id: string;
  return_no: string;
  motorcycle_id?: string;
  bike_vin: string;
  bike_label: string;
  bike_color: string;
  bike_year?: number;
  bike_status?: MotorcycleStatus;
  condition: string;
  reason?: string;
  status: ReturnStatus;
  approved_at?: string;
  inspection_outcome?: 'In Stock' | 'Workshop';
  inspection_note?: string;
  inspected_at?: string;
  completed_at?: string;
  created_at: string;
}

export type ReturnDTO = ReturnFullDTO | ReturnStorekeeperDTO;

export type ReturnSortField =
  | 'created_at'
  | 'status'
  | 'refund_amount'
  | 'customer_name'
  | 'sale_no';

export interface ReturnListResultDTO {
  items: ReturnDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
}

/** Purchasing DTOs */
export interface SupplierListDTO extends Supplier {
  po_count: number;
  total_ordered: number;
  total_paid: number;
  balance_owed: number;
  last_order_date?: string;
}

export type SupplierSortField =
  | 'name'
  | 'po_count'
  | 'total_ordered'
  | 'balance_owed'
  | 'is_active'
  | 'created_at';

export interface SupplierListResultDTO {
  items: SupplierListDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface POLineEnriched extends POLine {
  model_name: string;
  brand: string;
  received_units: number;
  registered_units?: number;
  line_total?: number;
}

export interface PurchaseOrderEnrichedDTO extends Omit<PurchaseOrder, 'lines'> {
  supplier_name: string;
  lines: POLineEnriched[];
  total_amount: number;
  paid_amount: number;
  balance_owed: number;
  total_units: number;
  registered_units?: number;
  received_units: number;
  order_date?: string;
  created_by_name?: string;
  updated_at?: string;
  linked_bikes: MotorcycleDTO[];
  payments: SupplierPaymentEnrichedDTO[];
}

export type PurchaseOrderSortField =
  | 'order_date'
  | 'po_number'
  | 'supplier_name'
  | 'status'
  | 'total'
  | 'paid'
  | 'balance';

export interface PurchaseOrderListResultDTO {
  items: PurchaseOrderEnrichedDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface SupplierPaymentEnrichedDTO extends SupplierPayment {
  supplier_name: string;
  po_number: string;
  recorded_by_name: string;
  paid_on?: string;
}

export interface ReceivingBikeDTO {
  id: string;
  vin: string;
  engine_no: string;
  model_id: string;
  brand: string;
  model_name: string;
  color: string;
  year: number;
  status: 'Ordered' | 'In Transit';
  location: string;
  condition_note?: string;
  po_id?: string;
  po_number?: string;
  supplier_id?: string;
  supplier_name?: string;
  created_at: string;
  updated_at?: string;
}

export type ReceivingSortField =
  | 'created_at'
  | 'vin'
  | 'model_name'
  | 'supplier_name'
  | 'po_number'
  | 'status';

export interface ReceivingListResultDTO {
  items: ReceivingBikeDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface PurchasingLookupsDTO {
  suppliers: { id: string; name: string }[];
  models: {
    id: string;
    brand: string;
    name: string;
    engine_cc: number;
    default_price?: number;
  }[];
}

export interface ExpenseEnrichedDTO extends Expense {
  recorded_by_name: string;
  voided_by_name?: string;
}

export type ExpenseSortField =
  | 'expense_date'
  | 'category'
  | 'amount'
  | 'is_voided'
  | 'created_at';

export type ExpenseStatusFilter = 'all' | 'active' | 'voided';

export interface ExpenseListResultDTO {
  items: ExpenseEnrichedDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface ExpenseSummaryDTO {
  total: number;
  count: number;
  voided_count: number;
  by_category: { category: ExpenseCategory; total: number; count: number }[];
}

export type ReportKey =
  | 'sales'
  | 'cash'
  | 'receivables'
  | 'payables'
  | 'expenses'
  | 'profit'
  | 'stock';

export interface ReportsAccessDTO {
  role: UserRole;
  reports: ReportKey[];
  can_see_profit: boolean;
  can_see_inventory_value: boolean;
}

export interface SalesReportDTO {
  totals: {
    bikes_sold: number;
    revenue: number;
    discount_total: number;
    cost_total: number | null;
    gross_profit: number | null;
  };
  by_day: { date: string; bikes: number; revenue: number }[];
  by_model: {
    brand: string;
    model_name: string;
    units: number;
    revenue: number;
    gross_profit: number | null;
  }[];
  by_employee: {
    sold_by: string;
    sold_by_name: string;
    units: number;
    revenue: number;
    gross_profit: number | null;
  }[];
  rows: {
    sale_id: string;
    sale_no: string;
    sold_on: string;
    customer_name: string;
    brand: string;
    model_name: string;
    vin: string;
    sold_by_name: string;
    list_price: number;
    discount: number;
    final_price: number;
    bike_cost: number | null;
    gross_profit: number | null;
  }[];
  rows_truncated: boolean;
}

export interface CashReportDTO {
  totals: {
    received: number;
    refunds: number;
    cash_collected: number;
    payments_count: number;
  };
  by_method: { method: PaymentMethod; received: number; refunds: number; net: number }[];
  by_day: { date: string; received: number; refunds: number; net: number }[];
  rows: {
    receipt_no: string;
    paid_on: string;
    sale_no: string;
    customer_name: string;
    method: PaymentMethod;
    reference_no: string | null;
    amount: number;
    is_refund: boolean;
    received_by_name: string;
  }[];
  rows_truncated: boolean;
}

export interface ReceivablesReportDTO {
  totals: {
    total_outstanding: number;
    open_sales: number;
    overdue_sales: number;
    overdue_installments: number;
  };
  rows: {
    sale_id: string;
    sale_no: string;
    customer_name: string;
    customer_phone: string | null;
    brand: string;
    model_name: string;
    vin: string;
    final_price: number;
    paid: number;
    balance: number;
    status: string;
    payment_plan: string | null;
    discount_approval: string;
    overdue_installments: number;
    next_due_date: string | null;
    created_on: string;
  }[];
  rows_truncated: boolean;
}

export interface PayablesReportDTO {
  totals: {
    total_payable: number;
    open_orders: number;
    suppliers: number;
  };
  by_supplier: { supplier_id: string; supplier_name: string; balance: number }[];
  rows: {
    po_id: string;
    po_number: string;
    supplier_name: string;
    order_date: string;
    status: string;
    total: number;
    paid: number;
    balance: number;
  }[];
  rows_truncated: boolean;
}

export interface ExpensesReportDTO {
  totals: {
    total: number;
    count: number;
    voided_count: number;
  };
  by_category: { category: ExpenseCategory; total: number; count: number }[];
  by_day: { date: string; total: number }[];
  rows: {
    id: string;
    expense_date: string;
    category: ExpenseCategory;
    amount: number;
    note: string;
    recorded_by_name: string;
  }[];
  rows_truncated: boolean;
}

export interface ProfitReportDTO {
  totals: {
    revenue: number;
    cost_of_bikes: number;
    gross_profit: number;
    expenses: number;
    net_profit: number;
  };
  by_day: {
    date: string;
    revenue: number;
    gross_profit: number;
    expenses: number;
    net_profit: number;
  }[];
}

export interface StockReportDTO {
  totals: {
    bikes: number;
    in_stock: number;
    reserved: number;
    in_transit: number;
    ordered: number;
    workshop: number;
    returned: number;
    inventory_value: number | null;
  };
  by_status: { status: string; count: number; value: number | null }[];
  by_location: { location: string; count: number }[];
  aging: { bucket: string; count: number; value: number | null }[];
  rows: {
    vin: string;
    brand: string;
    model_name: string;
    color: string;
    year: number;
    status: string;
    location: string;
    arrived_on: string | null;
    days_in_stock: number | null;
    list_price: number | null;
    cost: number | null;
  }[];
  rows_truncated: boolean;
}

export interface AdminUserListResultDTO {
  items: SafeUser[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface AuditLogListResultDTO {
  items: AuditLog[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface AuditLogFiltersDTO {
  actions: string[];
  tables: string[];
  users: { id: string; name: string }[];
}

export interface LeadFollowUpDTO {
  id: string;
  lead_id: string;
  note: string;
  due_date: string;
  done_at?: string;
  done_by_name?: string;
  created_at: string;
}

export type LeadSortField =
  | 'created_at'
  | 'name'
  | 'source'
  | 'status'
  | 'follow_up_date';

export interface LeadEnrichedDTO extends Lead {
  bike_label?: string;
  bike_status?: MotorcycleStatus;
  bike_vin?: string;
  notes_text?: string;
  next_follow_up_note?: string;
  updated_at?: string;
}

export interface LeadDetailDTO extends LeadEnrichedDTO {
  follow_ups: LeadFollowUpDTO[];
}

export interface LeadListResultDTO {
  items: LeadEnrichedDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export type LeadStatusCountsDTO = Record<'all' | LeadStatus, number>;

export interface DashboardSummaryDTO {
  range?: { from: string; to: string };
  can_see_profit?: boolean;
  bikes_sold: number;
  revenue: number;
  cash_collected: number;
  gross_profit?: number; // masked if !canViewProfit (null from DB never turned into 0)
  net_profit?: number; // masked if !canViewProfit (null from DB never turned into 0)
  expenses: number;
  outstanding_customer_balances: number;
  open_sales_count?: number;
  overdue_sales_count?: number;
  overdue_installments_count: number;
  supplier_balances_owed: number;
  inventory_value_at_cost?: number; // masked if !canViewCost
  pending_discount_approvals: number;
  pending_return_approvals: number;
  followups_due_count: number;
  revenue_vs_cash_series: { date?: string; period: string; revenue: number; cash: number }[];
  best_selling_models: { model: string; units: number; revenue: number }[];
  stock_by_status: { status: string; count: number; value?: number }[];
}

export interface ReportDataDTO {
  role: UserRole;
  sales_rows?: SaleDTO[];
  payments_rows?: PaymentEnrichedDTO[];
  expenses_rows?: ExpenseEnrichedDTO[];
  supplier_balances?: SupplierListDTO[];
  stock_rows?: (MotorcycleDTO & { age_days: number })[];
  best_sellers?: { model_id: string; model_name: string; units: number; revenue?: number; gross_profit?: number }[];
  sales_by_employee?: { user_id: string; user_name: string; units: number; revenue: number; collected: number; gross_profit?: number }[];
  summary: {
    bikes_sold?: number;
    revenue?: number;
    cash_collected?: number;
    gross_profit?: number;
    net_profit?: number;
    expenses_total?: number;
    receivables_total?: number;
    payables_total?: number;
    inventory_value?: number;
    stock_count?: number;
  };
}

export interface ReturnApprovalEffects {
  return_record: ReturnFullDTO;
  bike_new_status: MotorcycleStatus;
  refund_payment?: PaymentEnrichedDTO;
  voided_warranty?: WarrantyEnrichedDTO;
  awaiting_inspection?: boolean;
  refund_receipt_no?: string;
  warranty_voided?: boolean;
}

export type {
  Attachment,
  Customer,
  Expense,
  Lead,
  Model,
  Motorcycle,
  MotorcycleEvent,
  Payment,
  PurchaseOrder,
  ReturnRecord,
  Sale,
  Supplier,
  SupplierPayment,
  Warranty,
  WarrantyClaim,
};

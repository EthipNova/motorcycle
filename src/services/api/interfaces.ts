import type { DatePeriodFilter } from '@/lib/finance';
import type {
  AdminUserListResultDTO,
  Attachment,
  AuditLog,
  AuditLogFiltersDTO,
  AuditLogListResultDTO,
  BikeBodyType,
  CashReportDTO,
  Customer,
  CustomerDetailDTO,
  CustomerListDTO,
  CustomerListResultDTO,
  CustomerSortField,
  DashboardSummaryDTO,
  DiscountApprovalStatus,
  ExpenseCategory,
  ExpenseEnrichedDTO,
  ExpenseListResultDTO,
  ExpenseSortField,
  ExpenseStatusFilter,
  ExpensesReportDTO,
  ExpenseSummaryDTO,
  InstallmentInterval,
  InventoryFilterOptionsDTO,
  InventoryFormLookupsDTO,
  InventoryListResultDTO,
  InventorySortField,
  LeadDetailDTO,
  LeadEnrichedDTO,
  LeadFollowUpDTO,
  LeadListResultDTO,
  LeadSortField,
  LeadSource,
  LeadStatus,
  LeadStatusCountsDTO,
  Model,
  ModelStorekeeperDTO,
  MotorcycleDetailDTO,
  MotorcycleDTO,
  MotorcycleStatus,
  PayablesReportDTO,
  PaymentEnrichedDTO,
  PaymentListResultDTO,
  PaymentMethod,
  PaymentSortField,
  PaymentSummaryDTO,
  POStatus,
  ProfitReportDTO,
  PublicMotorcycleDTO,
  PublicWarrantyCheckDTO,
  PurchaseOrderEnrichedDTO,
  PurchaseOrderListResultDTO,
  PurchaseOrderSortField,
  PurchasingLookupsDTO,
  ReceivablesReportDTO,
  ReceivingBikeDTO,
  ReceivingListResultDTO,
  ReceivingSortField,
  ReportDataDTO,
  ReportsAccessDTO,
  ReturnApprovalEffects,
  ReturnDTO,
  ReturnFullDTO,
  ReturnListResultDTO,
  ReturnSortField,
  ReturnStatus,
  SafeUser,
  SaleDTO,
  SaleEligibleBikeDTO,
  SaleListResultDTO,
  SalePlanType,
  SaleRepOptionDTO,
  SaleSortField,
  SalesReportDTO,
  SaleStatus,
  StockReportDTO,
  Supplier,
  SupplierListDTO,
  SupplierListResultDTO,
  SupplierPaymentEnrichedDTO,
  SupplierSortField,
  UserRole,
  WarrantyClaimStatus,
  WarrantyEnrichedDTO,
  WarrantyListResultDTO,
  WarrantySortField,
  WarrantyStatus,
} from '@/types';

export interface AuthSessionRestoreResult {
  user: SafeUser | null;
  sessionExpired?: boolean;
  errorMessage?: string;
}

export type AuthSessionChangeReason =
  | 'SIGNED_IN'
  | 'SIGNED_OUT'
  | 'TOKEN_REFRESHED'
  | 'SESSION_EXPIRED'
  | 'PROFILE_INVALID';

export interface AuthSessionChangePayload {
  reason: AuthSessionChangeReason;
  user: SafeUser | null;
  errorMessage?: string;
}

export interface AuthService {
  login(identifier: string, password: string): Promise<{ user: SafeUser; requiresOtp: boolean }>;
  verifyOtp(userId: string, otpCode: string): Promise<SafeUser>;
  logout(): Promise<void>;
  getCurrentUser(): Promise<SafeUser | null>;
  restoreSession(): Promise<AuthSessionRestoreResult>;
  onAuthStateChange(callback: (payload: AuthSessionChangePayload) => void): () => void;
  resetDemoData(): Promise<void>;
}

export interface PublicService {
  getAvailableMotorcycles(filters?: {
    brand?: string;
    year?: number;
    minPrice?: number;
    maxPrice?: number;
    status?: 'In Stock' | 'Reserved';
    sort?: 'newest' | 'price_asc' | 'price_desc';
  }): Promise<PublicMotorcycleDTO[]>;
  getFeaturedMotorcycles(limit?: number): Promise<PublicMotorcycleDTO[]>;
  getMotorcycleById(id: string): Promise<PublicMotorcycleDTO | null>;
  checkWarranty(vin: string, phone: string): Promise<PublicWarrantyCheckDTO>;
  submitLead(input: {
    name: string;
    phone: string;
    email?: string;
    source: LeadSource;
    motorcycle_id?: string;
    preferred_date?: string;
    message: string;
  }): Promise<{ id: string }>;
}

export interface ModelService {
  list(actor: SafeUser): Promise<(Model | ModelStorekeeperDTO)[]>;
  create(
    actor: SafeUser,
    input: {
      brand: string;
      name: string;
      engine_cc: number;
      default_price: number;
      warranty_months: number;
      body_type?: BikeBodyType;
      photo?: string;
    },
  ): Promise<Model>;
  update(
    actor: SafeUser,
    id: string,
    patch: Partial<Omit<Model, 'id' | 'created_at'>>,
  ): Promise<Model>;
  deactivate(actor: SafeUser, id: string, reason: string): Promise<Model>;
  reactivate(actor: SafeUser, id: string, reason?: string): Promise<Model>;
}

export interface MotorcycleService {
  list(
    actor: SafeUser,
    filters?: {
      status?: MotorcycleStatus;
      brand?: string;
      modelId?: string;
      location?: string;
      year?: number;
      search?: string;
    },
  ): Promise<MotorcycleDTO[]>;
  listPaged(
    actor: SafeUser,
    params?: {
      status?: MotorcycleStatus;
      brand?: string;
      modelId?: string;
      location?: string;
      year?: number;
      search?: string;
      sortBy?: InventorySortField;
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    },
  ): Promise<InventoryListResultDTO>;
  getFilterOptions(actor: SafeUser): Promise<InventoryFilterOptionsDTO>;
  getFormLookups(actor: SafeUser): Promise<InventoryFormLookupsDTO>;
  getById(actor: SafeUser, id: string): Promise<MotorcycleDetailDTO | null>;
  create(
    actor: SafeUser,
    input: {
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
      photos?: string[];
    },
  ): Promise<MotorcycleDTO>;
  update(
    actor: SafeUser,
    id: string,
    patch: {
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
      photos?: string[];
    },
  ): Promise<MotorcycleDTO>;
  changeStatus(
    actor: SafeUser,
    id: string,
    toStatus: MotorcycleStatus,
    note?: string,
  ): Promise<MotorcycleDetailDTO>;
  addAttachment(
    actor: SafeUser,
    id: string,
    attachment: Omit<Attachment, 'id' | 'uploaded_by' | 'uploaded_at'>,
  ): Promise<MotorcycleDTO>;
}

export interface LeadService {
  list(actor: SafeUser): Promise<LeadEnrichedDTO[]>;
  listPaged(
    actor: SafeUser,
    params?: {
      status?: LeadStatus;
      search?: string;
      sortBy?: LeadSortField;
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    },
  ): Promise<LeadListResultDTO>;
  getStatusCounts(actor: SafeUser): Promise<LeadStatusCountsDTO>;
  getFollowUpsDue(actor: SafeUser, localToday: string): Promise<LeadEnrichedDTO[]>;
  getById(actor: SafeUser, id: string): Promise<LeadDetailDTO | null>;
  update(
    actor: SafeUser,
    id: string,
    patch: { status?: 'New' | 'Contacted'; notes?: string },
  ): Promise<LeadEnrichedDTO>;
  updateStatus(
    actor: SafeUser,
    id: string,
    status: LeadStatus,
    followUpDate?: string,
  ): Promise<LeadEnrichedDTO>;
  addNote(actor: SafeUser, id: string, text: string): Promise<LeadEnrichedDTO>;
  addFollowUp(
    actor: SafeUser,
    leadId: string,
    input: { note: string; due_date: string },
  ): Promise<LeadFollowUpDTO>;
  completeFollowUp(actor: SafeUser, followUpId: string): Promise<LeadFollowUpDTO>;
  close(actor: SafeUser, id: string, reason: string): Promise<LeadEnrichedDTO>;
  convertToCustomer(
    actor: SafeUser,
    leadId: string,
    customerInput: Omit<Customer, 'id' | 'created_at' | 'follow_up_history'>,
  ): Promise<{ lead: LeadEnrichedDTO; customer: CustomerListDTO }>;
}

export interface CustomerService {
  list(actor: SafeUser, search?: string): Promise<CustomerListDTO[]>;
  listPaged(
    actor: SafeUser,
    params?: {
      search?: string;
      sortBy?: CustomerSortField;
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    },
  ): Promise<CustomerListResultDTO>;
  getById(actor: SafeUser, id: string): Promise<CustomerDetailDTO | null>;
  create(
    actor: SafeUser,
    input: Omit<Customer, 'id' | 'created_at' | 'follow_up_history'>,
  ): Promise<CustomerListDTO>;
  update(
    actor: SafeUser,
    id: string,
    patch: Partial<Omit<Customer, 'id' | 'created_at' | 'follow_up_history'>>,
  ): Promise<CustomerListDTO>;
  addFollowUp(
    actor: SafeUser,
    customerId: string,
    input: { note: string; due_date?: string },
  ): Promise<CustomerDetailDTO>;
  toggleFollowUpDone(
    actor: SafeUser,
    customerId: string,
    entryId: string,
  ): Promise<CustomerDetailDTO>;
  completeFollowUp(
    actor: SafeUser,
    customerId: string,
    entryId: string,
  ): Promise<CustomerDetailDTO>;
}

export interface SalesService {
  list(
    actor: SafeUser,
    filters?: {
      status?: SaleStatus;
      soldBy?: string;
      startDate?: string;
      endDate?: string;
      search?: string;
      onlyMine?: boolean;
      discountApproval?: DiscountApprovalStatus;
    },
  ): Promise<SaleDTO[]>;
  listPaged(
    actor: SafeUser,
    params?: {
      status?: SaleStatus;
      soldBy?: string;
      startDate?: string;
      endDate?: string;
      search?: string;
      onlyMine?: boolean;
      discountApproval?: DiscountApprovalStatus;
      sortBy?: SaleSortField;
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    },
  ): Promise<SaleListResultDTO>;
  listSalesReps(actor: SafeUser): Promise<SaleRepOptionDTO[]>;
  getEligibleBikes(actor: SafeUser): Promise<SaleEligibleBikeDTO[]>;
  getById(actor: SafeUser, id: string): Promise<SaleDTO | null>;
  create(
    actor: SafeUser,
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
      exchange_return_id?: string;
    },
  ): Promise<{
    sale: SaleDTO;
    initial_receipt?: PaymentEnrichedDTO;
    warranty?: WarrantyEnrichedDTO;
  }>;
  approveDiscount(actor: SafeUser, saleId: string, note?: string): Promise<SaleDTO>;
  rejectDiscount(actor: SafeUser, saleId: string, reason: string): Promise<SaleDTO>;
  cancelSale(
    actor: SafeUser,
    saleId: string,
    reason: string,
    refundMethod?: PaymentMethod,
  ): Promise<SaleDTO>;
}

export interface PaymentService {
  list(
    actor: SafeUser,
    filters?: {
      method?: PaymentMethod;
      startDate?: string;
      endDate?: string;
      search?: string;
      saleId?: string;
    },
  ): Promise<PaymentEnrichedDTO[]>;
  listPaged(
    actor: SafeUser,
    params?: {
      method?: PaymentMethod;
      startDate?: string;
      endDate?: string;
      search?: string;
      saleId?: string;
      sortBy?: PaymentSortField;
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    },
  ): Promise<PaymentListResultDTO>;
  getSummary(
    actor: SafeUser,
    period?: { startDate?: string; endDate?: string },
  ): Promise<PaymentSummaryDTO>;
  recordPayment(
    actor: SafeUser,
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
  ): Promise<{
    payment: PaymentEnrichedDTO;
    sale: SaleDTO;
    warranty_created?: WarrantyEnrichedDTO;
  }>;
}

export interface ReturnService {
  list(actor: SafeUser): Promise<ReturnDTO[]>;
  listPaged(
    actor: SafeUser,
    params?: {
      status?: ReturnStatus;
      startDate?: string;
      endDate?: string;
      search?: string;
      saleId?: string;
      sortBy?: ReturnSortField;
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    },
  ): Promise<ReturnListResultDTO>;
  findEligibleSales(actor: SafeUser, search?: string): Promise<SaleDTO[]>;
  getById(actor: SafeUser, id: string): Promise<ReturnDTO | null>;
  getRefundPayment(actor: SafeUser, returnId: string): Promise<PaymentEnrichedDTO | null>;
  requestReturn(
    actor: SafeUser,
    input: {
      sale_id: string;
      reason: string;
      condition?: string;
      refund_amount: number;
      refund_method?: PaymentMethod;
      is_exchange: boolean;
    },
  ): Promise<ReturnFullDTO>;
  approveReturn(
    actor: SafeUser,
    returnId: string,
    options?: { note?: string; refund_reference_no?: string },
  ): Promise<ReturnApprovalEffects>;
  rejectReturn(actor: SafeUser, returnId: string, reason: string): Promise<ReturnFullDTO>;
  completeInspection(
    actor: SafeUser,
    returnId: string,
    outcome: 'In Stock' | 'Workshop',
    note?: string,
  ): Promise<ReturnDTO>;
  linkExchangeSale(actor: SafeUser, returnId: string, saleId: string): Promise<ReturnFullDTO>;
}

export interface WarrantyService {
  list(actor: SafeUser, search?: string): Promise<WarrantyEnrichedDTO[]>;
  listPaged(
    actor: SafeUser,
    params?: {
      status?: WarrantyStatus;
      search?: string;
      sortBy?: WarrantySortField;
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    },
  ): Promise<WarrantyListResultDTO>;
  getById(actor: SafeUser, id: string): Promise<WarrantyEnrichedDTO | null>;
  getBySaleId(actor: SafeUser, saleId: string): Promise<WarrantyEnrichedDTO | null>;
  addClaim(
    actor: SafeUser,
    warrantyId: string,
    input: {
      date?: string;
      issue: string;
      status?: WarrantyClaimStatus;
      resolution_note?: string;
    },
  ): Promise<WarrantyEnrichedDTO>;
  updateClaim(
    actor: SafeUser,
    warrantyId: string,
    claimId: string,
    patch: { status: WarrantyClaimStatus; resolution_note?: string },
  ): Promise<WarrantyEnrichedDTO>;
}

export interface PurchasingService {
  listSuppliers(actor: SafeUser): Promise<SupplierListDTO[]>;
  listSuppliersPaged(
    actor: SafeUser,
    params?: {
      search?: string;
      status?: 'all' | 'active' | 'deactivated';
      sortBy?: SupplierSortField;
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    },
  ): Promise<SupplierListResultDTO>;
  getSupplierById(
    actor: SafeUser,
    id: string,
  ): Promise<{
    supplier: SupplierListDTO;
    purchase_orders: PurchaseOrderEnrichedDTO[];
    payments: SupplierPaymentEnrichedDTO[];
  } | null>;
  createSupplier(
    actor: SafeUser,
    input: Omit<Supplier, 'id' | 'created_at' | 'is_active' | 'attachments'>,
  ): Promise<SupplierListDTO>;
  updateSupplier(
    actor: SafeUser,
    id: string,
    patch: Partial<Omit<Supplier, 'id' | 'created_at' | 'attachments'>>,
  ): Promise<SupplierListDTO>;
  deactivateSupplier(actor: SafeUser, id: string, reason: string): Promise<SupplierListDTO>;
  reactivateSupplier(actor: SafeUser, id: string, reason?: string): Promise<SupplierListDTO>;
  addSupplierAttachment(
    actor: SafeUser,
    id: string,
    attachment: Omit<Attachment, 'id' | 'uploaded_by' | 'uploaded_at'>,
  ): Promise<SupplierListDTO>;
  getPurchasingLookups(actor: SafeUser): Promise<PurchasingLookupsDTO>;
  listPOs(actor: SafeUser): Promise<PurchaseOrderEnrichedDTO[]>;
  listPOsPaged(
    actor: SafeUser,
    params?: {
      status?: POStatus;
      supplierId?: string;
      startDate?: string;
      endDate?: string;
      search?: string;
      sortBy?: PurchaseOrderSortField;
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    },
  ): Promise<PurchaseOrderListResultDTO>;
  getPOById(actor: SafeUser, id: string): Promise<PurchaseOrderEnrichedDTO | null>;
  createPO(
    actor: SafeUser,
    input: {
      supplier_id: string;
      order_date?: string;
      expected_at?: string;
      notes?: string;
      lines: {
        model_id: string;
        quantity: number;
        unit_cost: number;
        color?: string;
        year?: number;
        location?: string;
      }[];
    },
  ): Promise<PurchaseOrderEnrichedDTO>;
  updatePO(
    actor: SafeUser,
    id: string,
    patch: {
      supplier_id?: string;
      order_date?: string;
      notes?: string;
      lines?: {
        model_id: string;
        quantity: number;
        unit_cost: number;
      }[];
    },
  ): Promise<PurchaseOrderEnrichedDTO>;
  markPOInTransit(actor: SafeUser, id: string): Promise<PurchaseOrderEnrichedDTO>;
  cancelPO(actor: SafeUser, id: string, reason: string): Promise<PurchaseOrderEnrichedDTO>;
  addPOAttachment(
    actor: SafeUser,
    poId: string,
    attachment: Omit<Attachment, 'id' | 'uploaded_by' | 'uploaded_at'>,
  ): Promise<PurchaseOrderEnrichedDTO>;
  recordSupplierPayment(
    actor: SafeUser,
    input: {
      supplier_id: string;
      po_id: string;
      amount: number;
      method: PaymentMethod;
      reference_no?: string;
      paid_at?: string;
      note?: string;
    },
  ): Promise<SupplierPaymentEnrichedDTO>;
  listReceivingQueue(actor: SafeUser): Promise<ReceivingBikeDTO[]>;
  listReceivingQueuePaged(
    actor: SafeUser,
    params?: {
      status?: 'Ordered' | 'In Transit';
      supplierId?: string;
      search?: string;
      sortBy?: ReceivingSortField;
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    },
  ): Promise<ReceivingListResultDTO>;
  getReceivingFilterOptions(actor: SafeUser): Promise<{ suppliers: { id: string; name: string }[] }>;
  markBikeInTransit(actor: SafeUser, bikeId: string, note?: string): Promise<ReceivingBikeDTO>;
  receiveBike(
    actor: SafeUser,
    bikeId: string,
    input: {
      vin: string;
      engine_no: string;
      location: string;
      condition_note?: string;
      arrived_on?: string;
      show_on_website?: boolean;
      photos?: string[];
    },
  ): Promise<MotorcycleDTO>;
}

export interface ExpenseService {
  list(
    actor: SafeUser,
    filters?: {
      category?: ExpenseCategory;
      startDate?: string;
      endDate?: string;
      includeVoided?: boolean;
    },
  ): Promise<ExpenseEnrichedDTO[]>;
  listPaged(
    actor: SafeUser,
    params?: {
      category?: ExpenseCategory;
      startDate?: string;
      endDate?: string;
      status?: ExpenseStatusFilter;
      search?: string;
      sortBy?: ExpenseSortField;
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    },
  ): Promise<ExpenseListResultDTO>;
  getSummary(
    actor: SafeUser,
    params?: {
      startDate?: string;
      endDate?: string;
      category?: ExpenseCategory;
    },
  ): Promise<ExpenseSummaryDTO>;
  create(
    actor: SafeUser,
    input: { category: ExpenseCategory; amount: number; date: string; note?: string },
  ): Promise<ExpenseEnrichedDTO>;
  voidExpense(actor: SafeUser, id: string, reason: string): Promise<ExpenseEnrichedDTO>;
}

export interface DashboardAndReportService {
  getDashboardSummary(actor: SafeUser, period?: DatePeriodFilter): Promise<DashboardSummaryDTO>;
  getReports(
    actor: SafeUser,
    filters: {
      startDate?: string;
      endDate?: string;
      soldBy?: string;
      brand?: string;
      modelId?: string;
    },
  ): Promise<ReportDataDTO>;
  getReportsAccess(actor: SafeUser): Promise<ReportsAccessDTO>;
  getSalesReport(
    actor: SafeUser,
    params: {
      startDate?: string;
      endDate?: string;
      soldBy?: string;
      brand?: string;
      modelId?: string;
    },
  ): Promise<SalesReportDTO>;
  getCashReport(
    actor: SafeUser,
    params: { startDate?: string; endDate?: string },
  ): Promise<CashReportDTO>;
  getReceivablesReport(actor: SafeUser): Promise<ReceivablesReportDTO>;
  getPayablesReport(actor: SafeUser): Promise<PayablesReportDTO>;
  getExpensesReport(
    actor: SafeUser,
    params: { startDate?: string; endDate?: string; category?: ExpenseCategory },
  ): Promise<ExpensesReportDTO>;
  getProfitReport(
    actor: SafeUser,
    params: { startDate?: string; endDate?: string },
  ): Promise<ProfitReportDTO>;
  getStockReport(actor: SafeUser): Promise<StockReportDTO>;
  getReportModelOptions(actor: SafeUser): Promise<{ id: string; brand: string; name: string }[]>;
}

export interface UserService {
  list(actor: SafeUser): Promise<SafeUser[]>;
  listPaged(
    actor: SafeUser,
    params?: {
      search?: string;
      role?: UserRole;
      status?: 'all' | 'active' | 'deactivated';
      page?: number;
      pageSize?: number;
    },
  ): Promise<AdminUserListResultDTO>;
  create(
    actor: SafeUser,
    input: {
      name: string;
      email: string;
      username?: string;
      phone: string;
      role: UserRole;
      password: string;
    },
  ): Promise<SafeUser>;
  updateUser(
    actor: SafeUser,
    userId: string,
    patch: { name?: string; phone?: string; role?: UserRole },
  ): Promise<SafeUser>;
  updateRole(
    actor: SafeUser,
    userId: string,
    role: UserRole,
    reason?: string,
  ): Promise<SafeUser>;
  deactivate(actor: SafeUser, userId: string, reason: string): Promise<SafeUser>;
  reactivate(actor: SafeUser, userId: string, reason?: string): Promise<SafeUser>;
  resetPassword(
    actor: SafeUser,
    userId: string,
    newPassword: string,
  ): Promise<{ audit_logged?: boolean } | void>;
  listSalesReps(actor: SafeUser): Promise<{ id: string; name: string; role: UserRole }[]>;
}

export interface AuditService {
  list(
    actor: SafeUser,
    filters?: {
      userId?: string;
      action?: string;
      table?: string;
      startDate?: string;
      endDate?: string;
      search?: string;
    },
  ): Promise<AuditLog[]>;
  listPaged(
    actor: SafeUser,
    params?: {
      userId?: string;
      action?: string;
      table?: string;
      startDate?: string;
      endDate?: string;
      recordId?: string;
      page?: number;
      pageSize?: number;
    },
  ): Promise<AuditLogListResultDTO>;
  getFilters(actor: SafeUser): Promise<AuditLogFiltersDTO>;
}

export interface OrnixServices {
  auth: AuthService;
  public: PublicService;
  models: ModelService;
  motorcycles: MotorcycleService;
  leads: LeadService;
  customers: CustomerService;
  sales: SalesService;
  payments: PaymentService;
  returns: ReturnService;
  warranties: WarrantyService;
  purchasing: PurchasingService;
  expenses: ExpenseService;
  reports: DashboardAndReportService;
  users: UserService;
  audit: AuditService;
}

import {
  appConfig,
  isAuditSupabaseEnabled,
  isDashboardSupabaseEnabled,
  isExpensesSupabaseEnabled,
  isPurchasingSupabaseEnabled,
  isReportsSupabaseEnabled,
  isReturnsSupabaseEnabled,
  isUsersSupabaseEnabled,
} from '@/config/app';
import type { SafeUser } from '@/types';
import type { AuthService, OrnixServices } from './api';

const useMock = import.meta.env.VITE_USE_MOCK !== 'false';

// Authentication uses real Supabase Auth; Inventory, Models, Leads, Customers, and Sales/Payments/Discount Approvals switch per appConfig.dataSources;
// remaining business modules stay on mock services until migrated.
let authPromise: Promise<AuthService> | null = null;
const loadAuth = () => {
  if (!authPromise) {
    authPromise = import('./supabase/authService').then((m) => m.supabaseAuthService);
  }
  return authPromise;
};

const loadSupabaseInv = () =>
  import('./supabase/inventoryService').then((m) => m.supabaseMotorcycleService);
const loadSupabaseModels = () =>
  import('./supabase/modelsService').then((m) => m.supabaseModelsService);
const loadSupabaseLeads = () =>
  import('./supabase/leadsService').then((m) => m.supabaseLeadsService);
const loadSupabaseCustomers = () =>
  import('./supabase/customersService').then((m) => m.supabaseCustomersService);
const loadSupabaseSales = () =>
  import('./supabase/salesService').then((m) => m.supabaseSalesService);
const loadSupabasePayments = () =>
  import('./supabase/salesService').then((m) => m.supabasePaymentService);
const loadSupabaseReturns = () =>
  import('./supabase/returnsAndWarrantyService').then((m) => m.supabaseReturnService);
const loadSupabaseWarranties = () =>
  import('./supabase/returnsAndWarrantyService').then((m) => m.supabaseWarrantyService);
const loadSupabasePurchasing = () =>
  import('./supabase/purchasingService').then((m) => m.supabasePurchasingService);
const loadSupabaseExpenses = () =>
  import('./supabase/adminModulesService').then((m) => m.supabaseExpenseService);
const loadSupabaseReports = () =>
  import('./supabase/adminModulesService').then((m) => m.supabaseReportService);
const loadSupabaseUsers = () =>
  import('./supabase/adminModulesService').then((m) => m.supabaseUserService);
const loadSupabaseDashboard = () =>
  import('./supabase/dashboardService').then((m) => m.supabaseDashboardService);
const loadSupabaseAudit = () =>
  import('./supabase/adminModulesService').then((m) => m.supabaseAuditService);
const loadActorBridge = () =>
  import('./mock/actorBridge').then((m) => m.bridgeActorForMock);
const loadPublic = () => import('./mock/impl/publicService').then((m) => m.mockPublicService);
const loadInv = () => import('./mock/impl/inventoryService');
const loadCrm = () => import('./mock/impl/crmService');
const loadSales = () => import('./mock/impl/salesAndPaymentService');
const loadRet = () => import('./mock/impl/returnAndWarrantyService');
const loadPur = () => import('./mock/impl/purchasingAndExpenseService');
const loadAdm = () => import('./mock/impl/adminAndReportService');

const isSupabaseInventory = () => appConfig.dataSources.inventory === 'supabase';
const isSupabaseModels = () => appConfig.dataSources.models === 'supabase';
const isSupabaseLeads = () => appConfig.dataSources.leads === 'supabase';
const isSupabaseCustomers = () => appConfig.dataSources.customers === 'supabase';
const isSupabaseSales = () => appConfig.dataSources.sales === 'supabase';

async function withBridgedActor<TMod, TResult>(
  actor: SafeUser,
  loadMod: () => Promise<TMod>,
  invoke: (bridgedActor: SafeUser, mod: TMod) => Promise<TResult>,
): Promise<TResult> {
  const [bridge, mod] = await Promise.all([loadActorBridge(), loadMod()]);
  return invoke(bridge(actor), mod);
}

/**
 * Service registry combining real Supabase Auth with lazy-loaded mock business services.
 * Portal module calls pass `actor` through `bridgeActorForMock` (temporary bridge) so
 * Supabase-authenticated users attribute records to mock role seed accounts while keeping
 * their live `role` and `name`.
 */
const hybridServices: OrnixServices = {
  auth: {
    login: async (...args) => (await loadAuth()).login(...args),
    verifyOtp: async (...args) => (await loadAuth()).verifyOtp(...args),
    logout: async () => (await loadAuth()).logout(),
    getCurrentUser: async () => (await loadAuth()).getCurrentUser(),
    restoreSession: async () => (await loadAuth()).restoreSession(),
    onAuthStateChange: (callback) => {
      let active = true;
      let unsubscribe: (() => void) | undefined;
      void loadAuth().then((auth) => {
        if (!active) return;
        unsubscribe = auth.onAuthStateChange(callback);
      });
      return () => {
        active = false;
        unsubscribe?.();
      };
    },
    resetDemoData: async () => (await loadAuth()).resetDemoData(),
  },
  public: {
    getAvailableMotorcycles: async (...args) => (await loadPublic()).getAvailableMotorcycles(...args),
    getFeaturedMotorcycles: async (...args) => (await loadPublic()).getFeaturedMotorcycles(...args),
    getMotorcycleById: async (...args) => (await loadPublic()).getMotorcycleById(...args),
    checkWarranty: async (...args) => (await loadPublic()).checkWarranty(...args),
    submitLead: async (...args) => (await loadPublic()).submitLead(...args),
  },
  models: {
    list: (actor) =>
      isSupabaseModels()
        ? loadSupabaseModels().then((s) => s.list(actor))
        : withBridgedActor(actor, loadInv, (a, m) => m.mockModelService.list(a)),
    create: (actor, input) =>
      isSupabaseModels()
        ? loadSupabaseModels().then((s) => s.create(actor, input))
        : withBridgedActor(actor, loadInv, (a, m) => m.mockModelService.create(a, input)),
    update: (actor, id, patch) =>
      isSupabaseModels()
        ? loadSupabaseModels().then((s) => s.update(actor, id, patch))
        : withBridgedActor(actor, loadInv, (a, m) => m.mockModelService.update(a, id, patch)),
    deactivate: (actor, id, reason) =>
      isSupabaseModels()
        ? loadSupabaseModels().then((s) => s.deactivate(actor, id, reason))
        : withBridgedActor(actor, loadInv, (a, m) => m.mockModelService.deactivate(a, id, reason)),
    reactivate: (actor, id, reason) =>
      isSupabaseModels()
        ? loadSupabaseModels().then((s) => s.reactivate(actor, id, reason))
        : withBridgedActor(actor, loadInv, (a, m) => m.mockModelService.reactivate(a, id, reason)),
  },
  motorcycles: {
    list: (actor, filters) =>
      isSupabaseInventory()
        ? loadSupabaseInv().then((s) => s.list(actor, filters))
        : withBridgedActor(actor, loadInv, (a, m) => m.mockMotorcycleService.list(a, filters)),
    listPaged: (actor, params) =>
      isSupabaseInventory()
        ? loadSupabaseInv().then((s) => s.listPaged(actor, params))
        : withBridgedActor(actor, loadInv, (a, m) => m.mockMotorcycleService.listPaged(a, params)),
    getFilterOptions: (actor) =>
      isSupabaseInventory()
        ? loadSupabaseInv().then((s) => s.getFilterOptions(actor))
        : withBridgedActor(actor, loadInv, (a, m) => m.mockMotorcycleService.getFilterOptions(a)),
    getFormLookups: (actor) =>
      isSupabaseInventory()
        ? loadSupabaseInv().then((s) => s.getFormLookups(actor))
        : withBridgedActor(actor, loadInv, (a, m) => m.mockMotorcycleService.getFormLookups(a)),
    getById: (actor, id) =>
      isSupabaseInventory()
        ? loadSupabaseInv().then((s) => s.getById(actor, id))
        : withBridgedActor(actor, loadInv, (a, m) => m.mockMotorcycleService.getById(a, id)),
    create: (actor, input) =>
      isSupabaseInventory()
        ? loadSupabaseInv().then((s) => s.create(actor, input))
        : withBridgedActor(actor, loadInv, (a, m) => m.mockMotorcycleService.create(a, input)),
    update: (actor, id, patch) =>
      isSupabaseInventory()
        ? loadSupabaseInv().then((s) => s.update(actor, id, patch))
        : withBridgedActor(actor, loadInv, (a, m) => m.mockMotorcycleService.update(a, id, patch)),
    changeStatus: (actor, id, toStatus, note) =>
      isSupabaseInventory()
        ? loadSupabaseInv().then((s) => s.changeStatus(actor, id, toStatus, note))
        : withBridgedActor(actor, loadInv, (a, m) =>
            m.mockMotorcycleService.changeStatus(a, id, toStatus, note),
          ),
    addAttachment: (actor, id, attachment) =>
      isSupabaseInventory()
        ? loadSupabaseInv().then((s) => s.addAttachment(actor, id, attachment))
        : withBridgedActor(actor, loadInv, (a, m) =>
            m.mockMotorcycleService.addAttachment(a, id, attachment),
          ),
  },
  leads: {
    list: (actor) =>
      isSupabaseLeads()
        ? loadSupabaseLeads().then((s) => s.list(actor))
        : withBridgedActor(actor, loadCrm, (a, m) => m.mockLeadService.list(a)),
    listPaged: (actor, params) =>
      isSupabaseLeads()
        ? loadSupabaseLeads().then((s) => s.listPaged(actor, params))
        : withBridgedActor(actor, loadCrm, (a, m) => m.mockLeadService.listPaged(a, params)),
    getStatusCounts: (actor) =>
      isSupabaseLeads()
        ? loadSupabaseLeads().then((s) => s.getStatusCounts(actor))
        : withBridgedActor(actor, loadCrm, (a, m) => m.mockLeadService.getStatusCounts(a)),
    getFollowUpsDue: (actor, localToday) =>
      isSupabaseLeads()
        ? loadSupabaseLeads().then((s) => s.getFollowUpsDue(actor, localToday))
        : withBridgedActor(actor, loadCrm, (a, m) =>
            m.mockLeadService.getFollowUpsDue(a, localToday),
          ),
    getById: (actor, id) =>
      isSupabaseLeads()
        ? loadSupabaseLeads().then((s) => s.getById(actor, id))
        : withBridgedActor(actor, loadCrm, (a, m) => m.mockLeadService.getById(a, id)),
    update: (actor, id, patch) =>
      isSupabaseLeads()
        ? loadSupabaseLeads().then((s) => s.update(actor, id, patch))
        : withBridgedActor(actor, loadCrm, (a, m) => m.mockLeadService.update(a, id, patch)),
    updateStatus: (actor, id, status, followUpDate) =>
      isSupabaseLeads()
        ? loadSupabaseLeads().then((s) => s.updateStatus(actor, id, status, followUpDate))
        : withBridgedActor(actor, loadCrm, (a, m) =>
            m.mockLeadService.updateStatus(a, id, status, followUpDate),
          ),
    addNote: (actor, id, text) =>
      isSupabaseLeads()
        ? loadSupabaseLeads().then((s) => s.addNote(actor, id, text))
        : withBridgedActor(actor, loadCrm, (a, m) => m.mockLeadService.addNote(a, id, text)),
    addFollowUp: (actor, leadId, input) =>
      isSupabaseLeads()
        ? loadSupabaseLeads().then((s) => s.addFollowUp(actor, leadId, input))
        : withBridgedActor(actor, loadCrm, (a, m) => m.mockLeadService.addFollowUp(a, leadId, input)),
    completeFollowUp: (actor, followUpId) =>
      isSupabaseLeads()
        ? loadSupabaseLeads().then((s) => s.completeFollowUp(actor, followUpId))
        : withBridgedActor(actor, loadCrm, (a, m) =>
            m.mockLeadService.completeFollowUp(a, followUpId),
          ),
    close: (actor, id, reason) =>
      isSupabaseLeads()
        ? loadSupabaseLeads().then((s) => s.close(actor, id, reason))
        : withBridgedActor(actor, loadCrm, (a, m) => m.mockLeadService.close(a, id, reason)),
    convertToCustomer: (actor, leadId, customerInput) =>
      isSupabaseLeads()
        ? loadSupabaseLeads().then((s) => s.convertToCustomer(actor, leadId, customerInput))
        : withBridgedActor(actor, loadCrm, (a, m) =>
            m.mockLeadService.convertToCustomer(a, leadId, customerInput),
          ),
  },
  customers: {
    list: (actor, search) =>
      isSupabaseCustomers()
        ? loadSupabaseCustomers().then((s) => s.list(actor, search))
        : withBridgedActor(actor, loadCrm, (a, m) => m.mockCustomerService.list(a, search)),
    listPaged: (actor, params) =>
      isSupabaseCustomers()
        ? loadSupabaseCustomers().then((s) => s.listPaged(actor, params))
        : withBridgedActor(actor, loadCrm, (a, m) => m.mockCustomerService.listPaged(a, params)),
    getById: (actor, id) =>
      isSupabaseCustomers()
        ? loadSupabaseCustomers().then((s) => s.getById(actor, id))
        : withBridgedActor(actor, loadCrm, (a, m) => m.mockCustomerService.getById(a, id)),
    create: (actor, input) =>
      isSupabaseCustomers()
        ? loadSupabaseCustomers().then((s) => s.create(actor, input))
        : withBridgedActor(actor, loadCrm, (a, m) => m.mockCustomerService.create(a, input)),
    update: (actor, id, patch) =>
      isSupabaseCustomers()
        ? loadSupabaseCustomers().then((s) => s.update(actor, id, patch))
        : withBridgedActor(actor, loadCrm, (a, m) => m.mockCustomerService.update(a, id, patch)),
    addFollowUp: (actor, customerId, input) =>
      isSupabaseCustomers()
        ? loadSupabaseCustomers().then((s) => s.addFollowUp(actor, customerId, input))
        : withBridgedActor(actor, loadCrm, (a, m) =>
            m.mockCustomerService.addFollowUp(a, customerId, input),
          ),
    toggleFollowUpDone: (actor, customerId, entryId) =>
      isSupabaseCustomers()
        ? loadSupabaseCustomers().then((s) => s.toggleFollowUpDone(actor, customerId, entryId))
        : withBridgedActor(actor, loadCrm, (a, m) =>
            m.mockCustomerService.toggleFollowUpDone(a, customerId, entryId),
          ),
    completeFollowUp: (actor, customerId, entryId) =>
      isSupabaseCustomers()
        ? loadSupabaseCustomers().then((s) => s.completeFollowUp(actor, customerId, entryId))
        : withBridgedActor(actor, loadCrm, (a, m) =>
            m.mockCustomerService.completeFollowUp(a, customerId, entryId),
          ),
  },
  sales: {
    list: (actor, filters) =>
      isSupabaseSales()
        ? loadSupabaseSales().then((s) => s.list(actor, filters))
        : withBridgedActor(actor, loadSales, (a, m) => m.mockSalesService.list(a, filters)),
    listPaged: (actor, params) =>
      isSupabaseSales()
        ? loadSupabaseSales().then((s) => s.listPaged(actor, params))
        : withBridgedActor(actor, loadSales, (a, m) => m.mockSalesService.listPaged(a, params)),
    listSalesReps: (actor) =>
      isSupabaseSales()
        ? loadSupabaseSales().then((s) => s.listSalesReps(actor))
        : withBridgedActor(actor, loadSales, (a, m) => m.mockSalesService.listSalesReps(a)),
    getEligibleBikes: (actor) =>
      isSupabaseSales()
        ? loadSupabaseSales().then((s) => s.getEligibleBikes(actor))
        : withBridgedActor(actor, loadSales, (a, m) => m.mockSalesService.getEligibleBikes(a)),
    getById: (actor, id) =>
      isSupabaseSales()
        ? loadSupabaseSales().then((s) => s.getById(actor, id))
        : withBridgedActor(actor, loadSales, (a, m) => m.mockSalesService.getById(a, id)),
    create: (actor, input) =>
      isSupabaseSales()
        ? loadSupabaseSales().then((s) => s.create(actor, input))
        : withBridgedActor(actor, loadSales, (a, m) => m.mockSalesService.create(a, input)),
    approveDiscount: (actor, saleId, note) =>
      isSupabaseSales()
        ? loadSupabaseSales().then((s) => s.approveDiscount(actor, saleId, note))
        : withBridgedActor(actor, loadSales, (a, m) =>
            m.mockSalesService.approveDiscount(a, saleId, note),
          ),
    rejectDiscount: (actor, saleId, reason) =>
      isSupabaseSales()
        ? loadSupabaseSales().then((s) => s.rejectDiscount(actor, saleId, reason))
        : withBridgedActor(actor, loadSales, (a, m) =>
            m.mockSalesService.rejectDiscount(a, saleId, reason),
          ),
    cancelSale: (actor, saleId, reason, refundMethod) =>
      isSupabaseSales()
        ? loadSupabaseSales().then((s) => s.cancelSale(actor, saleId, reason, refundMethod))
        : withBridgedActor(actor, loadSales, (a, m) =>
            m.mockSalesService.cancelSale(a, saleId, reason, refundMethod),
          ),
  },
  payments: {
    list: (actor, filters) =>
      isSupabaseSales()
        ? loadSupabasePayments().then((s) => s.list(actor, filters))
        : withBridgedActor(actor, loadSales, (a, m) => m.mockPaymentService.list(a, filters)),
    listPaged: (actor, params) =>
      isSupabaseSales()
        ? loadSupabasePayments().then((s) => s.listPaged(actor, params))
        : withBridgedActor(actor, loadSales, (a, m) =>
            m.mockPaymentService.listPaged(a, params),
          ),
    getSummary: (actor, period) =>
      isSupabaseSales()
        ? loadSupabasePayments().then((s) => s.getSummary(actor, period))
        : withBridgedActor(actor, loadSales, (a, m) =>
            m.mockPaymentService.getSummary(a, period),
          ),
    recordPayment: (actor, input) =>
      isSupabaseSales()
        ? loadSupabasePayments().then((s) => s.recordPayment(actor, input))
        : withBridgedActor(actor, loadSales, (a, m) =>
            m.mockPaymentService.recordPayment(a, input),
          ),
  },
  returns: {
    list: (actor) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseReturns().then((s) => s.list(actor))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockReturnService.list(a)),
    listPaged: (actor, params) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseReturns().then((s) => s.listPaged(actor, params))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockReturnService.listPaged(a, params)),
    findEligibleSales: (actor, search) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseReturns().then((s) => s.findEligibleSales(actor, search))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockReturnService.findEligibleSales(a, search)),
    getById: (actor, id) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseReturns().then((s) => s.getById(actor, id))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockReturnService.getById(a, id)),
    getRefundPayment: (actor, returnId) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseReturns().then((s) => s.getRefundPayment(actor, returnId))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockReturnService.getRefundPayment(a, returnId)),
    requestReturn: (actor, input) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseReturns().then((s) => s.requestReturn(actor, input))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockReturnService.requestReturn(a, input)),
    approveReturn: (actor, returnId, options) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseReturns().then((s) => s.approveReturn(actor, returnId, options))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockReturnService.approveReturn(a, returnId, options)),
    rejectReturn: (actor, returnId, reason) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseReturns().then((s) => s.rejectReturn(actor, returnId, reason))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockReturnService.rejectReturn(a, returnId, reason)),
    completeInspection: (actor, returnId, outcome, note) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseReturns().then((s) => s.completeInspection(actor, returnId, outcome, note))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockReturnService.completeInspection(a, returnId, outcome, note)),
    linkExchangeSale: (actor, returnId, saleId) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseReturns().then((s) => s.linkExchangeSale(actor, returnId, saleId))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockReturnService.linkExchangeSale(a, returnId, saleId)),
  },
  warranties: {
    list: (actor, search) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseWarranties().then((s) => s.list(actor, search))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockWarrantyService.list(a, search)),
    listPaged: (actor, params) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseWarranties().then((s) => s.listPaged(actor, params))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockWarrantyService.listPaged(a, params)),
    getById: (actor, id) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseWarranties().then((s) => s.getById(actor, id))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockWarrantyService.getById(a, id)),
    getBySaleId: (actor, saleId) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseWarranties().then((s) => s.getBySaleId(actor, saleId))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockWarrantyService.getBySaleId(a, saleId)),
    addClaim: (actor, warrantyId, input) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseWarranties().then((s) => s.addClaim(actor, warrantyId, input))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockWarrantyService.addClaim(a, warrantyId, input)),
    updateClaim: (actor, warrantyId, claimId, patch) =>
      isReturnsSupabaseEnabled()
        ? loadSupabaseWarranties().then((s) => s.updateClaim(actor, warrantyId, claimId, patch))
        : withBridgedActor(actor, loadRet, (a, m) => m.mockWarrantyService.updateClaim(a, warrantyId, claimId, patch)),
  },
  purchasing: {
    listSuppliers: (actor) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.listSuppliers(actor))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.listSuppliers(a)),
    listSuppliersPaged: (actor, params) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.listSuppliersPaged(actor, params))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.listSuppliersPaged(a, params)),
    getSupplierById: (actor, id) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.getSupplierById(actor, id))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.getSupplierById(a, id)),
    createSupplier: (actor, input) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.createSupplier(actor, input))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.createSupplier(a, input)),
    updateSupplier: (actor, id, patch) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.updateSupplier(actor, id, patch))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.updateSupplier(a, id, patch)),
    deactivateSupplier: (actor, id, reason) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.deactivateSupplier(actor, id, reason))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.deactivateSupplier(a, id, reason)),
    reactivateSupplier: (actor, id, reason) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.reactivateSupplier(actor, id, reason))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.reactivateSupplier(a, id, reason)),
    addSupplierAttachment: (actor, id, attachment) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.addSupplierAttachment(actor, id, attachment))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.addSupplierAttachment(a, id, attachment)),
    getPurchasingLookups: (actor) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.getPurchasingLookups(actor))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.getPurchasingLookups(a)),
    listPOs: (actor) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.listPOs(actor))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.listPOs(a)),
    listPOsPaged: (actor, params) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.listPOsPaged(actor, params))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.listPOsPaged(a, params)),
    getPOById: (actor, id) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.getPOById(actor, id))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.getPOById(a, id)),
    createPO: (actor, input) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.createPO(actor, input))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.createPO(a, input)),
    updatePO: (actor, id, patch) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.updatePO(actor, id, patch))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.updatePO(a, id, patch)),
    markPOInTransit: (actor, id) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.markPOInTransit(actor, id))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.markPOInTransit(a, id)),
    cancelPO: (actor, id, reason) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.cancelPO(actor, id, reason))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.cancelPO(a, id, reason)),
    addPOAttachment: (actor, poId, attachment) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.addPOAttachment(actor, poId, attachment))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.addPOAttachment(a, poId, attachment)),
    recordSupplierPayment: (actor, input) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.recordSupplierPayment(actor, input))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.recordSupplierPayment(a, input)),
    listReceivingQueue: (actor) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.listReceivingQueue(actor))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.listReceivingQueue(a)),
    listReceivingQueuePaged: (actor, params) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.listReceivingQueuePaged(actor, params))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.listReceivingQueuePaged(a, params)),
    getReceivingFilterOptions: (actor) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.getReceivingFilterOptions(actor))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.getReceivingFilterOptions(a)),
    markBikeInTransit: (actor, bikeId, note) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.markBikeInTransit(actor, bikeId, note))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.markBikeInTransit(a, bikeId, note)),
    receiveBike: (actor, bikeId, input) =>
      isPurchasingSupabaseEnabled()
        ? loadSupabasePurchasing().then((s) => s.receiveBike(actor, bikeId, input))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockPurchasingService.receiveBike(a, bikeId, input)),
  },
  expenses: {
    list: (actor, filters) =>
      isExpensesSupabaseEnabled()
        ? loadSupabaseExpenses().then((s) => s.list(actor, filters))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockExpenseService.list(a, filters)),
    listPaged: (actor, params) =>
      isExpensesSupabaseEnabled()
        ? loadSupabaseExpenses().then((s) => s.listPaged(actor, params))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockExpenseService.listPaged(a, params)),
    getSummary: (actor, params) =>
      isExpensesSupabaseEnabled()
        ? loadSupabaseExpenses().then((s) => s.getSummary(actor, params))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockExpenseService.getSummary(a, params)),
    create: (actor, input) =>
      isExpensesSupabaseEnabled()
        ? loadSupabaseExpenses().then((s) => s.create(actor, input))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockExpenseService.create(a, input)),
    voidExpense: (actor, id, reason) =>
      isExpensesSupabaseEnabled()
        ? loadSupabaseExpenses().then((s) => s.voidExpense(actor, id, reason))
        : withBridgedActor(actor, loadPur, (a, m) => m.mockExpenseService.voidExpense(a, id, reason)),
  },
  reports: {
    getDashboardSummary: (actor, period) =>
      isDashboardSupabaseEnabled()
        ? loadSupabaseDashboard().then((s) => s.getDashboardSummary(period))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockDashboardAndReportService.getDashboardSummary(a, period)),
    getReports: (actor, filters) =>
      withBridgedActor(actor, loadAdm, (a, m) => m.mockDashboardAndReportService.getReports(a, filters)),
    getReportsAccess: (actor) =>
      isReportsSupabaseEnabled()
        ? loadSupabaseReports().then((s) => s.getReportsAccess(actor))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockDashboardAndReportService.getReportsAccess(a)),
    getSalesReport: (actor, params) =>
      isReportsSupabaseEnabled()
        ? loadSupabaseReports().then((s) => s.getSalesReport(actor, params))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockDashboardAndReportService.getSalesReport(a, params)),
    getCashReport: (actor, params) =>
      isReportsSupabaseEnabled()
        ? loadSupabaseReports().then((s) => s.getCashReport(actor, params))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockDashboardAndReportService.getCashReport(a, params)),
    getReceivablesReport: (actor) =>
      isReportsSupabaseEnabled()
        ? loadSupabaseReports().then((s) => s.getReceivablesReport(actor))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockDashboardAndReportService.getReceivablesReport(a)),
    getPayablesReport: (actor) =>
      isReportsSupabaseEnabled()
        ? loadSupabaseReports().then((s) => s.getPayablesReport(actor))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockDashboardAndReportService.getPayablesReport(a)),
    getExpensesReport: (actor, params) =>
      isReportsSupabaseEnabled()
        ? loadSupabaseReports().then((s) => s.getExpensesReport(actor, params))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockDashboardAndReportService.getExpensesReport(a, params)),
    getProfitReport: (actor, params) =>
      isReportsSupabaseEnabled()
        ? loadSupabaseReports().then((s) => s.getProfitReport(actor, params))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockDashboardAndReportService.getProfitReport(a, params)),
    getStockReport: (actor) =>
      isReportsSupabaseEnabled()
        ? loadSupabaseReports().then((s) => s.getStockReport(actor))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockDashboardAndReportService.getStockReport(a)),
    getReportModelOptions: (actor) =>
      isReportsSupabaseEnabled()
        ? loadSupabaseReports().then((s) => s.getReportModelOptions(actor))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockDashboardAndReportService.getReportModelOptions(a)),
  },
  users: {
    list: (actor) =>
      isUsersSupabaseEnabled()
        ? loadSupabaseUsers().then((s) => s.list(actor))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockUserService.list(a)),
    listPaged: (actor, params) =>
      isUsersSupabaseEnabled()
        ? loadSupabaseUsers().then((s) => s.listPaged(actor, params))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockUserService.listPaged(a, params)),
    create: (actor, input) =>
      isUsersSupabaseEnabled()
        ? loadSupabaseUsers().then((s) => s.create(actor, input))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockUserService.create(a, input)),
    updateUser: (actor, userId, patch) =>
      isUsersSupabaseEnabled()
        ? loadSupabaseUsers().then((s) => s.updateUser(actor, userId, patch))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockUserService.updateUser(a, userId, patch)),
    updateRole: (actor, userId, role, reason) =>
      isUsersSupabaseEnabled()
        ? loadSupabaseUsers().then((s) => s.updateRole(actor, userId, role, reason))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockUserService.updateRole(a, userId, role, reason)),
    deactivate: (actor, userId, reason) =>
      isUsersSupabaseEnabled()
        ? loadSupabaseUsers().then((s) => s.deactivate(actor, userId, reason))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockUserService.deactivate(a, userId, reason)),
    reactivate: (actor, userId, reason) =>
      isUsersSupabaseEnabled()
        ? loadSupabaseUsers().then((s) => s.reactivate(actor, userId, reason))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockUserService.reactivate(a, userId, reason)),
    resetPassword: (actor, userId, newPassword) =>
      isUsersSupabaseEnabled()
        ? loadSupabaseUsers().then((s) => s.resetPassword(actor, userId, newPassword))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockUserService.resetPassword(a, userId, newPassword)),
    listSalesReps: (actor) =>
      isUsersSupabaseEnabled()
        ? loadSupabaseUsers().then((s) => s.listSalesReps(actor))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockUserService.listSalesReps(a)),
  },
  audit: {
    list: (actor, filters) =>
      isAuditSupabaseEnabled()
        ? loadSupabaseAudit().then((s) => s.list(actor, filters))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockAuditService.list(a, filters)),
    listPaged: (actor, params) =>
      isAuditSupabaseEnabled()
        ? loadSupabaseAudit().then((s) => s.listPaged(actor, params))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockAuditService.listPaged(a, params)),
    getFilters: (actor) =>
      isAuditSupabaseEnabled()
        ? loadSupabaseAudit().then((s) => s.getFilters(actor))
        : withBridgedActor(actor, loadAdm, (a, m) => m.mockAuditService.getFilters(a)),
  },
};

export const services: OrnixServices = useMock ? hybridServices : hybridServices;

/** Mock-only bike list for modules not yet connected to Supabase (e.g., Sales wizard). */
export function listMockMotorcyclesForSales(actor: SafeUser) {
  return withBridgedActor(actor, loadInv, (a, m) => m.mockMotorcycleService.list(a));
}

/** Mock-only model list for mock-backed modules (Reports). */
export function listMockModelsForMockModules(actor: SafeUser) {
  return withBridgedActor(actor, loadInv, (a, m) => m.mockModelService.list(a));
}

/** Mock-only customer list & quick-create for mock Sales wizard so real Supabase UUIDs never enter mock Sales. */
export function listMockCustomersForSales(actor: SafeUser) {
  return withBridgedActor(actor, loadCrm, (a, m) => m.mockCustomerService.list(a));
}

export function createMockCustomerForSales(
  actor: SafeUser,
  input: Parameters<OrnixServices['customers']['create']>[1],
) {
  return withBridgedActor(actor, loadCrm, (a, m) => m.mockCustomerService.create(a, input));
}

/** Mock-only sales list for mock-backed Returns module so real Supabase sale IDs never enter mock Returns. */
export function listMockSalesForReturns(
  actor: SafeUser,
  filters?: Parameters<OrnixServices['sales']['list']>[1],
) {
  return withBridgedActor(actor, loadSales, (a, m) => m.mockSalesService.list(a, filters));
}

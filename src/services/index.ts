import type { OrnixServices } from './api';
import { getStoredSessionUserId } from './mock/store';

const useMock = import.meta.env.VITE_USE_MOCK !== 'false';

const loadAuth = () => import('./mock/impl/authService').then((m) => m.mockAuthService);
const loadPublic = () => import('./mock/impl/publicService').then((m) => m.mockPublicService);
const loadInv = () => import('./mock/impl/inventoryService');
const loadCrm = () => import('./mock/impl/crmService');
const loadSales = () => import('./mock/impl/salesAndPaymentService');
const loadRet = () => import('./mock/impl/returnAndWarrantyService');
const loadPur = () => import('./mock/impl/purchasingAndExpenseService');
const loadAdm = () => import('./mock/impl/adminAndReportService');

/**
 * Lazy-loading mock service facade so portal-only business logic stays out of
 * the initial public website bundle while preserving exact OrnixServices contracts.
 */
const mockServices: OrnixServices = {
  auth: {
    login: async (...args) => (await loadAuth()).login(...args),
    verifyOtp: async (...args) => (await loadAuth()).verifyOtp(...args),
    logout: async (...args) => (await loadAuth()).logout(...args),
    getCurrentUser: async () => {
      if (!getStoredSessionUserId()) return null;
      return (await loadAuth()).getCurrentUser();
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
    list: async (...args) => (await loadInv()).mockModelService.list(...args),
    create: async (...args) => (await loadInv()).mockModelService.create(...args),
    update: async (...args) => (await loadInv()).mockModelService.update(...args),
    deactivate: async (...args) => (await loadInv()).mockModelService.deactivate(...args),
    reactivate: async (...args) => (await loadInv()).mockModelService.reactivate(...args),
  },
  motorcycles: {
    list: async (...args) => (await loadInv()).mockMotorcycleService.list(...args),
    getById: async (...args) => (await loadInv()).mockMotorcycleService.getById(...args),
    create: async (...args) => (await loadInv()).mockMotorcycleService.create(...args),
    update: async (...args) => (await loadInv()).mockMotorcycleService.update(...args),
    changeStatus: async (...args) => (await loadInv()).mockMotorcycleService.changeStatus(...args),
    addAttachment: async (...args) => (await loadInv()).mockMotorcycleService.addAttachment(...args),
  },
  leads: {
    list: async (...args) => (await loadCrm()).mockLeadService.list(...args),
    updateStatus: async (...args) => (await loadCrm()).mockLeadService.updateStatus(...args),
    addNote: async (...args) => (await loadCrm()).mockLeadService.addNote(...args),
    close: async (...args) => (await loadCrm()).mockLeadService.close(...args),
    convertToCustomer: async (...args) => (await loadCrm()).mockLeadService.convertToCustomer(...args),
  },
  customers: {
    list: async (...args) => (await loadCrm()).mockCustomerService.list(...args),
    getById: async (...args) => (await loadCrm()).mockCustomerService.getById(...args),
    create: async (...args) => (await loadCrm()).mockCustomerService.create(...args),
    update: async (...args) => (await loadCrm()).mockCustomerService.update(...args),
    addFollowUp: async (...args) => (await loadCrm()).mockCustomerService.addFollowUp(...args),
    toggleFollowUpDone: async (...args) => (await loadCrm()).mockCustomerService.toggleFollowUpDone(...args),
  },
  sales: {
    list: async (...args) => (await loadSales()).mockSalesService.list(...args),
    getById: async (...args) => (await loadSales()).mockSalesService.getById(...args),
    create: async (...args) => (await loadSales()).mockSalesService.create(...args),
    approveDiscount: async (...args) => (await loadSales()).mockSalesService.approveDiscount(...args),
    rejectDiscount: async (...args) => (await loadSales()).mockSalesService.rejectDiscount(...args),
    cancelSale: async (...args) => (await loadSales()).mockSalesService.cancelSale(...args),
  },
  payments: {
    list: async (...args) => (await loadSales()).mockPaymentService.list(...args),
    recordPayment: async (...args) => (await loadSales()).mockPaymentService.recordPayment(...args),
  },
  returns: {
    list: async (...args) => (await loadRet()).mockReturnService.list(...args),
    getById: async (...args) => (await loadRet()).mockReturnService.getById(...args),
    requestReturn: async (...args) => (await loadRet()).mockReturnService.requestReturn(...args),
    approveReturn: async (...args) => (await loadRet()).mockReturnService.approveReturn(...args),
    rejectReturn: async (...args) => (await loadRet()).mockReturnService.rejectReturn(...args),
    completeInspection: async (...args) => (await loadRet()).mockReturnService.completeInspection(...args),
  },
  warranties: {
    list: async (...args) => (await loadRet()).mockWarrantyService.list(...args),
    getById: async (...args) => (await loadRet()).mockWarrantyService.getById(...args),
    addClaim: async (...args) => (await loadRet()).mockWarrantyService.addClaim(...args),
    updateClaim: async (...args) => (await loadRet()).mockWarrantyService.updateClaim(...args),
  },
  purchasing: {
    listSuppliers: async (...args) => (await loadPur()).mockPurchasingService.listSuppliers(...args),
    getSupplierById: async (...args) => (await loadPur()).mockPurchasingService.getSupplierById(...args),
    createSupplier: async (...args) => (await loadPur()).mockPurchasingService.createSupplier(...args),
    updateSupplier: async (...args) => (await loadPur()).mockPurchasingService.updateSupplier(...args),
    deactivateSupplier: async (...args) => (await loadPur()).mockPurchasingService.deactivateSupplier(...args),
    reactivateSupplier: async (...args) => (await loadPur()).mockPurchasingService.reactivateSupplier(...args),
    addSupplierAttachment: async (...args) => (await loadPur()).mockPurchasingService.addSupplierAttachment(...args),
    listPOs: async (...args) => (await loadPur()).mockPurchasingService.listPOs(...args),
    getPOById: async (...args) => (await loadPur()).mockPurchasingService.getPOById(...args),
    createPO: async (...args) => (await loadPur()).mockPurchasingService.createPO(...args),
    cancelPO: async (...args) => (await loadPur()).mockPurchasingService.cancelPO(...args),
    addPOAttachment: async (...args) => (await loadPur()).mockPurchasingService.addPOAttachment(...args),
    recordSupplierPayment: async (...args) => (await loadPur()).mockPurchasingService.recordSupplierPayment(...args),
    listReceivingQueue: async (...args) => (await loadPur()).mockPurchasingService.listReceivingQueue(...args),
    markBikeInTransit: async (...args) => (await loadPur()).mockPurchasingService.markBikeInTransit(...args),
    receiveBike: async (...args) => (await loadPur()).mockPurchasingService.receiveBike(...args),
  },
  expenses: {
    list: async (...args) => (await loadPur()).mockExpenseService.list(...args),
    create: async (...args) => (await loadPur()).mockExpenseService.create(...args),
    voidExpense: async (...args) => (await loadPur()).mockExpenseService.voidExpense(...args),
  },
  reports: {
    getDashboardSummary: async (...args) => (await loadAdm()).mockDashboardAndReportService.getDashboardSummary(...args),
    getReports: async (...args) => (await loadAdm()).mockDashboardAndReportService.getReports(...args),
  },
  users: {
    list: async (...args) => (await loadAdm()).mockUserService.list(...args),
    create: async (...args) => (await loadAdm()).mockUserService.create(...args),
    updateRole: async (...args) => (await loadAdm()).mockUserService.updateRole(...args),
    deactivate: async (...args) => (await loadAdm()).mockUserService.deactivate(...args),
    reactivate: async (...args) => (await loadAdm()).mockUserService.reactivate(...args),
    resetPassword: async (...args) => (await loadAdm()).mockUserService.resetPassword(...args),
    listSalesReps: async (...args) => (await loadAdm()).mockUserService.listSalesReps(...args),
  },
  audit: {
    list: async (...args) => (await loadAdm()).mockAuditService.list(...args),
  },
};

export const services: OrnixServices = useMock ? mockServices : mockServices;

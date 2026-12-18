import { appConfig } from './app';
import type { UserRole } from '@/types';

export type PortalRouteKey =
  | 'dashboard'
  | 'inventory'
  | 'inventoryNew'
  | 'models'
  | 'leads'
  | 'customers'
  | 'sales'
  | 'saleDetail'
  | 'salesNew'
  | 'mySales'
  | 'payments'
  | 'approvals'
  | 'returns'
  | 'returnsNew'
  | 'warranty'
  | 'suppliers'
  | 'purchaseOrders'
  | 'receiving'
  | 'expenses'
  | 'reports'
  | 'users'
  | 'auditLog';

export type ReportScope = 'all' | 'own' | 'financial' | 'stock';

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: 'Owner',
  manager: 'Manager',
  sales: 'Sales Staff',
  cashier: 'Cashier / Accountant',
  storekeeper: 'Storekeeper',
};

/** [DECISION D10] Default landing route per role after login */
export const ROLE_LANDING_ROUTES: Record<UserRole, string> = {
  owner: '/portal',
  manager: '/portal',
  sales: '/portal/my-sales',
  cashier: '/portal/payments',
  storekeeper: '/portal/inventory',
};

export const ROUTE_PERMISSIONS: Record<PortalRouteKey, readonly UserRole[]> = {
  dashboard: ['owner', 'manager'],
  inventory: ['owner', 'manager', 'sales', 'cashier', 'storekeeper'],
  inventoryNew: ['owner', 'manager', 'storekeeper'],
  models: ['owner', 'manager'],
  leads: ['owner', 'manager'],
  customers: ['owner', 'manager', 'sales'],
  sales: ['owner', 'manager', 'cashier'],
  saleDetail: ['owner', 'manager', 'sales', 'cashier'],
  salesNew: ['owner', 'manager', 'sales'],
  mySales: ['sales', 'owner', 'manager'],
  payments: ['owner', 'manager', 'cashier'],
  approvals: ['owner', 'manager'],
  returns: ['owner', 'manager', 'storekeeper'],
  returnsNew: ['owner', 'manager', 'sales'],
  warranty: ['owner', 'manager'],
  suppliers: ['owner', 'manager', 'cashier'],
  purchaseOrders: ['owner', 'manager', 'cashier'],
  receiving: ['owner', 'manager', 'storekeeper'],
  expenses: ['owner', 'cashier'],
  reports: ['owner', 'manager', 'sales', 'cashier', 'storekeeper'],
  users: ['owner'],
  auditLog: ['owner'],
};

export function canAccessRoute(role: UserRole | undefined, routeKey: PortalRouteKey): boolean {
  if (!role) return false;
  return ROUTE_PERMISSIONS[routeKey].includes(role);
}

/** Single central permission evaluator for actions and field visibility */
export const permissions = {
  canViewCost(role: UserRole): boolean {
    if (role === 'owner') return true;
    if (role === 'manager') return appConfig.managerCanSeeProfit;
    return false;
  },
  /** Per-bike cost in Inventory: visible to Owner & Manager in Supabase mode; follows canViewCost in mock rollback */
  canViewInventoryCost(role: UserRole): boolean {
    if (appConfig.dataSources.inventory === 'supabase') {
      return role === 'owner' || role === 'manager';
    }
    return this.canViewCost(role);
  },
  canViewProfit(role: UserRole): boolean {
    if (role === 'owner') return true;
    if (role === 'manager') return appConfig.managerCanSeeProfit;
    return false;
  },
  canViewPrices(role: UserRole): boolean {
    return role !== 'storekeeper';
  },
  canViewCustomerDebt(role: UserRole): boolean {
    return role !== 'storekeeper';
  },
  canViewAllBikeStatuses(role: UserRole): boolean {
    return role !== 'sales';
  },
  canEditInventory(role: UserRole): boolean {
    return role === 'owner' || role === 'manager' || role === 'storekeeper';
  },
  canEditBikePrice(role: UserRole): boolean {
    return role === 'owner' || role === 'manager';
  },
  canToggleWebsite(role: UserRole): boolean {
    return role === 'owner' || role === 'manager';
  },
  canReceiveBikes(role: UserRole): boolean {
    return role === 'owner' || role === 'manager' || role === 'storekeeper';
  },
  /** Centralized sale-creation permission driving both Sales/My Sales CTAs and /portal/sales/new guard */
  canCreateSale(role: UserRole): boolean {
    return canAccessRoute(role, 'salesNew');
  },
  canApplyDirectDiscount(role: UserRole): boolean {
    return role === 'owner' || role === 'manager';
  },
  canApproveDiscount(role: UserRole): boolean {
    return role === 'owner' || role === 'manager';
  },
  canCancelSale(role: UserRole): boolean {
    return role === 'owner' || role === 'manager';
  },
  canRecordPayment(role: UserRole): boolean {
    return role === 'owner' || role === 'manager' || role === 'sales' || role === 'cashier';
  },
  canRequestReturn(role: UserRole): boolean {
    return role === 'owner' || role === 'manager' || role === 'sales';
  },
  canApproveReturn(role: UserRole): boolean {
    return role === 'owner' || role === 'manager';
  },
  canInspectReturn(role: UserRole): boolean {
    return role === 'owner' || role === 'manager' || role === 'storekeeper';
  },
  canManageModels(role: UserRole): boolean {
    return role === 'owner' || role === 'manager';
  },
  canManageLeads(role: UserRole): boolean {
    return role === 'owner' || role === 'manager';
  },
  canManageCustomers(role: UserRole): boolean {
    return role === 'owner' || role === 'manager' || role === 'sales';
  },
  canManageWarranty(role: UserRole): boolean {
    return role === 'owner' || role === 'manager';
  },
  canManageSuppliers(role: UserRole): boolean {
    return role === 'owner' || role === 'manager';
  },
  canViewPurchaseOrders(role: UserRole): boolean {
    return canAccessRoute(role, 'purchaseOrders');
  },
  canEditPurchaseOrders(role: UserRole): boolean {
    return role === 'owner' || role === 'manager';
  },
  canRecordSupplierPayment(role: UserRole): boolean {
    return role === 'owner' || role === 'cashier';
  },
  canManageExpenses(role: UserRole): boolean {
    return role === 'owner' || role === 'cashier';
  },
  canManageUsers(role: UserRole): boolean {
    return role === 'owner';
  },
  canViewAuditLog(role: UserRole): boolean {
    return role === 'owner';
  },
  getReportScope(role: UserRole): ReportScope {
    switch (role) {
      case 'owner':
      case 'manager':
        return 'all';
      case 'sales':
        return 'own';
      case 'cashier':
        return 'financial';
      case 'storekeeper':
        return 'stock';
    }
  },
};

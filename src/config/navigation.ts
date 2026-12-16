import type { UserRole } from '@/types';
import type { PortalRouteKey } from './permissions';

export interface NavItemConfig {
  key: PortalRouteKey;
  label: string;
  to: string;
  icon:
    | 'LayoutDashboard'
    | 'Bike'
    | 'Layers'
    | 'UserPlus'
    | 'Users'
    | 'Receipt'
    | 'PlusCircle'
    | 'CreditCard'
    | 'CheckSquare'
    | 'RotateCcw'
    | 'ShieldCheck'
    | 'Truck'
    | 'ClipboardList'
    | 'PackageCheck'
    | 'Wallet'
    | 'BarChart3'
    | 'UserCog'
    | 'History';
  badgeNote?: string;
}

const ALL_NAV_ITEMS: Record<string, NavItemConfig> = {
  dashboard: { key: 'dashboard', label: 'Dashboard', to: '/portal', icon: 'LayoutDashboard' },
  inventory: { key: 'inventory', label: 'Inventory', to: '/portal/inventory', icon: 'Bike' },
  models: { key: 'models', label: 'Models', to: '/portal/models', icon: 'Layers' },
  leads: { key: 'leads', label: 'Leads', to: '/portal/leads', icon: 'UserPlus' },
  customers: { key: 'customers', label: 'Customers', to: '/portal/customers', icon: 'Users' },
  sales: { key: 'sales', label: 'Sales', to: '/portal/sales', icon: 'Receipt' },
  salesNew: { key: 'salesNew', label: 'New Sale', to: '/portal/sales/new', icon: 'PlusCircle' },
  mySales: { key: 'mySales', label: 'My Sales', to: '/portal/my-sales', icon: 'Receipt' },
  payments: { key: 'payments', label: 'Payments', to: '/portal/payments', icon: 'CreditCard' },
  approvals: { key: 'approvals', label: 'Approvals', to: '/portal/approvals', icon: 'CheckSquare' },
  returns: { key: 'returns', label: 'Returns', to: '/portal/returns', icon: 'RotateCcw' },
  warranty: { key: 'warranty', label: 'Warranty', to: '/portal/warranty', icon: 'ShieldCheck' },
  suppliers: { key: 'suppliers', label: 'Suppliers', to: '/portal/suppliers', icon: 'Truck' },
  purchaseOrders: { key: 'purchaseOrders', label: 'Purchase Orders', to: '/portal/purchase-orders', icon: 'ClipboardList' },
  receiving: { key: 'receiving', label: 'Receiving', to: '/portal/receiving', icon: 'PackageCheck' },
  expenses: { key: 'expenses', label: 'Expenses', to: '/portal/expenses', icon: 'Wallet' },
  reports: { key: 'reports', label: 'Reports', to: '/portal/reports', icon: 'BarChart3' },
  users: { key: 'users', label: 'Users', to: '/portal/users', icon: 'UserCog' },
  auditLog: { key: 'auditLog', label: 'Audit Log', to: '/portal/audit-log', icon: 'History' },
};

/** Exact role-scoped menus per Section 4.3 */
const MENU_KEYS_BY_ROLE: Record<UserRole, string[]> = {
  owner: [
    'dashboard',
    'inventory',
    'models',
    'leads',
    'customers',
    'sales',
    'salesNew',
    'payments',
    'approvals',
    'returns',
    'warranty',
    'suppliers',
    'purchaseOrders',
    'receiving',
    'expenses',
    'reports',
    'users',
    'auditLog',
  ],
  manager: [
    'dashboard',
    'inventory',
    'models',
    'leads',
    'customers',
    'sales',
    'salesNew',
    'payments',
    'approvals',
    'returns',
    'warranty',
    'suppliers',
    'purchaseOrders',
    'receiving',
    'reports',
  ],
  sales: ['inventory', 'salesNew', 'customers', 'mySales'],
  cashier: ['payments', 'sales', 'inventory', 'suppliers', 'purchaseOrders', 'expenses', 'reports'],
  storekeeper: ['inventory', 'receiving', 'returns', 'reports'],
};

export function getMenuForRole(role: UserRole): NavItemConfig[] {
  const keys = MENU_KEYS_BY_ROLE[role];
  return keys.map((key) => {
    const item = ALL_NAV_ITEMS[key];
    if (role === 'cashier' && (key === 'sales' || key === 'inventory' || key === 'purchaseOrders')) {
      return { ...item, badgeNote: 'Read-only' };
    }
    if (role === 'cashier' && key === 'reports') {
      return { ...item, label: 'Reports' };
    }
    if (role === 'storekeeper' && key === 'returns') {
      return { ...item, label: 'Returns', badgeNote: 'Inspect' };
    }
    if (role === 'storekeeper' && key === 'reports') {
      return { ...item, label: 'Reports' };
    }
    return item;
  });
}

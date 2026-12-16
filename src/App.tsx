import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppProviders } from '@/app/AppProviders';
import { PortalRouteGuard } from '@/app/PortalRouteGuard';
import { PublicLayout } from '@/app/PublicLayout';
import { PageSkeleton } from '@/components/common/StateViews';

const PortalLayout = lazy(() =>
  import('@/app/PortalLayout').then((m) => ({ default: m.PortalLayout })),
);

// Public pages (eagerly loaded or lightweight chunks)
import HomePage from '@/features/public/HomePage';
const AvailableMotorcyclesPage = lazy(() => import('@/features/public/AvailableMotorcyclesPage'));
const PublicBikeDetailPage = lazy(() => import('@/features/public/PublicBikeDetailPage'));
const WarrantyCheckPage = lazy(() => import('@/features/public/WarrantyCheckPage'));
const ContactPage = lazy(() => import('@/features/public/ContactPage'));

// Auth & Errors
const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
const NotFoundPage = lazy(() => import('@/features/auth/NotFoundPage'));

// Portal pages (lazy loaded per route)
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));
const InventoryListPage = lazy(() => import('@/features/inventory/InventoryListPage'));
const InventoryNewPage = lazy(() => import('@/features/inventory/InventoryNewPage'));
const BikeDetailPage = lazy(() => import('@/features/inventory/BikeDetailPage'));
const ModelsPage = lazy(() => import('@/features/models/ModelsPage'));
const LeadsPage = lazy(() => import('@/features/leads/LeadsPage'));
const CustomersPage = lazy(() => import('@/features/customers/CustomersPage'));
const CustomerDetailPage = lazy(() => import('@/features/customers/CustomerDetailPage'));
const SalesListPage = lazy(() => import('@/features/sales/SalesListPage'));
const NewSalePage = lazy(() => import('@/features/sales/NewSalePage'));
const SaleDetailPage = lazy(() => import('@/features/sales/SaleDetailPage'));
const PaymentsPage = lazy(() => import('@/features/payments/PaymentsPage'));
const ApprovalsPage = lazy(() => import('@/features/approvals/ApprovalsPage'));
const ReturnsListPage = lazy(() => import('@/features/returns/ReturnsListPage'));
const NewReturnPage = lazy(() => import('@/features/returns/NewReturnPage'));
const ReturnDetailPage = lazy(() => import('@/features/returns/ReturnDetailPage'));
const WarrantiesListPage = lazy(() => import('@/features/warranty/WarrantiesListPage'));
const WarrantyDetailPage = lazy(() => import('@/features/warranty/WarrantyDetailPage'));
const SuppliersPage = lazy(() => import('@/features/purchasing/SuppliersPage'));
const SupplierDetailPage = lazy(() => import('@/features/purchasing/SupplierDetailPage'));
const PurchaseOrdersPage = lazy(() => import('@/features/purchasing/PurchaseOrdersPage'));
const PurchaseOrderDetailPage = lazy(() => import('@/features/purchasing/PurchaseOrderDetailPage'));
const ReceivingPage = lazy(() => import('@/features/purchasing/ReceivingPage'));
const ExpensesPage = lazy(() => import('@/features/expenses/ExpensesPage'));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'));
const UsersPage = lazy(() => import('@/features/users/UsersPage'));
const AuditLogPage = lazy(() => import('@/features/audit/AuditLogPage'));

function RouteSuspense({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl p-6">
          <PageSkeleton rows={5} />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

export default function App() {
  return (
    <AppProviders>
      <BrowserRouter>
        <Routes>
          {/* Public Read-Only Website */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route
              path="/motorcycles"
              element={
                <RouteSuspense>
                  <AvailableMotorcyclesPage />
                </RouteSuspense>
              }
            />
            <Route
              path="/motorcycles/:id"
              element={
                <RouteSuspense>
                  <PublicBikeDetailPage />
                </RouteSuspense>
              }
            />
            <Route
              path="/warranty-check"
              element={
                <RouteSuspense>
                  <WarrantyCheckPage />
                </RouteSuspense>
              }
            />
            <Route
              path="/contact"
              element={
                <RouteSuspense>
                  <ContactPage />
                </RouteSuspense>
              }
            />
            <Route
              path="*"
              element={
                <RouteSuspense>
                  <NotFoundPage />
                </RouteSuspense>
              }
            />
          </Route>

          {/* Portal Login */}
          <Route
            path="/portal/login"
            element={
              <RouteSuspense>
                <LoginPage />
              </RouteSuspense>
            }
          />

          {/* Private Staff Portal */}
          <Route
            path="/portal"
            element={
              <RouteSuspense>
                <PortalLayout />
              </RouteSuspense>
            }
          >
            <Route
              index
              element={
                <PortalRouteGuard routeKey="dashboard">
                  <RouteSuspense>
                    <DashboardPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="inventory"
              element={
                <PortalRouteGuard routeKey="inventory">
                  <RouteSuspense>
                    <InventoryListPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="inventory/new"
              element={
                <PortalRouteGuard routeKey="inventoryNew">
                  <RouteSuspense>
                    <InventoryNewPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="inventory/:id"
              element={
                <PortalRouteGuard routeKey="inventory">
                  <RouteSuspense>
                    <BikeDetailPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="models"
              element={
                <PortalRouteGuard routeKey="models">
                  <RouteSuspense>
                    <ModelsPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="leads"
              element={
                <PortalRouteGuard routeKey="leads">
                  <RouteSuspense>
                    <LeadsPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="customers"
              element={
                <PortalRouteGuard routeKey="customers">
                  <RouteSuspense>
                    <CustomersPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="customers/:id"
              element={
                <PortalRouteGuard routeKey="customers">
                  <RouteSuspense>
                    <CustomerDetailPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="sales"
              element={
                <PortalRouteGuard routeKey="sales">
                  <RouteSuspense>
                    <SalesListPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="sales/new"
              element={
                <PortalRouteGuard routeKey="salesNew">
                  <RouteSuspense>
                    <NewSalePage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="sales/:id"
              element={
                <PortalRouteGuard routeKey="saleDetail">
                  <RouteSuspense>
                    <SaleDetailPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="my-sales"
              element={
                <PortalRouteGuard routeKey="mySales">
                  <RouteSuspense>
                    <SalesListPage onlyMine />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="payments"
              element={
                <PortalRouteGuard routeKey="payments">
                  <RouteSuspense>
                    <PaymentsPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="approvals"
              element={
                <PortalRouteGuard routeKey="approvals">
                  <RouteSuspense>
                    <ApprovalsPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="returns"
              element={
                <PortalRouteGuard routeKey="returns">
                  <RouteSuspense>
                    <ReturnsListPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="returns/new"
              element={
                <PortalRouteGuard routeKey="returnsNew">
                  <RouteSuspense>
                    <NewReturnPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="returns/:id"
              element={
                <PortalRouteGuard routeKey="returns">
                  <RouteSuspense>
                    <ReturnDetailPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="warranty"
              element={
                <PortalRouteGuard routeKey="warranty">
                  <RouteSuspense>
                    <WarrantiesListPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="warranty/:id"
              element={
                <PortalRouteGuard routeKey="warranty">
                  <RouteSuspense>
                    <WarrantyDetailPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="suppliers"
              element={
                <PortalRouteGuard routeKey="suppliers">
                  <RouteSuspense>
                    <SuppliersPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="suppliers/:id"
              element={
                <PortalRouteGuard routeKey="suppliers">
                  <RouteSuspense>
                    <SupplierDetailPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="purchase-orders"
              element={
                <PortalRouteGuard routeKey="purchaseOrders">
                  <RouteSuspense>
                    <PurchaseOrdersPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="purchase-orders/:id"
              element={
                <PortalRouteGuard routeKey="purchaseOrders">
                  <RouteSuspense>
                    <PurchaseOrderDetailPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="receiving"
              element={
                <PortalRouteGuard routeKey="receiving">
                  <RouteSuspense>
                    <ReceivingPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="expenses"
              element={
                <PortalRouteGuard routeKey="expenses">
                  <RouteSuspense>
                    <ExpensesPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="reports"
              element={
                <PortalRouteGuard routeKey="reports">
                  <RouteSuspense>
                    <ReportsPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="users"
              element={
                <PortalRouteGuard routeKey="users">
                  <RouteSuspense>
                    <UsersPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="audit-log"
              element={
                <PortalRouteGuard routeKey="auditLog">
                  <RouteSuspense>
                    <AuditLogPage />
                  </RouteSuspense>
                </PortalRouteGuard>
              }
            />
            <Route
              path="*"
              element={
                <RouteSuspense>
                  <NotFoundPage inPortal />
                </RouteSuspense>
              }
            />
          </Route>
        </Routes>
      </BrowserRouter>
    </AppProviders>
  );
}

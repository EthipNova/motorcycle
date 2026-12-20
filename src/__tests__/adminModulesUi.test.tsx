import '@testing-library/jest-dom/vitest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { toast } from 'sonner';
import { AppProviders } from '@/app/AppProviders';
import { PortalRouteGuard } from '@/app/PortalRouteGuard';
import { TooltipProvider } from '@/components/ui/tooltip';
import ExpensesPage from '@/features/expenses/ExpensesPage';
import ReportsPage from '@/features/reports/ReportsPage';
import UsersPage from '@/features/users/UsersPage';
import AuditLogPage from '@/features/audit/AuditLogPage';
import { services } from '@/services';
import { useAuthStore } from '@/store/authStore';
import type { SafeUser } from '@/types';

const ownerUser: SafeUser = {
  id: 'auth-owner',
  name: 'Dawit Bekele',
  email: 'owner@ornix.et',
  username: 'owner',
  phone: '+251911000001',
  role: 'owner',
  status: 'active',
  created_at: '2026-01-01T00:00:00Z',
};

const cashierUser: SafeUser = {
  id: 'auth-cashier',
  name: 'Tigist Haile',
  email: 'cashier@ornix.et',
  username: 'cashier',
  phone: '+251911000004',
  role: 'cashier',
  status: 'active',
  created_at: '2026-01-01T00:00:00Z',
};

const storeUser: SafeUser = {
  id: 'auth-store',
  name: 'Yohannes Girma',
  email: 'store@ornix.et',
  username: 'store',
  phone: '+251911000005',
  role: 'storekeeper',
  status: 'active',
  created_at: '2026-01-01T00:00:00Z',
};

const salesUser: SafeUser = {
  id: 'auth-sales',
  name: 'Bereket Alemu',
  email: 'sales@ornix.et',
  username: 'sales',
  phone: '+251911000003',
  role: 'sales',
  status: 'active',
  created_at: '2026-01-01T00:00:00Z',
};

describe('Supabase Admin Modules UI & RBAC', () => {
  beforeAll(() => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
    }
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useAuthStore.setState({ user: null, initialized: true });
  });

  it('shows Cashier Void button only on own active expenses and requires note for Other', async () => {
    useAuthStore.setState({ user: cashierUser, initialized: true });
    vi.spyOn(services.expenses, 'listPaged').mockResolvedValue({
      items: [
        {
          id: 'exp-own',
          category: 'Utilities',
          amount: 100000,
          date: '2026-10-10',
          note: 'Own electric bill',
          recorded_by: cashierUser.id,
          recorded_by_name: cashierUser.name,
          status: 'Active',
          created_at: '2026-10-10T08:00:00Z',
        },
        {
          id: 'exp-other',
          category: 'Rent',
          amount: 5000000,
          date: '2026-10-09',
          note: 'Owner showroom rent',
          recorded_by: ownerUser.id,
          recorded_by_name: ownerUser.name,
          status: 'Active',
          created_at: '2026-10-09T08:00:00Z',
        },
      ],
      totalCount: 2,
      page: 0,
      pageSize: 15,
    });
    vi.spyOn(services.expenses, 'getSummary').mockResolvedValue({
      total: 5100000,
      count: 2,
      voided_count: 1,
      by_category: [{ category: 'Rent', total: 5000000, count: 1 }],
    });

    render(
      <AppProviders>
        <TooltipProvider>
          <MemoryRouter initialEntries={['/portal/expenses']}>
            <Routes>
              <Route
                path="/portal/expenses"
                element={
                  <PortalRouteGuard routeKey="expenses">
                    <ExpensesPage />
                  </PortalRouteGuard>
                }
              />
            </Routes>
          </MemoryRouter>
        </TooltipProvider>
      </AppProviders>,
    );

    expect((await screen.findAllByText('Own electric bill')).length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Totals exclude voided expenses and ignore the search filter/i),
    ).toBeInTheDocument();

    // Desktop table renders exactly 1 Void button (only for own expense)
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('button', { name: /Void/i })).toHaveLength(1);

    // Add Expense with category Other requires a note
    fireEvent.click(screen.getByRole('button', { name: /Add Expense/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Amount \(ETB\)/i), { target: { value: '250' } });
    fireEvent.click(within(dialog).getByLabelText(/Category/i));
    fireEvent.click(await screen.findByRole('option', { name: 'Other' }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Save Expense/i }));
    expect(
      await within(dialog).findByText(/A note is required when category is Other/i),
    ).toBeInTheDocument();
  });

  it('blocks Sales from Reports with 403 and renders Storekeeper stock-only without price/cost', async () => {
    useAuthStore.setState({ user: salesUser, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/reports']}>
          <Routes>
            <Route
              path="/portal/reports"
              element={
                <PortalRouteGuard routeKey="reports">
                  <ReportsPage />
                </PortalRouteGuard>
              }
            />
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText(/Access Restricted \(403\)/i)).toBeInTheDocument();

    cleanup();
    useAuthStore.setState({ user: storeUser, initialized: true });
    vi.spyOn(services.reports, 'getReportsAccess').mockResolvedValue({
      role: 'storekeeper',
      reports: ['stock'],
      can_see_profit: false,
      can_see_inventory_value: false,
    });
    vi.spyOn(services.reports, 'getReportModelOptions').mockResolvedValue([]);
    vi.spyOn(services.reports, 'getStockReport').mockResolvedValue({
      totals: {
        bikes: 2,
        in_stock: 2,
        reserved: 0,
        in_transit: 0,
        ordered: 0,
        workshop: 0,
        returned: 0,
        inventory_value: null,
      },
      by_status: [{ status: 'in_stock', count: 2, value: null }],
      by_location: [{ location: 'Warehouse A', count: 2 }],
      aging: [{ bucket: '0-30 days', count: 2, value: null }],
      rows: [
        {
          vin: 'VIN-STK-001',
          brand: 'Veloce',
          model_name: 'Apex 250R',
          color: 'Black',
          year: 2026,
          status: 'in_stock',
          location: 'Warehouse A',
          arrived_on: '2026-10-05',
          days_in_stock: 12,
          list_price: null,
          cost: null,
        },
      ],
      rows_truncated: true,
    });

    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/reports']}>
          <Routes>
            <Route
              path="/portal/reports"
              element={
                <PortalRouteGuard routeKey="reports">
                  <ReportsPage />
                </PortalRouteGuard>
              }
            />
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText('VIN-STK-001')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Profit' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Inventory Value/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /List Price/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /^Cost$/i })).not.toBeInTheDocument();
    expect(
      screen.getAllByText(/Showing the first 5,000 rows\. Narrow the date range\./i).length,
    ).toBeGreaterThan(0);
  });

  it('guards Users self row actions and warns when password reset audit fails', async () => {
    useAuthStore.setState({ user: ownerUser, initialized: true });
    vi.spyOn(services.users, 'listPaged').mockResolvedValue({
      items: [ownerUser, cashierUser],
      totalCount: 2,
      page: 0,
      pageSize: 15,
    });
    vi.spyOn(services.users, 'resetPassword').mockResolvedValue({ audit_logged: false });
    const warnSpy = vi.spyOn(toast, 'warning');

    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/users']}>
          <Routes>
            <Route
              path="/portal/users"
              element={
                <PortalRouteGuard routeKey="users">
                  <UsersPage />
                </PortalRouteGuard>
              }
            />
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect((await screen.findAllByText('Dawit Bekele')).length).toBeGreaterThan(0);
    const table = screen.getByRole('table');
    const deactivateButtons = within(table).getAllByRole('button', { name: /Deactivate/i });
    expect(deactivateButtons[0]).toBeDisabled(); // Owner self row
    expect(deactivateButtons[1]).toBeEnabled(); // Cashier row

    // Reset password on cashier with audit_logged: false
    const resetButtons = within(table).getAllByRole('button', { name: /Reset PW/i });
    fireEvent.click(resetButtons[1]);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/New Temporary Password/i), {
      target: { value: 'abcdefgh12' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Reset Password/i }));
    await screen.findByText(/Staff Users & Roles/i);
    expect(warnSpy).toHaveBeenCalledWith(
      'Password changed, but the audit entry could not be saved.',
    );
  });

  it('renders read-only Audit Log with System actor and expandable diff', async () => {
    useAuthStore.setState({ user: ownerUser, initialized: true });
    vi.spyOn(services.audit, 'getFilters').mockResolvedValue({
      actions: ['expenses_void'],
      tables: ['expenses'],
      users: [{ id: ownerUser.id, name: ownerUser.name }],
    });
    vi.spyOn(services.audit, 'listPaged').mockResolvedValue({
      items: [
        {
          id: 'aud-1',
          user_id: null,
          user_name: 'System',
          user_role: null,
          action: 'expenses_void',
          table: 'expenses',
          record_id: '123e4567-e89b-12d3-a456-426614174000',
          old_value: { is_voided: false, note: 'Test' },
          new_value: { is_voided: true, note: 'Test' },
          timestamp: '2026-10-12T12:00:00Z',
        },
      ],
      totalCount: 1,
      page: 0,
      pageSize: 20,
    });

    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/audit']}>
          <Routes>
            <Route
              path="/portal/audit"
              element={
                <PortalRouteGuard routeKey="auditLog">
                  <AuditLogPage />
                </PortalRouteGuard>
              }
            />
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText('System')).toBeInTheDocument();
    expect(screen.getByText('Expense Voided')).toBeInTheDocument();
    expect(screen.getByText('Expenses')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('System'));
    expect(await screen.findByText('is_voided')).toBeInTheDocument();
    expect(screen.getByText('false')).toBeInTheDocument();
    expect(screen.getByText('true')).toBeInTheDocument();
  });
});

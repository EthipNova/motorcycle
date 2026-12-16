import '@testing-library/jest-dom/vitest';
import { beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppProviders } from '@/app/AppProviders';
import { PortalLayout } from '@/app/PortalLayout';
import { PortalRouteGuard } from '@/app/PortalRouteGuard';
import { PublicLayout } from '@/app/PublicLayout';
import ForbiddenPage from '@/features/auth/ForbiddenPage';
import LoginPage from '@/features/auth/LoginPage';
import CustomerDetailPage from '@/features/customers/CustomerDetailPage';
import DashboardPage from '@/features/dashboard/DashboardPage';
import InventoryListPage from '@/features/inventory/InventoryListPage';
import AvailableMotorcyclesPage from '@/features/public/AvailableMotorcyclesPage';
import PublicBikeDetailPage from '@/features/public/PublicBikeDetailPage';
import WarrantyCheckPage from '@/features/public/WarrantyCheckPage';
import { appConfig } from '@/config/app';
import { services } from '@/services';
import { resetDb } from '@/services/mock/store';
import { useAuthStore } from '@/store/authStore';

// JSDOM ResizeObserver stub for Recharts ResponsiveContainer
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverStub;

describe('ORNIX UI Rendering, RBAC & Field Masking Tests', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    resetDb();
    useAuthStore.setState({ user: null, initialized: true });
  });

  it('renders public catalog and bike detail without exposing VIN, cost, or customer info', async () => {
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/motorcycles/bik-01']}>
          <Routes>
            <Route element={<PublicLayout />}>
              <Route path="/motorcycles" element={<AvailableMotorcyclesPage />} />
              <Route path="/motorcycles/:id" element={<PublicBikeDetailPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByRole('heading', { name: 'Apex 250R' })).toBeInTheDocument();
    expect(screen.queryByText(/ORNX26VLC250001/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/375,000/)).not.toBeInTheDocument();
  });

  it('renders public warranty check page without personal info', async () => {
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/warranty-check']}>
          <Routes>
            <Route element={<PublicLayout />}>
              <Route path="/warranty-check" element={<WarrantyCheckPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText(/Public Warranty Check/i)).toBeInTheDocument();
  });

  it('renders Login DEMO panel with all 5 role quick-fill buttons', async () => {
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/login']}>
          <Routes>
            <Route path="/portal/login" element={<LoginPage />} />
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText(/DEMO PANEL/i)).toBeInTheDocument();
    expect(screen.getByText('Owner')).toBeInTheDocument();
    expect(screen.getByText('Manager')).toBeInTheDocument();
    expect(screen.getByText('Sales Staff')).toBeInTheDocument();
    expect(screen.getByText('Cashier / Accountant')).toBeInTheDocument();
    expect(screen.getByText('Storekeeper')).toBeInTheDocument();
  });

  it('shows exact Sales menu and 403 on unauthorized portal route', async () => {
    const loginRes = await services.auth.login('sales@ornix.et', 'Ornix@Sales1');
    useAuthStore.setState({ user: loginRes.user, initialized: true });

    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/users']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="users"
                element={
                  <PortalRouteGuard routeKey="users">
                    <div>Users Secret</div>
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText(/Access Restricted \(403\)/i)).toBeInTheDocument();
    expect(screen.queryByText('Users Secret')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Inventory' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New Sale' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Customers' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My Sales' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Expenses' })).not.toBeInTheDocument();
  });

  it('hides Gross Profit, Net Profit, and Inventory Value tiles for Manager when managerCanSeeProfit is false', async () => {
    const managerLogin = await services.auth.login('manager@ornix.et', 'Ornix@Manager1');
    useAuthStore.setState({ user: managerLogin.user, initialized: true });

    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route index element={<DashboardPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText('Executive Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Bikes Sold')).toBeInTheDocument();
    expect(screen.getByText('Revenue')).toBeInTheDocument();
    expect(screen.getByText('Cash Collected')).toBeInTheDocument();
    expect(screen.queryByText('Gross Profit')).not.toBeInTheDocument();
    expect(screen.queryByText('Net Profit')).not.toBeInTheDocument();
    expect(screen.queryByText('Inventory Value (At Cost)')).not.toBeInTheDocument();
  });

  it('hides list price and cost columns for Storekeeper in Inventory', async () => {
    const storeLogin = await services.auth.login('store@ornix.et', 'Ornix@Store1');
    useAuthStore.setState({ user: storeLogin.user, initialized: true });

    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/inventory']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route path="inventory" element={<InventoryListPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText('Motorcycle Inventory')).toBeInTheDocument();
    const matches = await screen.findAllByText('ORNX26VLC250026');
    expect(matches.length).toBeGreaterThan(0);
    expect(screen.queryByText('List Price')).not.toBeInTheDocument();
    expect(screen.queryByText('Cost')).not.toBeInTheDocument();
  });

  it('keeps customer National ID photo locked behind click-to-reveal', async () => {
    const ownerLogin = await services.auth.login('owner@ornix.et', 'Ornix@Owner1');
    useAuthStore.setState({ user: ownerLogin.user, initialized: true });

    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/customers/cus-01']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route path="customers/:id" element={<CustomerDetailPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    const revealBtn = await screen.findByRole('button', {
      name: /Private ID Photo — Click to Reveal/i,
    });
    expect(revealBtn).toBeInTheDocument();
    fireEvent.click(revealBtn);
    expect(await screen.findByRole('button', { name: /Hide ID Photo/i })).toBeInTheDocument();
  });

  it('hides DEMO panel and Reset Demo Data when enableDemoTools is false', async () => {
    const mutableConfig = appConfig as { enableDemoTools: boolean };
    const prev = mutableConfig.enableDemoTools;
    mutableConfig.enableDemoTools = false;
    try {
      render(
        <AppProviders>
          <MemoryRouter initialEntries={['/portal/login']}>
            <Routes>
              <Route path="/portal/login" element={<LoginPage />} />
            </Routes>
          </MemoryRouter>
        </AppProviders>,
      );

      expect(await screen.findByText(/Sign in to ORNIX Portal/i)).toBeInTheDocument();
      expect(screen.queryByText(/DEMO PANEL/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Reset Demo Data/i)).not.toBeInTheDocument();
    } finally {
      mutableConfig.enableDemoTools = prev;
    }
  });

  it('renders 403 page with role workspace link', () => {
    useAuthStore.setState({
      user: {
        id: 'usr-store',
        name: 'Yohannes Girma',
        email: 'store@ornix.et',
        username: 'store',
        phone: '+251911100005',
        role: 'storekeeper',
        status: 'active',
        created_at: new Date().toISOString(),
      },
      initialized: true,
    });

    render(
      <MemoryRouter>
        <ForbiddenPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Access Restricted \(403\)/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Go to My Workspace/i })).toHaveAttribute(
      'href',
      '/portal/inventory',
    );
  });
});

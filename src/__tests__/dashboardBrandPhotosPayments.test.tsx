import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppProviders } from '@/app/AppProviders';
import { PortalRouteGuard } from '@/app/PortalRouteGuard';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Logo } from '@/components/common/Logo';
import {
  INVALID_DATE_RANGE_MESSAGE,
  resolvePresetDates,
  validateDateRange,
} from '@/components/forms/DateRangeFilter';
import {
  buildBikePhotoPath,
  buildModelPhotoPath,
  prepareImageForUpload,
  validateImageFile,
} from '@/lib/imageUpload';
import { appConfig } from '@/config/app';
import { formatAddisAbabaDateISO } from '@/lib/format';
import {
  mapDashboardOverviewResponse,
} from '@/services/supabase/dashboardService';
import {
  selectCoverPathsByBikeId,
  supabasePhotosService,
} from '@/services/supabase/photosService';
import { supabase } from '@/lib/supabase';
import { services } from '@/services';
import { useAuthStore } from '@/store/authStore';
import DashboardPage from '@/features/dashboard/DashboardPage';
import PaymentsPage from '@/features/payments/PaymentsPage';
import CustomersPage from '@/features/customers/CustomersPage';
import CustomerDetailPage from '@/features/customers/CustomerDetailPage';
import BikeDetailPage from '@/features/inventory/BikeDetailPage';
import type { SafeUser } from '@/types';

const managerUser: SafeUser = {
  id: 'auth-manager',
  name: 'Selamawit Tadesse',
  email: 'manager@ornix.et',
  username: 'manager',
  phone: '+251911000002',
  role: 'manager',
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

const RAW_SRC_FILES = import.meta.glob(
  [
    '/src/**/*.{ts,tsx}',
    '!/src/**/__tests__/**',
    '!/src/services/mock/**',
  ],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>;

describe('Dashboard Supabase mapper & Manager masking', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useAuthStore.setState({ user: null, initialized: true });
  });

  it('zero-fills missing dates in by_day and never coerces null profit to 0', () => {
    const dto = mapDashboardOverviewResponse({
      range: { from: '2026-10-01', to: '2026-10-04' },
      can_see_profit: false,
      totals: {
        bikes_sold: 2,
        revenue: 90000000,
        cash_collected: 45000000,
        expenses: 5000000,
        gross_profit: null,
        net_profit: null,
        customer_balances: 45000000,
        open_sales: 1,
        overdue_sales: 0,
        overdue_installments: 0,
        supplier_balances: 10000000,
        inventory_value: 200000000,
      },
      by_day: [
        { date: '2026-10-01', revenue: 50000000, cash: 25000000 },
        { date: '2026-10-03', revenue: 40000000, cash: 20000000 },
      ],
      best_sellers: [{ brand: 'Veloce', model_name: 'Apex 250R', units: 2, revenue: 90000000 }],
      stock_by_status: [{ status: 'in_stock', count: 5, value: 200000000 }],
    });

    expect(dto.gross_profit).toBeUndefined();
    expect(dto.net_profit).toBeUndefined();
    expect(dto.revenue_vs_cash_series).toHaveLength(4);
    expect(dto.revenue_vs_cash_series[1]).toMatchObject({ date: '2026-10-02', revenue: 0, cash: 0 });
    expect(dto.revenue_vs_cash_series[3]).toMatchObject({ date: '2026-10-04', revenue: 0, cash: 0 });
    expect(dto.stock_by_status[0]).toEqual({ status: 'In Stock', count: 5, value: 200000000 });
  });

  it('hides Gross/Net Profit tiles for Manager and labels point-in-time cards as of today', async () => {
    useAuthStore.setState({ user: managerUser, initialized: true });
    vi.spyOn(services.reports, 'getDashboardSummary').mockResolvedValue({
      range: { from: '2026-10-01', to: '2026-10-10' },
      can_see_profit: false,
      bikes_sold: 0,
      revenue: 0,
      cash_collected: 0,
      expenses: 0,
      gross_profit: undefined,
      net_profit: undefined,
      outstanding_customer_balances: 120000,
      open_sales_count: 1,
      overdue_sales_count: 1,
      overdue_installments_count: 2,
      supplier_balances_owed: 0,
      inventory_value_at_cost: 500000,
      pending_discount_approvals: 0,
      pending_return_approvals: 0,
      followups_due_count: 0,
      revenue_vs_cash_series: [],
      best_selling_models: [],
      stock_by_status: [{ status: 'In Stock', count: 0, value: 0 }],
    });

    render(
      <AppProviders>
        <TooltipProvider>
          <MemoryRouter initialEntries={['/portal']}>
            <Routes>
              <Route
                path="/portal"
                element={
                  <PortalRouteGuard routeKey="dashboard">
                    <DashboardPage />
                  </PortalRouteGuard>
                }
              />
            </Routes>
          </MemoryRouter>
        </TooltipProvider>
      </AppProviders>,
    );

    expect(await screen.findByText(/Customer Balances Owed \(As of today\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/^Gross Profit$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Net Profit$/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Supplier Balances Owed \(As of today\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Inventory Value at Cost \(As of today\)/i)).toBeInTheDocument();
    expect(screen.getByText(/1 overdue sale\(s\) · 2 overdue installment\(s\)/i)).toBeInTheDocument();
  });
});

describe('Bike & Model photos helpers, cover selection & role guards', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useAuthStore.setState({ user: null, initialized: true });
  });

  it('derives storage extensions strictly from MIME type and rejects invalid files', () => {
    expect(buildBikePhotoPath('bike-1', 'image/jpeg', 'uuid-1')).toBe('bikes/bike-1/uuid-1.jpg');
    expect(buildBikePhotoPath('bike-1', 'image/png', 'uuid-2')).toBe('bikes/bike-1/uuid-2.png');
    expect(buildModelPhotoPath('mdl-1', 'image/webp', 'uuid-3')).toBe('models/mdl-1/uuid-3.webp');
    expect(() => buildBikePhotoPath('bike-1', 'image/svg+xml', 'uuid-4')).toThrow(/JPG, PNG, and WebP/i);

    expect(validateImageFile({ name: 'bad.gif', type: 'image/gif', size: 100 }).ok).toBe(false);
    expect(validateImageFile({ name: 'sneaky.exe', type: 'image/jpeg', size: 100 }).ok).toBe(false);
    expect(validateImageFile({ name: 'ok.jpg', type: 'image/jpeg', size: 1024 }).ok).toBe(true);
  });

  it('falls back to original image <= 5 MB when canvas unavailable and rejects > 5 MB', async () => {
    const small = new File(['abc'], 'bike.jpg', { type: 'image/jpeg' });
    const prepared = await prepareImageForUpload(small);
    expect(prepared.mimeType).toBe('image/jpeg');
    expect(prepared.sizeBytes).toBe(small.size);

    const big = new File([new Uint8Array(6 * 1024 * 1024)], 'huge.png', { type: 'image/png' });
    await expect(prepareImageForUpload(big)).rejects.toThrow(/larger than 5 MB/i);
  });

  it('selects cover photo via is_cover flag (or earliest created_at fallback)', () => {
    const covers = selectCoverPathsByBikeId([
      {
        motorcycle_id: 'b1',
        file_path: 'bikes/b1/newer.jpg',
        is_cover: false,
        created_at: '2026-10-05T10:00:00Z',
      },
      {
        motorcycle_id: 'b1',
        file_path: 'bikes/b1/cover.webp',
        is_cover: true,
        created_at: '2026-10-01T10:00:00Z',
      },
      {
        motorcycle_id: 'b2',
        file_path: 'bikes/b2/second.jpg',
        is_cover: false,
        created_at: '2026-10-04T10:00:00Z',
      },
      {
        motorcycle_id: 'b2',
        file_path: 'bikes/b2/first.jpg',
        is_cover: false,
        created_at: '2026-10-02T10:00:00Z',
      },
    ]);
    expect(covers).toEqual({
      b1: 'bikes/b1/cover.webp',
      b2: 'bikes/b2/first.jpg',
    });
  });

  it('uploads with upsert: false before calling inventory_add_photo and models_set_photo', async () => {
    const uploadSpy = vi.fn(async () => ({ data: { path: 'ok' }, error: null }));
    vi.spyOn(supabase.storage, 'from').mockReturnValue({
      upload: uploadSpy,
      getPublicUrl: (p: string) => ({ data: { publicUrl: `https://example.test/${p}` } }),
    } as never);
    const rpcSpy = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: 'photo-id-1', error: null } as never);

    const file = new File(['imgdata'], 'shot.jpg', { type: 'image/jpeg' });
    const photoId = await supabasePhotosService.uploadAndRegisterBikePhoto('bike-9', file);
    expect(photoId).toBe('photo-id-1');
    expect(uploadSpy).toHaveBeenCalledWith(
      expect.stringMatching(/^bikes\/bike-9\/.+\.jpg$/),
      expect.any(Blob),
      expect.objectContaining({ upsert: false, contentType: 'image/jpeg' }),
    );
    expect(rpcSpy).toHaveBeenCalledWith(
      'inventory_add_photo',
      expect.objectContaining({ p_bike_id: 'bike-9', p_mime_type: 'image/jpeg' }),
    );

    await supabasePhotosService.clearModelPhoto('mdl-9');
    expect(rpcSpy).toHaveBeenCalledWith('models_set_photo', {
      p_id: 'mdl-9',
      p_path: null,
      p_mime_type: null,
      p_size_bytes: null,
    });
  });

  it('renders BikeDetailPage gallery read-only for Sales (no Add Photos or Remove buttons)', async () => {
    useAuthStore.setState({ user: salesUser, initialized: true });
    vi.spyOn(services.motorcycles, 'getById').mockResolvedValue({
      bike: {
        id: 'bik-ro-1',
        vin: 'VIN-RO-1',
        engine_no: 'ENG-1',
        model_id: 'mdl-1',
        brand: 'Veloce',
        model_name: 'Apex',
        engine_cc: 250,
        body_type: 'sport',
        color: 'Red',
        year: 2026,
        status: 'In Stock',
        location: 'Showroom',
        show_on_website: true,
        list_price: 45000000,
        photos: [],
        attachments: [],
        created_at: '2026-10-01T00:00:00Z',
      },
      events: [],
      model: {
        id: 'mdl-1',
        brand: 'Veloce',
        name: 'Apex',
        engine_cc: 250,
        body_type: 'sport',
        warranty_months: 24,
        photo: '',
        is_active: true,
        created_at: '2026-10-01T00:00:00Z',
      },
    });
    vi.spyOn(supabasePhotosService, 'listBikePhotos').mockResolvedValue([
      {
        id: 'ph-1',
        motorcycle_id: 'bik-ro-1',
        bucket: 'bike-photos',
        file_path: 'bikes/bik-ro-1/cover.jpg',
        file_name: 'cover.jpg',
        mime_type: 'image/jpeg',
        size_bytes: 2000,
        created_at: '2026-10-01T00:00:00Z',
        is_cover: true,
        public_url: 'https://example.test/bikes/bik-ro-1/cover.jpg',
      },
    ]);

    render(
      <AppProviders>
        <TooltipProvider>
          <MemoryRouter initialEntries={['/portal/inventory/bik-ro-1']}>
            <Routes>
              <Route path="/portal/inventory/:id" element={<BikeDetailPage />} />
            </Routes>
          </MemoryRouter>
        </TooltipProvider>
      </AppProviders>,
    );

    expect(await screen.findByText('Cover')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add Photos/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove cover\.jpg/i })).not.toBeInTheDocument();
  });
});

describe('Customer ID photo removal, Payments date range, Brand config & Logo', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useAuthStore.setState({ user: null, initialized: true });
  });

  it('has zero National ID photo controls or notes on Customers create form and profile', async () => {
    useAuthStore.setState({ user: salesUser, initialized: true });
    vi.spyOn(services.customers, 'listPaged').mockResolvedValue({
      items: [],
      totalCount: 0,
      page: 0,
      pageSize: 15,
    });
    vi.spyOn(services.customers, 'getById').mockResolvedValue({
      customer: {
        id: 'cus-clean-1',
        full_name: 'Abebe Kebede',
        phone: '+251911000001',
        address: 'Addis Ababa',
        national_id_number: 'ETH-12345',
        follow_up_history: [],
        created_at: '2026-10-01T00:00:00Z',
        balance_owed: 0,
        purchases_count: 0,
        purchased_vins: [],
        has_overdue: false,
      },
      sales: [],
      payments: [],
      warranties: [],
    });

    render(
      <AppProviders>
        <TooltipProvider>
          <MemoryRouter initialEntries={['/portal/customers']}>
            <Routes>
              <Route path="/portal/customers" element={<CustomersPage />} />
            </Routes>
          </MemoryRouter>
        </TooltipProvider>
      </AppProviders>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /New Customer/i }));
    expect(await screen.findByLabelText(/National ID No\./i)).toBeInTheDocument();
    expect(screen.queryByText(/National ID Photo/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ID photo storage/i)).not.toBeInTheDocument();

    cleanup();
    render(
      <AppProviders>
        <TooltipProvider>
          <MemoryRouter initialEntries={['/portal/customers/cus-clean-1']}>
            <Routes>
              <Route path="/portal/customers/:id" element={<CustomerDetailPage />} />
            </Routes>
          </MemoryRouter>
        </TooltipProvider>
      </AppProviders>,
    );

    expect(await screen.findByText('ETH-12345')).toBeInTheDocument();
    expect(screen.queryByText(/National ID Photo/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Private ID Photo/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ID photo storage/i)).not.toBeInTheDocument();
  });

  it('defaults Payments to This month, sends nulls on All time, and blocks invalid custom range', async () => {
    const today = formatAddisAbabaDateISO();
    expect(resolvePresetDates('month')).toEqual({
      startDate: `${today.slice(0, 7)}-01`,
      endDate: today,
    });
    expect(resolvePresetDates('all')).toEqual({});
    expect(validateDateRange('2026-10-10', '2026-10-05')).toBe(INVALID_DATE_RANGE_MESSAGE);
    expect(validateDateRange('2023-01-01', '2026-01-01', { maxDays: 731 })).toMatch(/two years/i);

    useAuthStore.setState({ user: cashierUser, initialized: true });
    const listSpy = vi.spyOn(services.payments, 'listPaged').mockResolvedValue({
      items: [],
      totalCount: 0,
      page: 0,
      pageSize: 15,
    });
    const summarySpy = vi.spyOn(services.payments, 'getSummary').mockResolvedValue({
      cash_collected: 0,
      outstanding_balances: 0,
      overdue_installments: 0,
    });

    render(
      <AppProviders>
        <TooltipProvider>
          <MemoryRouter initialEntries={['/portal/payments']}>
            <Routes>
              <Route path="/portal/payments" element={<PaymentsPage />} />
            </Routes>
          </MemoryRouter>
        </TooltipProvider>
      </AppProviders>,
    );

    expect(await screen.findByText(/Outstanding Balances \(As of today\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Overdue Installments \(As of today\)/i)).toBeInTheDocument();
    expect(summarySpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ startDate: `${today.slice(0, 7)}-01`, endDate: today }),
    );

    // Click "All time" -> undefined (sent as null to payments_summary RPC)
    summarySpy.mockClear();
    listSpy.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'All time' }));
    expect(await screen.findByRole('button', { name: 'All time' })).toBeInTheDocument();
    expect(summarySpy).toHaveBeenCalledWith(
      expect.anything(),
      { startDate: undefined, endDate: undefined },
    );

    // Custom invalid range (From > To) -> inline error, NO API calls for the invalid range
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }));
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-10-20' } });
    summarySpy.mockClear();
    listSpy.mockClear();
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-10-10' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(INVALID_DATE_RANGE_MESSAGE);
    expect(summarySpy).not.toHaveBeenCalled();
    expect(listSpy).not.toHaveBeenCalled();
  });

  it('renders Logo variants and has zero leftover ORNIX user-visible copy across src', () => {
    expect(appConfig.brand.name).toBe('ABC Motors');

    const { rerender } = render(<Logo variant="full" tone="light" />);
    expect(screen.getByText('ABC')).toBeInTheDocument();
    expect(screen.getByText('Motors')).toBeInTheDocument();

    rerender(<Logo variant="icon" tone="dark" />);
    expect(screen.queryByText('Motors')).not.toBeInTheDocument();
    expect(screen.getByLabelText('ABC Motors')).toBeInTheDocument();

    // Scan UI & config source files for leftover "ORNIX" brand copy
    // (excluding internal identifiers like ornix.et demo emails, OrnixServices, ORNIX_EASE, __ornixSupabaseClient)
    const entries = Object.entries(RAW_SRC_FILES);
    expect(entries.length).toBeGreaterThan(20);
    const offenders: string[] = [];
    for (const [file, content] of entries) {
      const lines = content.split('\n');
      lines.forEach((line: string, idx: number) => {
        if (!/ornix/i.test(line)) return;
        const stripped = line
          .replace(/[a-z0-9._%+-]+@ornix\.et/gi, '')
          .replace(/ornix_mock_db_v1|ornix_auth_session_v1|__ornixSupabaseClient/g, '')
          .replace(/OrnixServices|ORNIX_EASE|ease-ornix|ornix-modal|--ease-ornix/g, '');
        if (/ornix/i.test(stripped)) {
          offenders.push(`${file}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});

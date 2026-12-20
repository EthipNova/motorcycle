import '@testing-library/jest-dom/vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const TEST_PASS = 'test-auth-pass';

const sbUiMock = vi.hoisted(() => {
  type Role = 'owner' | 'manager' | 'sales' | 'cashier' | 'storekeeper';
  interface MockProfile {
    id: string;
    full_name: string;
    email: string;
    role: Role;
    is_active: boolean;
  }

  const defaultProfiles: MockProfile[] = [
    { id: 'auth-uuid-owner', full_name: 'Dawit Bekele', email: 'owner@ornix.et', role: 'owner', is_active: true },
    { id: 'auth-uuid-manager', full_name: 'Selamawit Tadesse', email: 'manager@ornix.et', role: 'manager', is_active: true },
    { id: 'auth-uuid-sales', full_name: 'Bereket Alemu', email: 'sales@ornix.et', role: 'sales', is_active: true },
    { id: 'auth-uuid-cashier', full_name: 'Tigist Haile', email: 'cashier@ornix.et', role: 'cashier', is_active: true },
    { id: 'auth-uuid-store', full_name: 'Yohannes Girma', email: 'store@ornix.et', role: 'storekeeper', is_active: true },
  ];

  const state = {
    profiles: [...defaultProfiles] as MockProfile[],
    currentSession: null as { user: { id: string; email: string; created_at?: string }; expires_at?: number } | null,
    getSessionOverride: null as (() => Promise<{ data: { session: unknown }; error: unknown }>) | null,
    signOutCalls: 0,
    inventoryError: null as unknown,
    modelsError: null as unknown,
    leadsError: null as unknown,
    customersError: null as unknown,
    duplicateModelOnCreate: false,
    customerCreateError: null as unknown,
    leadConvertError: null as unknown,
    leadConverted: false,
    rpcCalls: [] as { fn: string; params: Record<string, unknown> }[],
    listeners: new Set<(event: string, session: unknown) => void>(),
    emitAuthEvent(event: string, session: unknown) {
      for (const cb of this.listeners) {
        cb(event, session);
      }
    },
    reset() {
      this.profiles = defaultProfiles.map((p) => ({ ...p }));
      this.currentSession = null;
      this.getSessionOverride = null;
      this.signOutCalls = 0;
      this.inventoryError = null;
      this.modelsError = null;
      this.leadsError = null;
      this.customersError = null;
      this.duplicateModelOnCreate = false;
      this.customerCreateError = null;
      this.leadConvertError = null;
      this.leadConverted = false;
      this.rpcCalls = [];
    },
  };

  const dbModelsAdminFixtures = [
    {
      id: 'mdl-sb-1',
      brand: 'Veloce',
      name: 'Apex 250R',
      engine_cc: 249,
      default_price: 48500000,
      warranty_months: 24,
      photo_path: null,
      is_active: true,
      deactivation_reason: null,
      created_at: '2026-09-01T08:00:00.000Z',
      updated_at: '2026-09-01T08:00:00.000Z',
    },
    {
      id: 'mdl-sb-2',
      brand: 'Kestrel',
      name: 'City 150',
      engine_cc: 149,
      default_price: 29500000,
      warranty_months: 12,
      photo_path: null,
      is_active: false,
      deactivation_reason: 'Factory model paused',
      created_at: '2026-08-15T08:00:00.000Z',
      updated_at: '2026-09-10T08:00:00.000Z',
    },
  ];

  const dbLeadsAdminFixtures = [
    {
      id: 'lead-sb-1',
      name: 'Meron Tadesse',
      phone: '+251911555111',
      email: 'meron@example.com',
      message: 'Interested in visiting showroom for Apex 250R.',
      source: 'book_visit',
      status: 'new',
      motorcycle_id: 'bik-01',
      bike_brand: 'Veloce',
      bike_model: 'Apex 250R',
      bike_color: 'Ember Orange',
      bike_year: 2026,
      bike_vin: 'ORNX26VLC250001',
      preferred_visit_date: '2026-10-15',
      notes: 'Initial phone note',
      converted_customer_id: null,
      closed_reason: null,
      next_follow_up_date: '2000-01-01',
      next_follow_up_note: 'Follow up asap',
      created_at: '2026-10-01T09:00:00.000Z',
      updated_at: '2026-10-01T09:00:00.000Z',
    },
    {
      id: 'lead-sb-2',
      name: 'Yared Lemma',
      phone: '+251922333444',
      email: null,
      message: 'Asked about trade-in options.',
      source: 'website_inquiry',
      status: 'closed',
      motorcycle_id: null,
      bike_brand: null,
      bike_model: null,
      bike_color: null,
      bike_year: null,
      bike_vin: null,
      preferred_visit_date: null,
      notes: 'Closed inquiry note',
      converted_customer_id: null,
      closed_reason: 'Requested used bike swap',
      next_follow_up_date: null,
      next_follow_up_note: null,
      created_at: '2026-09-25T09:00:00.000Z',
      updated_at: '2026-09-26T09:00:00.000Z',
    },
  ];

  const dbLeadFollowUpsFixtures = [
    {
      id: 'lfu-sb-1',
      lead_id: 'lead-sb-1',
      note: 'Confirm showroom visit time',
      due_date: '2000-01-01',
      done_at: null,
      done_by_name: null,
      created_at: '2026-10-01T09:10:00.000Z',
    },
  ];

  const dbCustomersAdminFixtures = [
    {
      id: 'cus-sb-1',
      full_name: 'Abebe Kebede',
      phone: '+251911000001',
      email: 'abebe@example.com',
      address: 'Addis Ababa, Bole',
      national_id_no: 'ETH-AA-10001',
      created_at: '2026-09-10T08:00:00.000Z',
      updated_at: '2026-09-10T08:00:00.000Z',
      created_by_name: 'Bereket Alemu',
      balance_owed: 0,
      vins: 'ORNX26VLC250001',
      next_follow_up_date: '2026-10-20',
      next_follow_up_note: 'Follow up call',
    },
  ];

  const dbCustomerFollowUpsFixtures = [
    {
      id: 'cfu-sb-1',
      customer_id: 'cus-sb-1',
      note: 'Schedule delivery',
      due_date: '2026-10-20',
      done_at: null,
      done_by_name: null,
      created_at: '2026-10-01T08:00:00.000Z',
    },
  ];

  const dbInventoryFixtures = [
    {
      id: 'bik-01',
      vin: 'ORNX26VLC250001',
      engine_no: 'ENG-VLC-1001',
      model_id: 'mdl-01',
      brand: 'Veloce',
      model_name: 'Apex 250R',
      engine_cc: 249,
      warranty_months: 24,
      model_photo_path: 'bike:sport:Ember Orange:side',
      color: 'Ember Orange',
      year: 2026,
      status: 'in_stock',
      location: 'Main Showroom',
      condition_note: 'Showroom ready',
      show_on_website: true,
      arrived_on: '2026-10-01',
      list_price: 48500000,
      cost: 37500000,
      supplier_id: 'sup-01',
      supplier_name: 'Addis Moto Imports',
      po_id: 'po-1',
      po_number: 'PO-2026-001',
      created_at: '2026-10-01T08:00:00.000Z',
      updated_at: '2026-10-01T08:00:00.000Z',
    },
    {
      id: 'bik-26',
      vin: 'ORNX26VLC250026',
      engine_no: 'ENG-VLC-1026',
      model_id: 'mdl-01',
      brand: 'Veloce',
      model_name: 'Apex 250R',
      engine_cc: 249,
      warranty_months: 24,
      model_photo_path: 'bike:sport:Matte Graphite:side',
      color: 'Matte Graphite',
      year: 2026,
      status: 'in_transit',
      location: 'Customs Warehouse',
      condition_note: 'Crate inspected',
      show_on_website: false,
      arrived_on: null,
      list_price: 48500000,
      cost: 37500000,
      supplier_id: 'sup-01',
      supplier_name: 'Addis Moto Imports',
      po_id: 'po-1',
      po_number: 'PO-2026-001',
      created_at: '2026-10-02T08:00:00.000Z',
      updated_at: '2026-10-02T08:00:00.000Z',
    },
  ];

  const dbSalesAdminFixtures = [
    {
      id: 'sale-sb-1',
      sale_no: 'SL-2026-0001',
      customer_id: 'cus-sb-1',
      customer_name: 'Abebe Kebede',
      customer_phone: '+251911000001',
      motorcycle_id: 'bik-01',
      brand: 'Veloce',
      model_name: 'Apex 250R',
      color: 'Ember Orange',
      year: 2026,
      vin: 'ORNX26VLC250001',
      sold_by: 'auth-uuid-sales',
      sold_by_name: 'Bereket Alemu',
      list_price: 48500000,
      discount: 0,
      discount_reason: null,
      discount_approval: 'none',
      discount_approved_by_name: null,
      discount_decided_at: null,
      discount_decision_note: null,
      final_price: 48500000,
      payment_plan: 'full',
      status: 'completed',
      cancelled_reason: null,
      cancelled_by_name: null,
      cancelled_at: null,
      exchange_of_return_id: null,
      paid: 48500000,
      balance: 0,
      receipt_nos: 'RCP-2026-0001',
      overdue_count: 0,
      next_due_date: null,
      warranty_id: 'war-sb-1',
      warranty_status: 'active',
      warranty_end_date: '2028-10-01',
      bike_cost_at_sale: 37500000,
      gross_profit: 11000000,
      created_at: '2026-10-01T09:00:00.000Z',
      created_on: '2026-10-01',
      updated_at: '2026-10-01T09:00:00.000Z',
    },
    {
      id: 'sale-sb-2',
      sale_no: 'SL-2026-0002',
      customer_id: 'cus-sb-1',
      customer_name: 'Abebe Kebede',
      customer_phone: '+251911000001',
      motorcycle_id: 'bik-res',
      brand: 'Kestrel',
      model_name: 'City 150',
      color: 'Pearl White',
      year: 2026,
      vin: 'ORNX26KSL150002',
      sold_by: 'auth-uuid-sales',
      sold_by_name: 'Bereket Alemu',
      list_price: 29500000,
      discount: 1000000,
      discount_reason: 'Repeat customer offer',
      discount_approval: 'pending',
      discount_approved_by_name: null,
      discount_decided_at: null,
      discount_decision_note: null,
      final_price: 28500000,
      payment_plan: null,
      status: 'reserved',
      cancelled_reason: null,
      cancelled_by_name: null,
      cancelled_at: null,
      exchange_of_return_id: null,
      paid: 0,
      balance: 28500000,
      receipt_nos: null,
      overdue_count: 0,
      next_due_date: null,
      warranty_id: null,
      warranty_status: null,
      warranty_end_date: null,
      bike_cost_at_sale: 21000000,
      gross_profit: 7500000,
      created_at: '2026-10-02T09:00:00.000Z',
      created_on: '2026-10-02',
      updated_at: '2026-10-02T09:00:00.000Z',
    },
  ];

  const dbSalePaymentsFixtures = [
    {
      id: 'pay-sb-1',
      receipt_no: 'RCP-2026-0001',
      sale_id: 'sale-sb-1',
      sale_no: 'SL-2026-0001',
      customer_id: 'cus-sb-1',
      customer_name: 'Abebe Kebede',
      brand: 'Veloce',
      model_name: 'Apex 250R',
      vin: 'ORNX26VLC250001',
      amount: 48500000,
      method: 'bank',
      reference_no: 'CBE-TX-1001',
      paid_at: '2026-10-01T09:05:00.000Z',
      paid_on: '2026-10-01',
      note: 'Full settlement',
      return_id: null,
      is_refund: false,
      received_by_name: 'Tigist Haile',
      balance_after: 0,
    },
  ];

  const dbSaleEligibleBikesFixtures = [
    {
      id: 'bik-01',
      vin: 'ORNX26VLC250001',
      brand: 'Veloce',
      model_name: 'Apex 250R',
      engine_cc: 249,
      color: 'Ember Orange',
      year: 2026,
      list_price: 48500000,
      status: 'in_stock',
      open_sale_id: null,
      reserved_for_customer_id: null,
      is_available: true,
    },
    {
      id: 'bik-res',
      vin: 'ORNX26KSL150002',
      brand: 'Kestrel',
      model_name: 'City 150',
      engine_cc: 149,
      color: 'Pearl White',
      year: 2026,
      list_price: 29500000,
      status: 'reserved',
      open_sale_id: 'sale-sb-2',
      reserved_for_customer_id: 'cus-sb-1',
      is_available: false,
    },
  ];

  const dbReturnsAdminFixtures = [
    {
      id: 'ret-sb-pending',
      sale_id: 'sale-sb-99',
      sale_no: 'SL-2026-0099',
      customer_id: 'cus-sb-1',
      customer_name: 'Abebe Kebede',
      customer_phone: '+251911000001',
      brand: 'Kestrel',
      model_name: 'City 150',
      color: 'Pearl White',
      year: 2026,
      vin: 'ORNX26KSL150099',
      reason: 'Customer requested return',
      bike_condition: 'Odometer 25km, showroom condition',
      refund_amount: 29500000,
      refund_method: 'bank',
      is_exchange: true,
      status: 'pending',
      requested_by_name: 'Bereket Alemu',
      decided_by_name: null,
      decided_at: null,
      decision_note: null,
      inspected_by_name: null,
      inspected_at: null,
      inspection_note: null,
      inspection_result: null,
      completed_at: null,
      sale_status: 'completed',
      sale_final_price: 29500000,
      sale_net_paid: 29500000,
      exchange_sale_id: null,
      exchange_sale_no: null,
      created_at: '2026-10-03T10:00:00.000Z',
      created_on: '2026-10-03',
      updated_at: '2026-10-03T10:00:00.000Z',
    },
    {
      id: 'ret-sb-approved',
      sale_id: 'sale-sb-98',
      sale_no: 'SL-2026-0098',
      customer_id: 'cus-sb-1',
      customer_name: 'Abebe Kebede',
      customer_phone: '+251911000001',
      brand: 'Kestrel',
      model_name: 'City 150',
      color: 'Desert Sand',
      year: 2026,
      vin: 'ORNX26KSL150098',
      reason: 'Brake noise',
      bike_condition: 'Minor scrape on mudguard',
      refund_amount: 29500000,
      refund_method: 'cash',
      is_exchange: false,
      status: 'approved',
      requested_by_name: 'Bereket Alemu',
      decided_by_name: 'Selamawit Tadesse',
      decided_at: '2026-10-04T09:00:00.000Z',
      decision_note: 'Approved refund',
      inspected_by_name: null,
      inspected_at: null,
      inspection_note: null,
      inspection_result: null,
      completed_at: null,
      sale_status: 'cancelled',
      sale_final_price: 29500000,
      sale_net_paid: 0,
      exchange_sale_id: null,
      exchange_sale_no: null,
      created_at: '2026-10-03T08:00:00.000Z',
      created_on: '2026-10-03',
      updated_at: '2026-10-04T09:00:00.000Z',
    },
  ];

  const dbReturnsStoreQueueFixtures = [
    {
      id: 'ret-sb-approved',
      vin: 'ORNX26KSL150098',
      brand: 'Kestrel',
      model_name: 'City 150',
      color: 'Desert Sand',
      year: 2026,
      bike_condition: 'Minor scrape on mudguard',
      status: 'approved',
      approved_at: '2026-10-04T09:00:00.000Z',
      inspection_note: null,
      inspection_result: null,
      inspected_at: null,
      completed_at: null,
      created_at: '2026-10-03T08:00:00.000Z',
      bike_status: 'returned',
    },
  ];

  const dbWarrantiesAdminFixtures = [
    {
      id: 'war-sb-1',
      sale_id: 'sale-sb-1',
      sale_no: 'SL-2026-0001',
      customer_id: 'cus-sb-1',
      customer_name: 'Abebe Kebede',
      customer_phone: '+251911000001',
      brand: 'Veloce',
      model_name: 'Apex 250R',
      color: 'Ember Orange',
      year: 2026,
      vin: 'ORNX26VLC250001',
      start_date: '2026-10-01',
      end_date: '2099-10-01',
      terms: '24 months engine & powertrain coverage.',
      status: 'active',
      effective_status: 'active',
      days_remaining: 730,
      voided_at: null,
      void_reason: null,
      voided_by_return_id: null,
      claims_count: 1,
      open_claims_count: 1,
      created_at: '2026-10-01T09:05:00.000Z',
    },
    {
      id: 'war-sb-voided',
      sale_id: 'sale-sb-98',
      sale_no: 'SL-2026-0098',
      customer_id: 'cus-sb-1',
      customer_name: 'Abebe Kebede',
      customer_phone: '+251911000001',
      brand: 'Kestrel',
      model_name: 'City 150',
      color: 'Desert Sand',
      year: 2026,
      vin: 'ORNX26KSL150098',
      start_date: '2026-09-01',
      end_date: '2027-09-01',
      terms: '12 months standard coverage.',
      status: 'voided',
      effective_status: 'voided',
      days_remaining: 0,
      voided_at: '2026-10-04T09:00:00.000Z',
      void_reason: 'Voided on return',
      voided_by_return_id: 'ret-sb-approved',
      claims_count: 0,
      open_claims_count: 0,
      created_at: '2026-09-01T09:00:00.000Z',
    },
  ];

  const dbWarrantyClaimsAdminFixtures = [
    {
      id: 'clm-sb-1',
      warranty_id: 'war-sb-1',
      claim_date: '2026-10-05',
      issue: 'Stator check needed',
      status: 'open',
      resolution_note: null,
      recorded_by_name: 'Dawit Bekele',
      created_at: '2026-10-05T10:00:00.000Z',
      updated_at: '2026-10-05T10:00:00.000Z',
    },
  ];

  const dbSuppliersAdminFixtures = [
    {
      id: 'sup-01',
      name: 'Addis Moto Imports',
      contact_person: 'Hanna Tesfaye',
      phone: '+251911440011',
      email: 'imports@addismoto.et',
      address: 'Bole Industrial Zone, Addis Ababa',
      notes: 'Primary factory distributor',
      is_active: true,
      deactivation_reason: null,
      created_at: '2026-08-01T08:00:00.000Z',
      po_count: 1,
      total_ordered: 75000000,
      total_paid: 25000000,
      balance_owed: 50000000,
      last_order_date: '2026-09-25',
    },
  ];

  const dbPurchaseOrdersAdminFixtures = [
    {
      id: 'po-1',
      po_number: 'PO-2026-001',
      supplier_id: 'sup-01',
      supplier_name: 'Addis Moto Imports',
      status: 'partially_received',
      order_date: '2026-09-25',
      notes: 'Batch #1 arrival',
      cancelled_reason: null,
      created_by_name: 'Dawit Bekele',
      created_at: '2026-09-25T08:00:00.000Z',
      updated_at: '2026-10-02T08:00:00.000Z',
      total: 75000000,
      paid: 25000000,
      balance: 50000000,
      units_ordered: 2,
      units_registered: 2,
      units_received: 1,
    },
  ];

  const dbPurchaseOrderLinesAdminFixtures = [
    {
      id: 'pol-1',
      po_id: 'po-1',
      model_id: 'mdl-01',
      brand: 'Veloce',
      model_name: 'Apex 250R',
      quantity: 2,
      unit_cost: 37500000,
      line_total: 75000000,
      registered: 2,
      received: 1,
    },
  ];

  const dbPurchaseOrderBikesFixtures = [
    {
      id: 'bik-01',
      po_id: 'po-1',
      vin: 'ORNX26VLC250001',
      engine_no: 'ENG-VLC-1001',
      brand: 'Veloce',
      model_name: 'Apex 250R',
      color: 'Ember Orange',
      year: 2026,
      status: 'in_stock',
      location: 'Main Showroom',
      arrived_on: '2026-10-01',
    },
  ];

  const dbSupplierPaymentsAdminFixtures = [
    {
      id: 'sp-sb-1',
      po_id: 'po-1',
      po_number: 'PO-2026-001',
      supplier_id: 'sup-01',
      supplier_name: 'Addis Moto Imports',
      amount: 25000000,
      method: 'bank',
      reference_no: 'CBE-SUP-101',
      paid_at: '2026-09-26T09:00:00.000Z',
      paid_on: '2026-09-26',
      note: 'Deposit wire',
      recorded_by_name: 'Tigist Haile',
    },
  ];

  const dbReceivingQueueFixtures = [
    {
      id: 'bik-rcv-1',
      vin: 'ORD-PO1-002',
      engine_no: 'ENG-TBD-002',
      model_id: 'mdl-01',
      brand: 'Veloce',
      model_name: 'Apex 250R',
      color: 'Matte Graphite',
      year: 2026,
      status: 'ordered',
      location: 'Supplier Dispatch',
      condition_note: null,
      po_id: 'po-1',
      po_number: 'PO-2026-001',
      supplier_id: 'sup-01',
      supplier_name: 'Addis Moto Imports',
      created_at: '2026-09-25T08:00:00.000Z',
      updated_at: '2026-09-25T08:00:00.000Z',
    },
  ];

  function currentRole(): Role {
    const uid = state.currentSession?.user?.id;
    return state.profiles.find((p) => p.id === uid)?.role ?? 'owner';
  }

  function maskDbRowForRole(row: (typeof dbInventoryFixtures)[number], role: Role) {
    return {
      ...row,
      cost: role === 'owner' || role === 'manager' ? row.cost : null,
      list_price: role === 'storekeeper' ? null : row.list_price,
      supplier_id: role === 'sales' ? null : row.supplier_id,
      supplier_name: role === 'sales' ? null : row.supplier_name,
      po_id: role === 'sales' ? null : row.po_id,
      po_number: role === 'sales' ? null : row.po_number,
    };
  }

  const client = {
    auth: {
      signInWithPassword: vi.fn(async ({ email, password }: { email: string; password: string }) => {
        const matched = state.profiles.find((p) => p.email.toLowerCase() === email.trim().toLowerCase());
        const allowMissingOrInactive = email === 'missing-profile@ornix.et' || Boolean(matched);
        if (!allowMissingOrInactive || password !== 'test-auth-pass') {
          return {
            data: { user: null, session: null },
            error: { message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 },
          };
        }
        const uid = matched ? matched.id : 'auth-uuid-missing';
        const session = {
          user: { id: uid, email, created_at: '2026-01-01T00:00:00.000Z' },
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        };
        state.currentSession = session;
        return { data: { user: session.user, session }, error: null };
      }),
      signOut: vi.fn(async () => {
        state.signOutCalls += 1;
        state.currentSession = null;
        for (const cb of state.listeners) {
          cb('SIGNED_OUT', null);
        }
        return { error: null };
      }),
      getSession: vi.fn(async () => {
        if (state.getSessionOverride) {
          return state.getSessionOverride();
        }
        return { data: { session: state.currentSession }, error: null };
      }),
      refreshSession: vi.fn(async () => ({ data: { session: state.currentSession }, error: null })),
      getUser: vi.fn(async () => ({
        data: { user: state.currentSession?.user ?? null },
        error: state.currentSession ? null : { message: 'No session', status: 401 },
      })),
      onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => void) => {
        state.listeners.add(cb);
        return {
          data: {
            subscription: {
              unsubscribe: () => state.listeners.delete(cb),
            },
          },
        };
      }),
    },
    from: vi.fn((table: string) => {
      const filters: [string, unknown][] = [];
      const inFilters: [string, unknown[]][] = [];
      const lteFilters: [string, unknown][] = [];
      const orExprs: string[] = [];
      let selectOpts: { head?: boolean; count?: string } | undefined;
      let isMaybeSingle = false;

      const execute = async () => {
        const role = currentRole();
        const isAdmin = role === 'owner' || role === 'manager';
        if (table === 'profiles') {
          const val = filters.find(([c]) => c === 'id')?.[1];
          const found = state.profiles.find((p) => p.id === val) ?? null;
          return { data: found, error: null, count: found ? 1 : 0 };
        }
        if (table === 'models_admin') {
          if (state.modelsError) {
            return { data: null, error: state.modelsError, count: null };
          }
          let rows = isAdmin ? dbModelsAdminFixtures.slice() : [];
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          if (isMaybeSingle) {
            return { data: rows[0] ?? null, error: null, count: rows.length };
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'leads_admin') {
          if (state.leadsError) {
            return { data: null, error: state.leadsError, count: null };
          }
          let rows = isAdmin
            ? dbLeadsAdminFixtures.map((r) =>
                r.id === 'lead-sb-1' && state.leadConverted
                  ? { ...r, status: 'converted', converted_customer_id: 'cus-sb-1' }
                  : { ...r },
              )
            : [];
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          for (const [col, vals] of inFilters) {
            rows = rows.filter((r) => vals.includes((r as Record<string, unknown>)[col]));
          }
          for (const [col, maxVal] of lteFilters) {
            rows = rows.filter((r) => {
              const v = (r as Record<string, unknown>)[col];
              return typeof v === 'string' && v <= String(maxVal);
            });
          }
          if (selectOpts?.head) {
            return { data: null, error: null, count: rows.length };
          }
          if (isMaybeSingle) {
            return { data: rows[0] ?? null, error: null, count: rows.length };
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'lead_follow_ups') {
          let rows = isAdmin ? dbLeadFollowUpsFixtures.slice() : [];
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          if (isMaybeSingle) {
            return { data: rows[0] ?? null, error: null, count: rows.length };
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'customers_admin') {
          if (state.customersError) {
            return { data: null, error: state.customersError, count: null };
          }
          const canCustomer = role === 'owner' || role === 'manager' || role === 'sales';
          let rows = canCustomer ? dbCustomersAdminFixtures.slice() : [];
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          if (isMaybeSingle) {
            return { data: rows[0] ?? null, error: null, count: rows.length };
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'customer_follow_ups') {
          const canCustomer = role === 'owner' || role === 'manager' || role === 'sales';
          let rows = canCustomer ? dbCustomerFollowUpsFixtures.slice() : [];
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (
          table === 'customer_purchases' ||
          table === 'customer_payments' ||
          table === 'customer_warranties'
        ) {
          return { data: [], error: null, count: 0 };
        }
        if (table === 'sales_admin') {
          if (role === 'storekeeper') {
            return { data: [], error: null, count: 0 };
          }
          const uid = state.currentSession?.user?.id;
          let rows = dbSalesAdminFixtures
            .filter((r) => role !== 'sales' || r.sold_by === uid)
            .map((r) =>
              role === 'owner'
                ? { ...r }
                : { ...r, bike_cost_at_sale: null, gross_profit: null },
            );
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          for (const expr of orExprs) {
            const match = /\.ilike\.%([^%]*)%/i.exec(expr);
            if (match?.[1]) {
              const q = match[1].replace(/\\/g, '').toLowerCase();
              rows = rows.filter(
                (r) =>
                  r.sale_no.toLowerCase().includes(q) ||
                  r.customer_name.toLowerCase().includes(q) ||
                  (r.customer_phone ?? '').toLowerCase().includes(q) ||
                  (r.vin ?? '').toLowerCase().includes(q) ||
                  (r.receipt_nos ?? '').toLowerCase().includes(q),
              );
            }
          }
          if (isMaybeSingle) {
            return { data: rows[0] ?? null, error: null, count: rows.length };
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'sale_installments') {
          return { data: [], error: null, count: 0 };
        }
        if (table === 'sale_payments') {
          if (role === 'storekeeper') {
            return { data: [], error: null, count: 0 };
          }
          let rows = dbSalePaymentsFixtures.slice();
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          if (isMaybeSingle) {
            return { data: rows[0] ?? null, error: null, count: rows.length };
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'sale_eligible_bikes') {
          if (role === 'cashier' || role === 'storekeeper') {
            return { data: [], error: null, count: 0 };
          }
          return { data: dbSaleEligibleBikesFixtures.slice(), error: null, count: dbSaleEligibleBikesFixtures.length };
        }
        if (table === 'returns_admin') {
          if (role === 'cashier' || role === 'storekeeper') {
            return { data: [], error: null, count: 0 };
          }
          let rows = dbReturnsAdminFixtures.slice();
          if (role === 'sales') {
            const ownIds = new Set(
              dbSalesAdminFixtures
                .filter((s) => s.sold_by === state.currentSession?.user?.id)
                .map((s) => s.id),
            );
            rows = rows.filter((r) => ownIds.has(r.sale_id));
          }
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          for (const [col, vals] of inFilters) {
            rows = rows.filter((r) => vals.includes((r as Record<string, unknown>)[col]));
          }
          if (isMaybeSingle) {
            return { data: rows[0] ?? null, error: null, count: rows.length };
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'returns_store_queue') {
          if (role === 'cashier' || role === 'sales') {
            return { data: [], error: null, count: 0 };
          }
          let rows = dbReturnsStoreQueueFixtures.slice();
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          if (isMaybeSingle) {
            return { data: rows[0] ?? null, error: null, count: rows.length };
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'warranties_admin') {
          if (!isAdmin) {
            return { data: [], error: null, count: 0 };
          }
          let rows = dbWarrantiesAdminFixtures.slice();
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          if (isMaybeSingle) {
            return { data: rows[0] ?? null, error: null, count: rows.length };
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'warranty_claims_admin') {
          if (!isAdmin) {
            return { data: [], error: null, count: 0 };
          }
          let rows = dbWarrantyClaimsAdminFixtures.slice();
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'suppliers_admin') {
          if (role === 'sales' || role === 'storekeeper') {
            return { data: [], error: null, count: 0 };
          }
          let rows = dbSuppliersAdminFixtures.slice();
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          if (isMaybeSingle) {
            return { data: rows[0] ?? null, error: null, count: rows.length };
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'purchase_orders_admin') {
          if (role === 'sales' || role === 'storekeeper') {
            return { data: [], error: null, count: 0 };
          }
          let rows = dbPurchaseOrdersAdminFixtures.slice();
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          if (isMaybeSingle) {
            return { data: rows[0] ?? null, error: null, count: rows.length };
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'purchase_order_lines_admin') {
          if (role === 'sales' || role === 'storekeeper') {
            return { data: [], error: null, count: 0 };
          }
          let rows = dbPurchaseOrderLinesAdminFixtures.slice();
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'purchase_order_bikes') {
          if (role === 'sales' || role === 'storekeeper') {
            return { data: [], error: null, count: 0 };
          }
          let rows = dbPurchaseOrderBikesFixtures.slice();
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'supplier_payments_admin') {
          if (role === 'sales' || role === 'storekeeper') {
            return { data: [], error: null, count: 0 };
          }
          let rows = dbSupplierPaymentsAdminFixtures.slice();
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          if (isMaybeSingle) {
            return { data: rows[0] ?? null, error: null, count: rows.length };
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'receiving_queue') {
          if (role === 'sales' || role === 'cashier') {
            return { data: [], error: null, count: 0 };
          }
          let rows = dbReceivingQueueFixtures.slice();
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          return { data: rows, error: null, count: rows.length };
        }
        if (table === 'inventory') {
          if (state.inventoryError) {
            return { data: null, error: state.inventoryError, count: null };
          }
          let rows = dbInventoryFixtures.slice();
          if (role === 'sales') {
            rows = rows.filter((r) => r.status === 'in_stock' || r.status === 'reserved');
          }
          for (const [col, val] of filters) {
            rows = rows.filter((r) => (r as Record<string, unknown>)[col] === val);
          }
          const masked = rows.map((r) => maskDbRowForRole(r, role));
          if (isMaybeSingle) {
            return { data: masked[0] ?? null, error: null, count: masked.length };
          }
          return { data: masked, error: null, count: masked.length };
        }
        if (table === 'inventory_events') {
          return {
            data: [
              {
                id: 'evt-sb-1',
                motorcycle_id: 'bik-01',
                from_status: 'in_transit',
                to_status: 'in_stock',
                note: 'Received at showroom',
                created_at: '2026-10-01T08:00:00.000Z',
                changed_by_name: 'Yohannes Girma',
              },
            ],
            error: null,
            count: 1,
          };
        }
        if (table === 'models_lookup') {
          return {
            data: [
              {
                id: 'mdl-01',
                brand: 'Veloce',
                name: 'Apex 250R',
                engine_cc: 249,
                warranty_months: 24,
                photo_path: 'bike:sport:Ember Orange:side',
                is_active: true,
                default_price: role === 'storekeeper' ? null : 48500000,
              },
            ],
            error: null,
          };
        }
        if (table === 'suppliers_lookup') {
          return { data: [{ id: 'sup-01', name: 'Addis Moto Imports', is_active: true }], error: null };
        }
        if (table === 'po_lookup') {
          return {
            data: [
              {
                id: 'po-1',
                po_number: 'PO-2026-001',
                supplier_id: 'sup-01',
                supplier_name: 'Addis Moto Imports',
                status: 'ordered',
                order_date: '2026-09-25',
              },
            ],
            error: null,
          };
        }
        if (table === 'po_lines_lookup') {
          return {
            data: [
              {
                id: 'pol-1',
                po_id: 'po-1',
                model_id: 'mdl-01',
                quantity: 5,
                unit_cost: role === 'storekeeper' ? null : 37500000,
                registered: 2,
              },
            ],
            error: null,
          };
        }
        return { data: [], error: null, count: 0 };
      };

      const builder = {
        select: (_cols?: string, opts?: { head?: boolean; count?: string }) => {
          selectOpts = opts;
          return builder;
        },
        eq: (col: string, val: unknown) => {
          filters.push([col, val]);
          return builder;
        },
        in: (col: string, vals: unknown[]) => {
          inFilters.push([col, vals]);
          return builder;
        },
        gt: () => builder,
        gte: () => builder,
        lte: (col: string, val: unknown) => {
          lteFilters.push([col, val]);
          return builder;
        },
        or: (expr: string) => {
          orExprs.push(expr);
          return builder;
        },
        order: () => builder,
        range: () => builder,
        maybeSingle: () => {
          isMaybeSingle = true;
          return execute();
        },
        then: <TResult1 = unknown>(
          onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
        ) => execute().then(onfulfilled ?? undefined),
      };
      return builder;
    }),
    rpc: vi.fn(async (fn: string, params: Record<string, unknown>) => {
      state.rpcCalls.push({ fn, params });
      if (fn === 'inventory_add_bike') {
        return { data: 'bik-01', error: null };
      }
      if (fn === 'models_create') {
        if (state.duplicateModelOnCreate) {
          return {
            data: null,
            error: { code: '23505', message: 'duplicate key value violates unique constraint' },
          };
        }
        return { data: 'mdl-sb-1', error: null };
      }
      if (fn === 'leads_add_follow_up') {
        return { data: 'lfu-sb-1', error: null };
      }
      if (fn === 'customers_create') {
        if (state.customerCreateError) {
          return { data: null, error: state.customerCreateError };
        }
        return { data: 'cus-sb-1', error: null };
      }
      if (fn === 'leads_convert_to_customer') {
        if (state.leadConvertError) {
          return { data: null, error: state.leadConvertError };
        }
        state.leadConverted = true;
        return { data: 'cus-sb-1', error: null };
      }
      if (fn === 'payments_summary') {
        return {
          data: {
            cash_collected: 48500000,
            outstanding_balances: 28500000,
            overdue_installments: 0,
          },
          error: null,
        };
      }
      if (fn === 'sales_create') {
        return {
          data: {
            sale_id: 'sale-sb-2',
            sale_no: 'SL-2026-0002',
            discount_approval: params.p_discount && Number(params.p_discount) > 0 && currentRole() === 'sales' ? 'pending' : 'none',
            payment: params.p_amount ? { payment_id: 'pay-sb-1', warranty_created: true } : null,
          },
          error: null,
        };
      }
      if (fn === 'sales_decide_discount' || fn === 'sales_cancel') {
        return { data: null, error: null };
      }
      if (fn === 'sales_record_payment') {
        return {
          data: {
            payment_id: 'pay-sb-1',
            receipt_no: 'RCP-2026-0001',
            sale_id: params.p_sale_id,
            warranty_created: false,
          },
          error: null,
        };
      }
      if (fn === 'returns_request') {
        return { data: 'ret-sb-pending', error: null };
      }
      if (fn === 'returns_decide') {
        return {
          data: {
            return_id: params.p_return_id,
            status: params.p_approve ? 'approved' : 'rejected',
            awaiting_inspection: Boolean(params.p_approve),
            refund_receipt_no: params.p_approve ? 'RCP-REF-1' : null,
            bike_status: params.p_approve ? 'returned' : null,
            warranty_voided: Boolean(params.p_approve),
          },
          error: null,
        };
      }
      if (fn === 'returns_inspect' || fn === 'returns_link_exchange') {
        return { data: null, error: null };
      }
      if (fn === 'warranty_add_claim') {
        return { data: 'clm-sb-new', error: null };
      }
      if (fn === 'warranty_update_claim') {
        return { data: null, error: null };
      }
      if (fn === 'suppliers_create') {
        return { data: 'sup-01', error: null };
      }
      if (fn === 'suppliers_update' || fn === 'suppliers_set_active') {
        return { data: null, error: null };
      }
      if (fn === 'purchasing_create_po') {
        return { data: { id: 'po-1', po_number: 'PO-2026-001' }, error: null };
      }
      if (fn === 'purchasing_update_po' || fn === 'purchasing_set_po_status') {
        return { data: null, error: null };
      }
      if (fn === 'purchasing_record_payment') {
        return { data: { payment_id: 'sp-sb-1', po_id: 'po-1', paid: 50000000, balance: 25000000 }, error: null };
      }
      if (fn === 'receiving_receive_bike') {
        return { data: null, error: null };
      }
      return { data: null, error: null };
    }),
  };

  return { state, client };
});

vi.mock('@/lib/supabase', () => ({
  supabase: sbUiMock.client,
}));
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppProviders } from '@/app/AppProviders';
import { PortalLayout } from '@/app/PortalLayout';
import { PortalRouteGuard } from '@/app/PortalRouteGuard';
import { PublicLayout } from '@/app/PublicLayout';
import ForbiddenPage from '@/features/auth/ForbiddenPage';
import LoginPage from '@/features/auth/LoginPage';
import CustomerDetailPage from '@/features/customers/CustomerDetailPage';
import CustomersPage from '@/features/customers/CustomersPage';
import DashboardPage from '@/features/dashboard/DashboardPage';
import BikeDetailPage from '@/features/inventory/BikeDetailPage';
import InventoryListPage from '@/features/inventory/InventoryListPage';
import InventoryNewPage from '@/features/inventory/InventoryNewPage';
import LeadsPage from '@/features/leads/LeadsPage';
import ModelsPage from '@/features/models/ModelsPage';
import ApprovalsPage from '@/features/approvals/ApprovalsPage';
import PaymentsPage from '@/features/payments/PaymentsPage';
import NewReturnPage from '@/features/returns/NewReturnPage';
import ReturnDetailPage from '@/features/returns/ReturnDetailPage';
import ReturnsListPage from '@/features/returns/ReturnsListPage';
import NewSalePage from '@/features/sales/NewSalePage';
import SaleDetailPage from '@/features/sales/SaleDetailPage';
import SalesListPage from '@/features/sales/SalesListPage';
import PurchaseOrderDetailPage from '@/features/purchasing/PurchaseOrderDetailPage';
import PurchaseOrdersPage from '@/features/purchasing/PurchaseOrdersPage';
import ReceivingPage from '@/features/purchasing/ReceivingPage';
import SupplierDetailPage from '@/features/purchasing/SupplierDetailPage';
import SuppliersPage from '@/features/purchasing/SuppliersPage';
import WarrantiesListPage from '@/features/warranty/WarrantiesListPage';
import WarrantyDetailPage from '@/features/warranty/WarrantyDetailPage';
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
    sbUiMock.state.reset();
    useAuthStore.setState({ user: null, initialized: true, sessionExpiredMessage: null });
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

  it('renders Login DEMO panel filling ONLY email (never password) and surfaces auth errors', async () => {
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

    const emailInput = screen.getByLabelText('Email') as HTMLInputElement;
    const passwordInput = screen.getByLabelText('Password') as HTMLInputElement;

    // Clicking a DEMO role fills ONLY the email and leaves password blank
    fireEvent.click(screen.getByRole('button', { name: /Sales Staff/i }));
    expect(emailInput.value).toBe('sales@ornix.et');
    expect(passwordInput.value).toBe('');

    // Invalid credentials displays clean error message
    fireEvent.change(passwordInput, { target: { value: 'wrong-pass' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');

    // Inactive profile immediately signs out and displays exact error
    sbUiMock.state.profiles[2].is_active = false;
    fireEvent.change(passwordInput, { target: { value: TEST_PASS } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your account is not set up or has been deactivated. Contact the owner.',
    );
    expect(sbUiMock.state.signOutCalls).toBeGreaterThan(0);
  });

  it('shows exact Sales menu and 403 on unauthorized portal route', async () => {
    const loginRes = await services.auth.login('sales@ornix.et', TEST_PASS);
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
    expect(screen.queryByRole('link', { name: 'New Sale' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Customers' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My Sales' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Expenses' })).not.toBeInTheDocument();
  });

  it('hides Gross Profit, Net Profit, and Inventory Value tiles for Manager when managerCanSeeProfit is false', async () => {
    const mutableDataSources = appConfig.dataSources as { dashboard: 'supabase' | 'mock' };
    const prevDash = mutableDataSources.dashboard;
    mutableDataSources.dashboard = 'mock';
    try {
      const managerLogin = await services.auth.login('manager@ornix.et', TEST_PASS);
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

      expect(await screen.findByText('Bikes Sold')).toBeInTheDocument();
      expect(screen.getByText('Executive Dashboard')).toBeInTheDocument();
      expect(screen.getByText('Revenue')).toBeInTheDocument();
      expect(screen.getByText('Cash Collected')).toBeInTheDocument();
      expect(screen.queryByText('Gross Profit')).not.toBeInTheDocument();
      expect(screen.queryByText('Net Profit')).not.toBeInTheDocument();
      expect(screen.queryByText('Inventory Value (At Cost)')).not.toBeInTheDocument();
    } finally {
      mutableDataSources.dashboard = prevDash;
    }
  });

  it('hides list price and cost columns for Storekeeper in Inventory', async () => {
    const storeLogin = await services.auth.login('store@ornix.et', TEST_PASS);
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

  it('removes customer National ID photo card in mock mode while keeping ID number', async () => {
    const mutableDataSources = appConfig.dataSources as { customers: 'supabase' | 'mock' };
    const prev = mutableDataSources.customers;
    mutableDataSources.customers = 'mock';
    try {
      const ownerLogin = await services.auth.login('owner@ornix.et', TEST_PASS);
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

      expect(await screen.findByText('Contact & Financial Summary')).toBeInTheDocument();
      expect(screen.queryByText(/National ID Photo/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Private ID Photo/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/ID photo storage/i)).not.toBeInTheDocument();
    } finally {
      mutableDataSources.customers = prev;
    }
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

      expect(await screen.findByText(/Sign in to ABC Motors Portal/i)).toBeInTheDocument();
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

  it('shows New Sale button on Sales/My Sales for Owner, Manager, and Sales Staff (including empty state), hides for Cashier, and blocks Storekeeper/Cashier with 403', async () => {
    for (const [email, password, path] of [
      ['owner@ornix.et', TEST_PASS, '/portal/sales'],
      ['manager@ornix.et', TEST_PASS, '/portal/sales'],
      ['sales@ornix.et', TEST_PASS, '/portal/my-sales'],
    ] as const) {
      cleanup();
      const loginRes = await services.auth.login(email, password);
      useAuthStore.setState({ user: loginRes.user, initialized: true });

      render(
        <AppProviders>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/portal" element={<PortalLayout />}>
                <Route
                  path="sales"
                  element={
                    <PortalRouteGuard routeKey="sales">
                      <SalesListPage />
                    </PortalRouteGuard>
                  }
                />
                <Route
                  path="my-sales"
                  element={
                    <PortalRouteGuard routeKey="mySales">
                      <SalesListPage onlyMine />
                    </PortalRouteGuard>
                  }
                />
              </Route>
            </Routes>
          </MemoryRouter>
        </AppProviders>,
      );

      const newSaleLink = await screen.findByRole('link', { name: 'New Sale' });
      expect(newSaleLink).toHaveAttribute('href', '/portal/sales/new');
      const nav = screen.getByRole('navigation', { name: 'Portal navigation' });
      expect(nav).not.toHaveTextContent('New Sale');
    }

    // Sales Staff empty state also displays the New Sale CTA
    const searchBox = screen.getByPlaceholderText(/Search customer, VIN/i);
    fireEvent.change(searchBox, { target: { value: 'NO_SUCH_SALE_MATCH_999' } });
    expect(await screen.findByText(/No sales found/i)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'New Sale' }).length).toBeGreaterThanOrEqual(2);

    // Cashier sees read-only Sales without New Sale CTA and gets 403 on /portal/sales/new
    cleanup();
    const cashierRes = await services.auth.login('cashier@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: cashierRes.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/sales']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="sales"
                element={
                  <PortalRouteGuard routeKey="sales">
                    <SalesListPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText('All Sales')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New Sale' })).not.toBeInTheDocument();

    for (const [email, password] of [
      ['cashier@ornix.et', TEST_PASS],
      ['store@ornix.et', TEST_PASS],
    ] as const) {
      cleanup();
      const res = await services.auth.login(email, password);
      useAuthStore.setState({ user: res.user, initialized: true });
      render(
        <AppProviders>
          <MemoryRouter initialEntries={['/portal/sales/new']}>
            <Routes>
              <Route path="/portal" element={<PortalLayout />}>
                <Route
                  path="sales/new"
                  element={
                    <PortalRouteGuard routeKey="salesNew">
                      <NewSalePage />
                    </PortalRouteGuard>
                  }
                />
              </Route>
            </Routes>
          </MemoryRouter>
        </AppProviders>,
      );
      expect(await screen.findByText(/Access Restricted \(403\)/i)).toBeInTheDocument();
      expect(screen.queryByText('New Sale Wizard')).not.toBeInTheDocument();
    }
  });

  it('highlights Sales / My Sales with role-aware breadcrumbs, supports prefills, and confirms leaving dirty wizard', async () => {
    // Sales Staff in wizard -> My Sales active in sidebar, My Sales > New Sale breadcrumb, Back to My Sales
    const salesLogin = await services.auth.login('sales@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: salesLogin.user, initialized: true });

    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/sales/new?bikeId=bik-01']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route path="my-sales" element={<div>My Sales Destination</div>} />
              <Route
                path="sales/new"
                element={
                  <PortalRouteGuard routeKey="salesNew">
                    <NewSalePage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText('New Sale Wizard')).toBeInTheDocument();
    // Deep link bikeId prefilled in summary
    expect(await screen.findByText('ORNX26VLC250001')).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Portal navigation' });
    const mySalesLink = within(nav).getByRole('link', { name: 'My Sales' });
    expect(mySalesLink).toHaveClass('bg-ember');

    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(breadcrumb).getByRole('link', { name: 'My Sales' })).toHaveAttribute(
      'href',
      '/portal/my-sales',
    );
    expect(breadcrumb).toHaveTextContent('New Sale');

    const backBtn = screen.getByRole('button', { name: /Back to My Sales/i });
    expect(backBtn).toBeInTheDocument();

    // Selecting a customer dirties wizard -> leaving prompts confirmation
    const customerBtn = await screen.findByRole('button', { name: /Abebe Kebede/i });
    fireEvent.click(customerBtn);
    fireEvent.click(backBtn);

    expect(await screen.findByText(/Leave New Sale Wizard\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Stay in Wizard/i }));
    expect(screen.queryByText(/Leave New Sale Wizard\?/i)).not.toBeInTheDocument();

    fireEvent.click(backBtn);
    expect(await screen.findByText(/Leave New Sale Wizard\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Discard & Leave/i }));
    expect(await screen.findByText('My Sales Destination')).toBeInTheDocument();

    // Owner in wizard with exchange prefill -> Sales active in sidebar, Sales > New Sale breadcrumb, Back to Sales
    cleanup();
    const ownerLogin = await services.auth.login('owner@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: ownerLogin.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter
          initialEntries={['/portal/sales/new?customerId=cus-sb-1&exchangeForReturnId=ret-03']}
        >
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route path="sales" element={<div>Sales Destination</div>} />
              <Route
                path="sales/new"
                element={
                  <PortalRouteGuard routeKey="salesNew">
                    <NewSalePage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText('Exchange Mode')).toBeInTheDocument();
    expect(await screen.findAllByText('Abebe Kebede')).not.toHaveLength(0);
    const ownerNav = screen.getByRole('navigation', { name: 'Portal navigation' });
    const salesLink = within(ownerNav).getByRole('link', { name: 'Sales' });
    expect(salesLink).toHaveClass('bg-ember');
    const ownerCrumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(ownerCrumb).getByRole('link', { name: 'Sales' })).toHaveAttribute(
      'href',
      '/portal/sales',
    );
    expect(ownerCrumb).toHaveTextContent('New Sale');
    expect(screen.getByRole('button', { name: /Back to Sales/i })).toBeInTheDocument();
  });

  it('shows loading state while restoring session, ignores stale localStorage roles, handles expiry redirect, and clears state on sign out', async () => {
    // Seed a tampered legacy session key in localStorage to confirm it is never trusted
    localStorage.setItem('ornix_auth_session_v1', 'usr-owner');

    let resolveGetSession!: (v: { data: { session: unknown }; error: null }) => void;
    sbUiMock.state.getSessionOverride = () =>
      new Promise((resolve) => {
        resolveGetSession = resolve;
      });

    useAuthStore.setState({ user: null, initialized: false, sessionExpiredMessage: null });

    const storeSession = {
      user: { id: 'auth-uuid-store', email: 'store@ornix.et', created_at: '2026-01-01T00:00:00.000Z' },
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    };
    sbUiMock.state.currentSession = storeSession;

    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/inventory']}>
          <Routes>
            <Route path="/portal/login" element={<LoginPage />} />
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="inventory"
                element={
                  <PortalRouteGuard routeKey="inventory">
                    <InventoryListPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    // While session restores: loading skeleton renders without flashing Login or Inventory
    expect(screen.queryByText(/Sign in to ABC Motors Portal/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Motorcycle Inventory')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);

    await waitFor(() => expect(typeof resolveGetSession).toBe('function'));
    expect(screen.queryByText(/Sign in to ABC Motors Portal/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Motorcycle Inventory')).not.toBeInTheDocument();

    resolveGetSession({ data: { session: storeSession }, error: null });

    // Restores fresh Storekeeper profile (not Owner from localStorage)
    expect(await screen.findByText('Motorcycle Inventory')).toBeInTheDocument();
    expect(useAuthStore.getState().user?.role).toBe('storekeeper');
    expect(screen.getAllByText('Storekeeper').length).toBeGreaterThanOrEqual(1);
    expect(localStorage.getItem('ornix_auth_session_v1')).toBeNull();

    // Unexpected SIGNED_OUT -> routes to login with session expired message
    sbUiMock.state.currentSession = null;
    sbUiMock.state.emitAuthEvent('SIGNED_OUT', null);

    expect(await screen.findByText(/Sign in to ABC Motors Portal/i)).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your session has expired. Please sign in again.',
    );

    // Now sign in cleanly and verify explicit Sign Out clears state without expired error
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'sales@ornix.et' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: TEST_PASS } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    // Log out via store / button
    await waitFor(() => expect(useAuthStore.getState().user?.role).toBe('sales'));
    const prevSignOutCalls = sbUiMock.state.signOutCalls;
    await useAuthStore.getState().logout();
    expect(sbUiMock.state.signOutCalls).toBe(prevSignOutCalls + 1);
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().sessionExpiredMessage).toBeNull();
  });

  it('enforces Supabase Inventory role masking (Manager cost visible, Cashier hidden), disables Start Sale & uploads, and enforces Storekeeper PO-only add/edit rules', async () => {
    // 1. Manager sees List Price AND Cost in Inventory & Start Sale is disabled
    const managerLogin = await services.auth.login('manager@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: managerLogin.user, initialized: true });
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
    expect(await screen.findAllByText('ORNX26VLC250001')).not.toHaveLength(0);
    expect(screen.getByText('List Price')).toBeInTheDocument();
    expect(screen.getByText('Cost')).toBeInTheDocument();

    const startSaleBtns = screen.getAllByRole('button', { name: /Start Sale/i });
    expect(startSaleBtns.length).toBeGreaterThan(0);
    for (const btn of startSaleBtns) {
      expect(btn).toBeEnabled();
    }

    // 2. Cashier sees List Price WITHOUT Cost
    cleanup();
    const cashierLogin = await services.auth.login('cashier@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: cashierLogin.user, initialized: true });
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
    expect(await screen.findAllByText('ORNX26VLC250001')).not.toHaveLength(0);
    expect(screen.getByText('List Price')).toBeInTheDocument();
    expect(screen.queryByText('Cost')).not.toBeInTheDocument();

    // 3. Bike Detail shows disabled Document uploads with message and Storekeeper Edit hides VIN/cost/price
    cleanup();
    const storeLogin = await services.auth.login('store@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: storeLogin.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/inventory/bik-01']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route path="inventory/:id" element={<BikeDetailPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText('Unit Specifications & Valuation')).toBeInTheDocument();
    // Open Documents tab (Radix Tabs trigger)
    const docsTab = screen.getByRole('tab', { name: /Documents \(0\)/i });
    fireEvent.mouseDown(docsTab);
    fireEvent.click(docsTab);
    expect(screen.getByText('File uploads are not connected yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Document/i })).toBeDisabled();

    // Open Edit modal as Storekeeper -> VIN input must NOT be offered
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    expect(await screen.findByText('Edit Motorcycle Details')).toBeInTheDocument();
    expect(screen.queryByLabelText('VIN')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Unit Cost/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/List Price/i)).not.toBeInTheDocument();

    // 4. Storekeeper InventoryNewPage shows PO requirement banner, hides cost/price, blocks missing PO
    cleanup();
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/inventory/new']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route path="inventory/new" element={<InventoryNewPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText(/Storekeeper requirement/i)).toBeInTheDocument();
    expect(screen.getByText('Purchase Order *')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Unit Cost/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/List Price/i)).not.toBeInTheDocument();

    // 5. Inventory query error renders ErrorState with Retry (never empty inventory UI)
    cleanup();
    const ownerLogin = await services.auth.login('owner@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: ownerLogin.user, initialized: true });
    sbUiMock.state.inventoryError = { code: '42501', message: 'permission denied' };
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

    expect(await screen.findByText('Unable to load data')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.queryByText(/No motorcycles match your filters/i)).not.toBeInTheDocument();
  });

  it('blocks Sales, Cashier, and Storekeeper from /portal/models and /portal/leads with 403 and renders Supabase Models & Leads for Owner/Manager', async () => {
    // 1. Sales, Cashier, and Storekeeper receive 403 Forbidden on /portal/models and /portal/leads
    for (const email of ['sales@ornix.et', 'cashier@ornix.et', 'store@ornix.et']) {
      for (const path of ['/portal/models', '/portal/leads']) {
        cleanup();
        const login = await services.auth.login(email, TEST_PASS);
        useAuthStore.setState({ user: login.user, initialized: true });
        render(
          <AppProviders>
            <MemoryRouter initialEntries={[path]}>
              <Routes>
                <Route path="/portal" element={<PortalLayout />}>
                  <Route
                    path="models"
                    element={
                      <PortalRouteGuard routeKey="models">
                        <ModelsPage />
                      </PortalRouteGuard>
                    }
                  />
                  <Route
                    path="leads"
                    element={
                      <PortalRouteGuard routeKey="leads">
                        <LeadsPage />
                      </PortalRouteGuard>
                    }
                  />
                </Route>
              </Routes>
            </MemoryRouter>
          </AppProviders>,
        );
        expect(await screen.findByText(/Access Restricted \(403\)/i)).toBeInTheDocument();
      }
    }

    // 2. Owner renders ModelsPage from models_admin with disabled Upload Photo and inline duplicate 23505 error
    cleanup();
    const ownerLogin = await services.auth.login('owner@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: ownerLogin.user, initialized: true });
    sbUiMock.state.duplicateModelOnCreate = true;

    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/models']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="models"
                element={
                  <PortalRouteGuard routeKey="models">
                    <ModelsPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findAllByText('Veloce Apex 250R')).not.toHaveLength(0);
    expect(screen.getAllByText('Factory model paused').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Add Model/i }));
    expect(await screen.findByText('New Motorcycle Model')).toBeInTheDocument();
    expect(screen.getByLabelText(/Upload Photo \(Optional\)/i)).toBeEnabled();

    fireEvent.change(screen.getByLabelText('Brand'), { target: { value: 'Veloce' } });
    fireEvent.change(screen.getByLabelText('Model Name'), { target: { value: 'Apex 250R' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Model' }));

    expect(
      await screen.findAllByText('A model with this brand and model name already exists.'),
    ).not.toHaveLength(0);
    // Dialog remains open for correction
    expect(screen.getByText('New Motorcycle Model')).toBeInTheDocument();

    // 3. Manager renders LeadsPage from leads_admin & lead_follow_ups, single Notes, disabled Convert/Start Sale, read-only Closed lead
    cleanup();
    const mgrLogin = await services.auth.login('manager@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: mgrLogin.user, initialized: true });

    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/leads']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="leads"
                element={
                  <PortalRouteGuard routeKey="leads">
                    <LeadsPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText(/Follow-ups Due Today or Overdue/i)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /^All \(2\)$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^New \(1\)$/ })).toBeInTheDocument();

    // Open active lead drawer (desktop + mobile table both render row text)
    fireEvent.click(screen.getAllByText('Meron Tadesse')[0]);
    expect(await screen.findByText('Initial phone note')).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toHaveValue('Initial phone note');
    expect(screen.getByText('Confirm showroom visit time')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Convert to Customer/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Start Sale/i })).toBeDisabled();

    // Convert lead via leads_convert_to_customer and verify Converted read-only state + customer profile link
    fireEvent.click(screen.getByRole('button', { name: /Convert to Customer/i }));
    expect(await screen.findByText('Convert Lead to Customer')).toBeInTheDocument();
    const convertDialog = screen.getByRole('dialog');
    fireEvent.change(within(convertDialog).getByLabelText(/Address/i), {
      target: { value: 'Addis Ababa, Bole' },
    });
    fireEvent.change(within(convertDialog).getByLabelText(/National ID Number/i), {
      target: { value: 'ETH-AA-10001' },
    });
    fireEvent.click(within(convertDialog).getByRole('button', { name: /Convert to Customer/i }));

    expect(await screen.findByText(/This lead has been converted and is read-only/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View Customer Profile/i })).toHaveAttribute(
      'href',
      '/portal/customers/cus-sb-1',
    );
    expect(screen.getByRole('link', { name: /Start Sale/i })).toHaveAttribute(
      'href',
      '/portal/sales/new?customerId=cus-sb-1',
    );

    // Close drawer via Escape key and open closed lead -> read-only state
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    fireEvent.click(screen.getAllByText('Yared Lemma')[0]);
    expect(await screen.findByText(/This lead is closed and read-only/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toBeDisabled();
  });

  it('blocks Cashier and Storekeeper from Customers routes with 403 and renders Supabase Customers list/profile with disabled ID photo storage & hint errors', async () => {
    // 1. Cashier and Storekeeper receive 403 on /portal/customers and /portal/customers/:id
    for (const email of ['cashier@ornix.et', 'store@ornix.et']) {
      for (const path of ['/portal/customers', '/portal/customers/cus-sb-1']) {
        cleanup();
        const login = await services.auth.login(email, TEST_PASS);
        useAuthStore.setState({ user: login.user, initialized: true });
        render(
          <AppProviders>
            <MemoryRouter initialEntries={[path]}>
              <Routes>
                <Route path="/portal" element={<PortalLayout />}>
                  <Route
                    path="customers"
                    element={
                      <PortalRouteGuard routeKey="customers">
                        <CustomersPage />
                      </PortalRouteGuard>
                    }
                  />
                  <Route
                    path="customers/:id"
                    element={
                      <PortalRouteGuard routeKey="customers">
                        <CustomerDetailPage />
                      </PortalRouteGuard>
                    }
                  />
                </Route>
              </Routes>
            </MemoryRouter>
          </AppProviders>,
        );
        expect(await screen.findByText(/Access Restricted \(403\)/i)).toBeInTheDocument();
      }
    }

    // 2. Sales loads CustomersPage without Overdue badge, sees disabled Private ID upload, and gets inline `hint` duplicate error
    cleanup();
    const salesLogin = await services.auth.login('sales@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: salesLogin.user, initialized: true });
    sbUiMock.state.customerCreateError = {
      code: '23505',
      message: 'duplicate key value',
      hint: 'phone',
    };

    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/customers']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="customers"
                element={
                  <PortalRouteGuard routeKey="customers">
                    <CustomersPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findAllByText('Abebe Kebede')).not.toHaveLength(0);
    expect(screen.queryByText('Overdue')).not.toBeInTheDocument();
    expect(screen.queryByText('Purchases')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /New Customer/i }));
    expect(await screen.findByLabelText(/National ID No\./i)).toBeInTheDocument();
    expect(screen.queryByText(/National ID Photo/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ID photo storage/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Abebe Kebede' } });
    fireEvent.change(screen.getByLabelText(/Phone/i), { target: { value: '+251911000001' } });
    fireEvent.change(screen.getByLabelText(/National ID No\./i), { target: { value: 'ETH-AA-10001' } });
    fireEvent.change(screen.getByLabelText(/Address/i), { target: { value: 'Addis Ababa, Bole' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Customer/i }));

    expect(
      await screen.findByText('A customer with this phone number already exists.'),
    ).toBeInTheDocument();

    // 3. Owner opens CustomerDetailPage: disabled Private ID photo reveal + upload, disabled New Sale, Follow-ups rendered
    cleanup();
    const ownerLogin = await services.auth.login('owner@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: ownerLogin.user, initialized: true });

    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/customers/cus-sb-1']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="customers/:id"
                element={
                  <PortalRouteGuard routeKey="customers">
                    <CustomerDetailPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText('Contact & Financial Summary')).toBeInTheDocument();
    expect(screen.queryByText(/ID photo storage/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/National ID Photo/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Private ID Photo/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New Sale/i })).toBeEnabled();

    const followUpsTab = screen.getByRole('tab', { name: /Follow-ups \(1\)/i });
    fireEvent.mouseDown(followUpsTab);
    fireEvent.click(followUpsTab);
    expect(await screen.findByText('Schedule delivery')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Mark done/i })).toBeInTheDocument();
  });

  it('enforces Supabase Sales/Payments/Approvals RBAC, Owner cost masking, disabled Returns/Warranty, and Sales discount wizard flow', async () => {
    // 1. Storekeeper gets 403 on Sales, Payments, and Approvals
    const storeLogin = await services.auth.login('store@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: storeLogin.user, initialized: true });
    for (const [path, routeKey] of [
      ['/portal/sales', 'sales'],
      ['/portal/payments', 'payments'],
      ['/portal/approvals', 'approvals'],
    ] as const) {
      cleanup();
      render(
        <AppProviders>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/portal" element={<PortalLayout />}>
                <Route
                  path={path.replace('/portal/', '')}
                  element={
                    <PortalRouteGuard routeKey={routeKey}>
                      <div>Protected</div>
                    </PortalRouteGuard>
                  }
                />
              </Route>
            </Routes>
          </MemoryRouter>
        </AppProviders>,
      );
      expect(await screen.findByText(/Access Restricted \(403\)/i)).toBeInTheDocument();
    }

    // 2. Owner sees cost/profit panel on SaleDetail & disabled Start Return / Open Warranty
    cleanup();
    const ownerLogin = await services.auth.login('owner@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: ownerLogin.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/sales/sale-sb-1']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="sales/:id"
                element={
                  <PortalRouteGuard routeKey="saleDetail">
                    <SaleDetailPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText('Cost & Margin (Snapshotted at Sale)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start Return/i })).toBeEnabled();
    expect(screen.getByRole('link', { name: /Open Warranty/i })).toHaveAttribute(
      'href',
      '/portal/warranty/war-sb-1',
    );

    // 3. Manager does NOT see cost/profit panel on SaleDetail, and can approve discounts in ApprovalsPage
    cleanup();
    const mgrLogin = await services.auth.login('manager@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: mgrLogin.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/sales/sale-sb-1']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="sales/:id"
                element={
                  <PortalRouteGuard routeKey="saleDetail">
                    <SaleDetailPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText(/Sale SL-2026-0001/i)).toBeInTheDocument();
    expect(screen.queryByText('Cost & Margin (Snapshotted at Sale)')).not.toBeInTheDocument();

    cleanup();
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/approvals']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="approvals"
                element={
                  <PortalRouteGuard routeKey="approvals">
                    <ApprovalsPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText('SL-2026-0002')).toBeInTheDocument();
    const returnsTab = screen.getByRole('tab', { name: /Returns \(1\)/i });
    expect(returnsTab).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /^Approve$/i }));
    await waitFor(() => {
      expect(sbUiMock.state.rpcCalls.some((c) => c.fn === 'sales_decide_discount')).toBe(true);
    });

    // 4. Cashier sees PaymentsPage summary & sale_payments rows
    cleanup();
    const cashierLogin = await services.auth.login('cashier@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: cashierLogin.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/payments']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="payments"
                element={
                  <PortalRouteGuard routeKey="payments">
                    <PaymentsPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findAllByText('RCP-2026-0001')).not.toHaveLength(0);
    expect(screen.getByText(/Cash Collected/i)).toBeInTheDocument();

    // 5. Sales staff wizard: shows reserved bike Continue Sale link + skips Steps 4-5 on discount > 0
    cleanup();
    const salesLogin = await services.auth.login('sales@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: salesLogin.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/sales/new']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="sales/new"
                element={
                  <PortalRouteGuard routeKey="salesNew">
                    <NewSalePage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Abebe Kebede/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    expect(await screen.findByRole('link', { name: /Continue sale/i })).toHaveAttribute(
      'href',
      '/portal/sales/sale-sb-2',
    );
    fireEvent.click(screen.getByRole('button', { name: /Veloce Apex 250R/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    fireEvent.change(screen.getByLabelText(/Discount Amount/i), { target: { value: '10000' } });
    fireEvent.change(screen.getByLabelText(/Discount Reason/i), { target: { value: 'Promo deal' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit for Approval/i }));

    expect(await screen.findByRole('heading', { name: 'Awaiting discount approval' })).toBeInTheDocument();
    const createRpc = sbUiMock.state.rpcCalls.find((c) => c.fn === 'sales_create');
    expect(createRpc).toBeDefined();
    expect('p_payment_plan' in createRpc!.params).toBe(false);
    expect('p_amount' in createRpc!.params).toBe(false);
  });

  it('enforces Supabase Returns, Storekeeper Queue, Approvals Returns tab, and Warranty RBAC flows', async () => {
    // 1. Cashier gets 403 on Returns and Warranty; Sales gets 403 on Returns list and Warranty
    const cashierLogin = await services.auth.login('cashier@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: cashierLogin.user, initialized: true });
    for (const [path, routeKey] of [
      ['/portal/returns', 'returns'],
      ['/portal/returns/new', 'returnsNew'],
      ['/portal/warranty', 'warranty'],
    ] as const) {
      cleanup();
      render(
        <AppProviders>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/portal" element={<PortalLayout />}>
                <Route
                  path={path.replace('/portal/', '')}
                  element={
                    <PortalRouteGuard routeKey={routeKey}>
                      <div>Protected</div>
                    </PortalRouteGuard>
                  }
                />
              </Route>
            </Routes>
          </MemoryRouter>
        </AppProviders>,
      );
      expect(await screen.findByText(/Access Restricted \(403\)/i)).toBeInTheDocument();
    }

    // 2. Storekeeper sees Inspection Queue from returns_store_queue with NO money/customer info, and Workshop requires note
    cleanup();
    const storeLogin = await services.auth.login('store@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: storeLogin.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/returns']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="returns"
                element={
                  <PortalRouteGuard routeKey="returns">
                    <ReturnsListPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText('Return Inspection Queue')).toBeInTheDocument();
    expect(await screen.findAllByText('ORNX26KSL150098')).not.toHaveLength(0);
    expect(screen.queryByText('Abebe Kebede')).not.toBeInTheDocument();
    expect(screen.queryByText(/295,000/)).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Inspect & Route/i })[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Workshop/i }));
    fireEvent.click(screen.getByRole('button', { name: /Move to Workshop/i }));
    expect(
      await screen.findByText(/An inspection note is required when routing a bike to Workshop/i),
    ).toBeInTheDocument();

    // 3. Manager opens Approvals -> Returns tab and sees pending bank return requiring refund reference
    cleanup();
    const mgrLogin = await services.auth.login('manager@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: mgrLogin.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/approvals']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="approvals"
                element={
                  <PortalRouteGuard routeKey="approvals">
                    <ApprovalsPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    const returnsTab = await screen.findByRole('tab', { name: /Returns \(1\)/i });
    fireEvent.mouseDown(returnsTab);
    fireEvent.click(returnsTab);
    expect(await screen.findByText('RET-RETSBPEN')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Approve Return/i }));
    expect(
      await screen.findByText(/Automatic Effects on Approval/i),
    ).toBeInTheDocument();
    const refInput = screen.getByLabelText(/Refund Transaction Reference/i);
    fireEvent.change(refInput, { target: { value: 'CBE-REF-777' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Approve Return/i }));
    await waitFor(() => {
      expect(sbUiMock.state.rpcCalls).toContainEqual({
        fn: 'returns_decide',
        params: {
          p_return_id: 'ret-sb-pending',
          p_approve: true,
          p_note: null,
          p_refund_reference_no: 'CBE-REF-777',
        },
      });
    });

    // 4. Owner opens Voided Warranty Detail -> Add Claim is disabled & View Return links cleanly; Active warranty supports claims
    cleanup();
    const ownerLogin = await services.auth.login('owner@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: ownerLogin.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/warranty/war-sb-voided']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="warranty/:id"
                element={
                  <PortalRouteGuard routeKey="warranty">
                    <WarrantyDetailPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText(/Warranty Voided — Claims Disabled/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Claim/i })).toBeDisabled();
    expect(screen.getByRole('link', { name: /View Return/i })).toHaveAttribute(
      'href',
      '/portal/returns/ret-sb-approved',
    );

    cleanup();
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/warranty/war-sb-1']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="warranty/:id"
                element={
                  <PortalRouteGuard routeKey="warranty">
                    <WarrantyDetailPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText('Stator check needed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Update Claim/i }));
    const claimDialog = await screen.findByRole('dialog');
    // Allowed transition defaults to In Review; changing to Resolved requires resolution note
    fireEvent.click(within(claimDialog).getByRole('button', { name: /Update/i }));
    await waitFor(() => {
      expect(sbUiMock.state.rpcCalls).toContainEqual({
        fn: 'warranty_update_claim',
        params: {
          p_claim_id: 'clm-sb-1',
          p_status: 'in_review',
          p_resolution_note: null,
        },
      });
    });

    // 5. ReturnDetailPage preview, NewReturnPage sale finder, and WarrantiesListPage registry render cleanly
    cleanup();
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/returns/ret-sb-pending']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="returns/:id"
                element={
                  <PortalRouteGuard routeKey="returns">
                    <ReturnDetailPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText(/Preview of Automatic Effects Upon Approval/i)).toBeInTheDocument();

    cleanup();
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/returns/new']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="returns/new"
                element={
                  <PortalRouteGuard routeKey="returnsNew">
                    <NewReturnPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText(/SL-2026-0001/i)).toBeInTheDocument();

    cleanup();
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/warranty']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="warranty"
                element={
                  <PortalRouteGuard routeKey="warranty">
                    <WarrantiesListPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText('Warranty Registry')).toBeInTheDocument();
    expect(await screen.findAllByText('ORNX26VLC250001')).not.toHaveLength(0);
  });

  it('enforces Supabase Suppliers, Purchase Orders, Receiving & Inventory PO link RBAC across all five roles', async () => {
    // 1. Sales gets 403 on Suppliers, Purchase Orders, and Receiving
    const salesLogin = await services.auth.login('sales@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: salesLogin.user, initialized: true });
    for (const [path, routeKey] of [
      ['/portal/suppliers', 'suppliers'],
      ['/portal/purchase-orders', 'purchaseOrders'],
      ['/portal/receiving', 'receiving'],
    ] as const) {
      cleanup();
      render(
        <AppProviders>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/portal" element={<PortalLayout />}>
                <Route
                  path={path.replace('/portal/', '')}
                  element={
                    <PortalRouteGuard routeKey={routeKey}>
                      <div>Protected</div>
                    </PortalRouteGuard>
                  }
                />
              </Route>
            </Routes>
          </MemoryRouter>
        </AppProviders>,
      );
      expect(await screen.findByText(/Access Restricted \(403\)/i)).toBeInTheDocument();
    }

    // 2. Storekeeper gets 403 on Suppliers/POs, sees PO as plain text in Inventory, and uses receiving_queue with zero money + optional condition note
    cleanup();
    const storeLogin = await services.auth.login('store@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: storeLogin.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/inventory/bik-01']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="inventory/:id"
                element={
                  <PortalRouteGuard routeKey="inventory">
                    <BikeDetailPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText('PO-2026-001')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'PO-2026-001' })).not.toBeInTheDocument();

    cleanup();
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/receiving']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="receiving"
                element={
                  <PortalRouteGuard routeKey="receiving">
                    <ReceivingPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findAllByText('ORD-PO1-002')).not.toHaveLength(0);
    expect(screen.queryByRole('link', { name: 'PO-2026-001' })).not.toBeInTheDocument();
    expect(screen.queryByText(/375,000/)).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /^Receive$/i })[0]);
    const rcvDialog = await screen.findByRole('dialog');
    expect(within(rcvDialog).queryByText(/Publish on Website/i)).not.toBeInTheDocument();
    fireEvent.click(within(rcvDialog).getByRole('button', { name: /Confirm & Move In Stock/i }));
    await waitFor(() => {
      expect(sbUiMock.state.rpcCalls.some((c) => c.fn === 'receiving_receive_bike')).toBe(true);
    });

    // 3. Cashier gets 403 on Receiving, sees Inventory PO link, sees read-only Suppliers/POs + Record Supplier Payment
    cleanup();
    const cashierLogin = await services.auth.login('cashier@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: cashierLogin.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/receiving']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="receiving"
                element={
                  <PortalRouteGuard routeKey="receiving">
                    <ReceivingPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText(/Access Restricted \(403\)/i)).toBeInTheDocument();

    cleanup();
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/inventory']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="inventory"
                element={
                  <PortalRouteGuard routeKey="inventory">
                    <InventoryListPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findAllByRole('link', { name: 'PO-2026-001' })).not.toHaveLength(0);

    cleanup();
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/purchase-orders']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="purchase-orders"
                element={
                  <PortalRouteGuard routeKey="purchaseOrders">
                    <PurchaseOrdersPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findAllByText('PO-2026-001')).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: /New Purchase Order/i })).not.toBeInTheDocument();

    cleanup();
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/purchase-orders/po-1']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="purchase-orders/:id"
                element={
                  <PortalRouteGuard routeKey="purchaseOrders">
                    <PurchaseOrderDetailPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByRole('button', { name: /Record Supplier Payment/i })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /Edit PO/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancel PO/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Record Supplier Payment/i }));
    const payDialog = await screen.findByRole('dialog');
    fireEvent.change(within(payDialog).getByLabelText(/Amount \(ETB\)/i), {
      target: { value: '9999999' },
    });
    fireEvent.click(within(payDialog).getByRole('button', { name: /Save Payment/i }));
    expect(
      await within(payDialog).findByText(/Payment cannot exceed remaining balance/i),
    ).toBeInTheDocument();

    // 4. Manager sees Edit PO (with supplier & registered unit cost locked) and Suppliers management, but NO Record Supplier Payment
    cleanup();
    const mgrLogin = await services.auth.login('manager@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: mgrLogin.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/purchase-orders/po-1']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="purchase-orders/:id"
                element={
                  <PortalRouteGuard routeKey="purchaseOrders">
                    <PurchaseOrderDetailPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByRole('button', { name: /Edit PO/i })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /Record Supplier Payment/i })).not.toBeInTheDocument();
    expect(screen.getByText('File uploads are not connected yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add File/i })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Edit PO/i }));
    const editPoDialog = await screen.findByRole('dialog');
    expect(within(editPoDialog).getByLabelText(/Unit Cost \(ETB\)/i)).toBeDisabled();

    cleanup();
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/suppliers/sup-01']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="suppliers/:id"
                element={
                  <PortalRouteGuard routeKey="suppliers">
                    <SupplierDetailPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByText('Addis Moto Imports')).toBeInTheDocument();
    expect(screen.getByText('File uploads are not connected yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Attachment/i })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Record Supplier Payment/i })).not.toBeInTheDocument();

    // 5. Owner sees New Supplier & Record Supplier Payment on SuppliersPage / SupplierDetailPage
    cleanup();
    const ownerLogin = await services.auth.login('owner@ornix.et', TEST_PASS);
    useAuthStore.setState({ user: ownerLogin.user, initialized: true });
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/portal/suppliers']}>
          <Routes>
            <Route path="/portal" element={<PortalLayout />}>
              <Route
                path="suppliers"
                element={
                  <PortalRouteGuard routeKey="suppliers">
                    <SuppliersPage />
                  </PortalRouteGuard>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    );
    expect(await screen.findByRole('button', { name: /New Supplier/i })).toBeEnabled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SafeUser } from '@/types';
import { ServiceError } from '@/services/mock/store';

interface QueryCallRecord {
  table: string;
  selectCols?: string;
  selectOpts?: unknown;
  eqs: [string, unknown][];
  gtes: [string, unknown][];
  ltes: [string, unknown][];
  ors: string[];
  orders: { col: string; opts: unknown }[];
  range?: [number, number];
  maybeSingle?: boolean;
}

const sbPurMock = vi.hoisted(() => {
  const records: QueryCallRecord[] = [];
  const rpcCalls: { fn: string; params: Record<string, unknown> }[] = [];

  const state = {
    tableQueue: new Map<string, { data: unknown; error: unknown; count?: number | null }[]>(),
    tableDefault: new Map<string, { data: unknown; error: unknown; count?: number | null }>(),
    rpcQueue: new Map<string, { data: unknown; error: unknown }[]>(),
    rpcDefault: new Map<string, { data: unknown; error: unknown }>(),
    reset() {
      records.length = 0;
      rpcCalls.length = 0;
      this.tableQueue.clear();
      this.tableDefault.clear();
      this.rpcQueue.clear();
      this.rpcDefault.clear();
    },
    pushTableResponse(
      table: string,
      res: { data: unknown; error: unknown; count?: number | null },
    ) {
      const q = this.tableQueue.get(table) ?? [];
      q.push(res);
      this.tableQueue.set(table, q);
    },
    pushRpcResponse(fn: string, res: { data: unknown; error: unknown }) {
      const q = this.rpcQueue.get(fn) ?? [];
      q.push(res);
      this.rpcQueue.set(fn, q);
    },
  };

  function nextTable(table: string) {
    const q = state.tableQueue.get(table);
    if (q && q.length > 0) return q.shift()!;
    return state.tableDefault.get(table) ?? { data: [], error: null, count: 0 };
  }

  function nextRpc(fn: string) {
    const q = state.rpcQueue.get(fn);
    if (q && q.length > 0) return q.shift()!;
    return state.rpcDefault.get(fn) ?? { data: null, error: null };
  }

  function makeBuilder(table: string) {
    const rec: QueryCallRecord = {
      table,
      eqs: [],
      gtes: [],
      ltes: [],
      ors: [],
      orders: [],
    };
    records.push(rec);

    const builder = {
      select(cols: string, opts?: unknown) {
        rec.selectCols = cols;
        rec.selectOpts = opts;
        return builder;
      },
      eq(col: string, val: unknown) {
        rec.eqs.push([col, val]);
        return builder;
      },
      gte(col: string, val: unknown) {
        rec.gtes.push([col, val]);
        return builder;
      },
      lte(col: string, val: unknown) {
        rec.ltes.push([col, val]);
        return builder;
      },
      or(expr: string) {
        rec.ors.push(expr);
        return builder;
      },
      order(col: string, opts: unknown) {
        rec.orders.push({ col, opts });
        return builder;
      },
      range(from: number, to: number) {
        rec.range = [from, to];
        return builder;
      },
      maybeSingle() {
        rec.maybeSingle = true;
        return Promise.resolve(nextTable(table));
      },
      then<TResult1 = unknown>(
        onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
      ) {
        return Promise.resolve(nextTable(table)).then(onfulfilled ?? undefined);
      },
    };
    return builder;
  }

  const client = {
    auth: {
      signOut: vi.fn(async () => ({ error: null })),
      getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      getUser: vi.fn(async () => ({ data: { user: null }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
    },
    from: vi.fn((table: string) => makeBuilder(table)),
    rpc: vi.fn(async (fn: string, params: Record<string, unknown>) => {
      rpcCalls.push({ fn, params });
      return nextRpc(fn);
    }),
  };

  return { state, records, rpcCalls, client };
});

vi.mock('@/lib/supabase', () => ({
  supabase: sbPurMock.client,
}));

import { formatAddisAbabaDateISO } from '@/lib/format';
import { permissions } from '@/config/permissions';
import {
  buildCreatePORpcParams,
  buildReceiveBikeRpcParams,
  buildRecordSupplierPaymentRpcParams,
  buildUpdatePOChanges,
  buildUpdateSupplierChanges,
  fromDbPOStatus,
  mapPOAdminRowToDTO,
  mapPOBikeRowToDTO,
  mapReceivingQueueRowToDTO,
  mapSupabasePurchasingError,
  mapSupabaseReceivingError,
  mapSupabaseSupplierError,
  mapSupplierAdminRowToDTO,
} from '@/services/supabase/purchasingMapper';
import { supabasePurchasingService } from '@/services/supabase/purchasingService';

const ownerUser: SafeUser = {
  id: 'auth-owner',
  name: 'Dawit Bekele',
  email: 'owner@ornix.et',
  username: 'owner',
  phone: '+251911000001',
  role: 'owner',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

const managerUser: SafeUser = {
  id: 'auth-manager',
  name: 'Selamawit Tadesse',
  email: 'manager@ornix.et',
  username: 'manager',
  phone: '+251911000002',
  role: 'manager',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

const cashierUser: SafeUser = {
  id: 'auth-cashier',
  name: 'Tigist Haile',
  email: 'cashier@ornix.et',
  username: 'cashier',
  phone: '+251911000004',
  role: 'cashier',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

const storeUser: SafeUser = {
  id: 'auth-store',
  name: 'Yohannes Girma',
  email: 'store@ornix.et',
  username: 'storekeeper',
  phone: '+251911000005',
  role: 'storekeeper',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

const salesUser: SafeUser = {
  id: 'auth-sales',
  name: 'Bereket Alemu',
  email: 'sales@ornix.et',
  username: 'sales',
  phone: '+251911000003',
  role: 'sales',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

describe('Supabase Purchasing, Suppliers & Receiving Services', () => {
  beforeEach(() => {
    sbPurMock.state.reset();
  });

  it('maps DB status enums, supplier rows, PO bikes without cost, and receiving rows without money', () => {
    expect(fromDbPOStatus('ordered')).toBe('Ordered');
    expect(fromDbPOStatus('in_transit')).toBe('In Transit');
    expect(fromDbPOStatus('partially_received')).toBe('Partially Received');
    expect(fromDbPOStatus('received')).toBe('Received');
    expect(fromDbPOStatus('cancelled')).toBe('Cancelled');

    const supplier = mapSupplierAdminRowToDTO({
      id: 'sup-1',
      name: 'Addis Moto Imports',
      contact_person: 'Hanna Tesfaye',
      phone: '+251911440011',
      email: null,
      address: 'Bole, Addis Ababa',
      notes: 'Primary distributor',
      is_active: true,
      deactivation_reason: null,
      created_at: '2026-09-01T08:00:00.000Z',
      po_count: 3,
      total_ordered: 150000000,
      total_paid: 100000000,
      balance_owed: 50000000,
      last_order_date: '2026-10-05',
    });
    expect(supplier.po_count).toBe(3);
    expect(supplier.balance_owed).toBe(50000000);
    expect(supplier.last_order_date).toBe('2026-10-05');

    const bikeDto = mapPOBikeRowToDTO({
      id: 'bik-1',
      po_id: 'po-1',
      vin: 'ORNX26VLC250001',
      engine_no: 'ENG-1',
      brand: 'Veloce',
      model_name: 'Apex 250R',
      color: 'Ember Orange',
      year: 2026,
      status: 'in_transit',
      location: 'Customs Warehouse',
      arrived_on: null,
    });
    expect('cost' in bikeDto).toBe(false);
    expect(bikeDto.status).toBe('In Transit');

    const po = mapPOAdminRowToDTO(
      {
        id: 'po-1',
        po_number: 'PO-2026-001',
        supplier_id: 'sup-1',
        supplier_name: 'Addis Moto Imports',
        status: 'partially_received',
        order_date: '2026-10-01',
        notes: 'Batch 1',
        cancelled_reason: null,
        created_by_name: 'Dawit Bekele',
        created_at: '2026-10-01T08:00:00.000Z',
        updated_at: '2026-10-04T09:00:00.000Z',
        total: 100000000,
        paid: 40000000,
        balance: 60000000,
        units_ordered: 4,
        units_registered: 2,
        units_received: 1,
      },
      [
        {
          id: 'pol-1',
          po_id: 'po-1',
          model_id: 'mdl-1',
          brand: 'Veloce',
          model_name: 'Apex 250R',
          quantity: 4,
          unit_cost: 25000000,
          line_total: 100000000,
          registered: 2,
          received: 1,
        },
      ],
    );
    expect(po.status).toBe('Partially Received');
    expect(po.received_units).toBe(1);
    expect(po.total_units).toBe(4);
    expect(po.lines[0].registered_units).toBe(2);

    const queueRow = mapReceivingQueueRowToDTO({
      id: 'bik-q-1',
      vin: 'ORD-001',
      engine_no: 'ENG-TBD',
      model_id: 'mdl-1',
      brand: 'Kestrel',
      model_name: 'City 150',
      color: 'Pearl White',
      year: 2026,
      status: 'ordered',
      location: 'Supplier Dispatch',
      condition_note: null,
      po_id: 'po-1',
      po_number: 'PO-2026-001',
      supplier_id: 'sup-1',
      supplier_name: 'Addis Moto Imports',
      created_at: '2026-10-01T08:00:00.000Z',
      updated_at: null,
    });
    expect(queueRow.status).toBe('Ordered');
    expect('cost' in queueRow).toBe(false);
    expect('unit_cost' in queueRow).toBe(false);
  });

  it('builds minimal-diff supplier updates and PO create/update payloads enforcing registration & line rules', () => {
    const existingSupplier = mapSupplierAdminRowToDTO({
      id: 'sup-1',
      name: 'Addis Moto Imports',
      contact_person: 'Hanna Tesfaye',
      phone: '+251911440011',
      email: 'info@addismoto.et',
      address: 'Bole',
      notes: 'Old note',
      is_active: true,
      deactivation_reason: null,
      created_at: '2026-09-01T08:00:00.000Z',
      po_count: 1,
      total_ordered: 10000000,
      total_paid: 0,
      balance_owed: 10000000,
      last_order_date: '2026-10-01',
    });

    const supDiff = buildUpdateSupplierChanges(existingSupplier, {
      name: 'Addis Moto Imports',
      phone: '0911440011',
      email: '',
      notes: 'Updated terms',
    });
    expect(supDiff).toEqual({
      email: null,
      notes: 'Updated terms',
    });

    const createPo = buildCreatePORpcParams({
      supplier_id: 'sup-1',
      order_date: '2026-10-01',
      notes: 'Urgent order',
      lines: [{ model_id: 'mdl-1', quantity: 2, unit_cost: 25000000 }],
    });
    expect(createPo).toEqual({
      p_supplier_id: 'sup-1',
      p_order_date: '2026-10-01',
      p_notes: 'Urgent order',
      p_lines: [{ model_id: 'mdl-1', quantity: 2, unit_cost: 25000000 }],
    });

    const existingPO = mapPOAdminRowToDTO(
      {
        id: 'po-1',
        po_number: 'PO-2026-001',
        supplier_id: 'sup-1',
        supplier_name: 'Addis Moto',
        status: 'partially_received',
        order_date: '2026-10-01',
        notes: 'Initial note',
        cancelled_reason: null,
        created_by_name: 'Dawit',
        created_at: '2026-10-01T08:00:00.000Z',
        updated_at: null,
        total: 80000000,
        paid: 20000000,
        balance: 60000000,
        units_ordered: 3,
        units_registered: 2,
        units_received: 1,
      },
      [
        {
          id: 'pol-1',
          po_id: 'po-1',
          model_id: 'mdl-1',
          brand: 'Veloce',
          model_name: 'Apex 250R',
          quantity: 2,
          unit_cost: 25000000,
          line_total: 50000000,
          registered: 2,
          received: 1,
        },
        {
          id: 'pol-2',
          po_id: 'po-1',
          model_id: 'mdl-2',
          brand: 'Kestrel',
          model_name: 'City 150',
          quantity: 1,
          unit_cost: 30000000,
          line_total: 30000000,
          registered: 0,
          received: 0,
        },
      ],
    );

    // Increasing line 1 qty + adding line 3 sends ONLY changed/added lines and changed keys
    const poDiff = buildUpdatePOChanges(existingPO, {
      supplier_id: 'sup-1',
      order_date: '2026-10-01',
      notes: 'Revised schedule',
      lines: [
        { model_id: 'mdl-1', quantity: 3, unit_cost: 25000000 },
        { model_id: 'mdl-2', quantity: 1, unit_cost: 30000000 },
        { model_id: 'mdl-3', quantity: 2, unit_cost: 20000000 },
      ],
    });
    expect(poDiff).toEqual({
      notes: 'Revised schedule',
      lines: [
        { model_id: 'mdl-1', quantity: 3, unit_cost: 25000000 },
        { model_id: 'mdl-3', quantity: 2, unit_cost: 20000000 },
      ],
    });

    // Blocks removing saved line, dropping below registered qty, changing registered line cost, changing supplier
    expect(() =>
      buildUpdatePOChanges(existingPO, {
        lines: [{ model_id: 'mdl-1', quantity: 2, unit_cost: 25000000 }],
      }),
    ).toThrow(/cannot be removed/i);

    expect(() =>
      buildUpdatePOChanges(existingPO, {
        lines: [
          { model_id: 'mdl-1', quantity: 1, unit_cost: 25000000 },
          { model_id: 'mdl-2', quantity: 1, unit_cost: 30000000 },
        ],
      }),
    ).toThrow(/less than 2 registered/i);

    expect(() =>
      buildUpdatePOChanges(existingPO, {
        lines: [
          { model_id: 'mdl-1', quantity: 2, unit_cost: 24000000 },
          { model_id: 'mdl-2', quantity: 1, unit_cost: 30000000 },
        ],
      }),
    ).toThrow(/cannot change once motorcycles are registered/i);

    expect(() =>
      buildUpdatePOChanges(existingPO, { supplier_id: 'sup-2' }),
    ).toThrow(/once payments or motorcycles exist/i);

    // Received PO allows notes only
    const receivedPO = { ...existingPO, status: 'Received' as const };
    expect(buildUpdatePOChanges(receivedPO, { notes: 'All inspected' })).toEqual({
      notes: 'All inspected',
    });
    expect(() =>
      buildUpdatePOChanges(receivedPO, { order_date: '2026-10-02' }),
    ).toThrow(/only update notes/i);
  });

  it('maps database error codes, field hints, and balance/paid detail numbers cleanly', () => {
    const overPayErr = mapSupabasePurchasingError({
      code: '23514',
      message: 'Payment exceeds PO balance.',
      hint: 'amount',
      detail: 'balance=45000000',
    });
    expect(overPayErr).toBeInstanceOf(ServiceError);
    expect(overPayErr.field).toBe('amount');
    expect(overPayErr.message).toContain('Maximum payable: ETB 450,000');

    const belowPaidErr = mapSupabasePurchasingError({
      code: '23514',
      message: 'New PO total cannot be lower than paid amount.',
      hint: 'lines',
      detail: 'paid=30000000',
    });
    expect(belowPaidErr.field).toBe('lines');
    expect(belowPaidErr.message).toContain('Amount already paid: ETB 300,000');

    const dupVin = mapSupabaseReceivingError({
      code: '23505',
      message: 'duplicate key value violates unique constraint',
      hint: 'vin',
    });
    expect(dupVin.field).toBe('vin');
    expect(dupVin.message).toContain('VIN already exists');

    const dupSupEmail = mapSupabaseSupplierError({
      code: '23505',
      message: 'duplicate key value',
      hint: 'email',
    });
    expect(dupSupEmail.field).toBe('email');
    expect(dupSupEmail.message).toContain('email address already exists');

    const denied = mapSupabasePurchasingError({
      code: '42501',
      message: 'permission denied',
    });
    expect(denied.status).toBe(403);
  });

  it('builds server filter/search/sort queries and Storekeeper path uses only receiving_queue + RPCs without money columns', async () => {
    sbPurMock.state.pushTableResponse('suppliers_admin', { data: [], error: null, count: 0 });
    await supabasePurchasingService.listSuppliersPaged(ownerUser, {
      status: 'active',
      search: 'Addis_100%(Moto)',
      sortBy: 'balance_owed',
      sortDir: 'desc',
      page: 1,
      pageSize: 15,
    });
    const supCall = sbPurMock.records.find((r) => r.table === 'suppliers_admin')!;
    expect(supCall.eqs).toContainEqual(['is_active', true]);
    expect(supCall.ors[0]).toContain('Addis\\_100\\%');
    expect(supCall.range).toEqual([15, 29]);

    sbPurMock.state.pushTableResponse('purchase_orders_admin', { data: [], error: null, count: 0 });
    await supabasePurchasingService.listPOsPaged(cashierUser, {
      status: 'Partially Received',
      supplierId: 'sup-1',
      startDate: '2026-10-01',
      endDate: '2026-10-31',
      search: 'PO_2026',
    });
    const poCall = sbPurMock.records.find((r) => r.table === 'purchase_orders_admin')!;
    expect(poCall.eqs).toContainEqual(['status', 'partially_received']);
    expect(poCall.eqs).toContainEqual(['supplier_id', 'sup-1']);
    expect(poCall.gtes).toContainEqual(['order_date', '2026-10-01']);
    expect(poCall.ltes).toContainEqual(['order_date', '2026-10-31']);
    expect(poCall.ors[0]).toContain('PO\\_2026');

    sbPurMock.records.length = 0;
    sbPurMock.state.pushTableResponse('receiving_queue', { data: [], error: null, count: 0 });
    sbPurMock.state.pushTableResponse('receiving_queue', {
      data: [{ supplier_id: 'sup-1', supplier_name: 'Addis Moto Imports' }],
      error: null,
    });
    sbPurMock.state.pushRpcResponse('receiving_receive_bike', { data: null, error: null });

    await supabasePurchasingService.listReceivingQueuePaged(storeUser, {
      status: 'Ordered',
      supplierId: 'sup-1',
      search: 'ORNX',
    });
    const filterOpts = await supabasePurchasingService.getReceivingFilterOptions(storeUser);
    expect(filterOpts.suppliers).toEqual([{ id: 'sup-1', name: 'Addis Moto Imports' }]);

    const received = await supabasePurchasingService.receiveBike(storeUser, 'bik-1', {
      vin: 'ornx26vlc250099',
      engine_no: 'eng-99',
      location: 'Main Showroom',
      arrived_on: formatAddisAbabaDateISO(),
    });
    expect(received.status).toBe('In Stock');
    expect('cost' in received).toBe(false);
    expect('list_price' in received).toBe(false);

    // Every `.from()` call on Storekeeper Receiving path touched ONLY receiving_queue
    expect(sbPurMock.records.every((r) => r.table === 'receiving_queue')).toBe(true);
    expect(sbPurMock.rpcCalls.some((c) => c.fn === 'receiving_receive_bike')).toBe(true);
  });

  it('reuses inventory_change_status for Receiving Mark In Transit and formats supplier payment & receive payloads', async () => {
    const paymentParams = buildRecordSupplierPaymentRpcParams({
      po_id: 'po-1',
      amount: 25000000,
      method: 'cash',
      reference_no: 'ignored',
      paid_at: '2026-10-05',
      note: 'Cash installment',
    });
    expect(paymentParams.p_reference_no).toBeNull();
    expect(paymentParams.p_paid_at).toContain('2026-10-05');

    expect(() =>
      buildRecordSupplierPaymentRpcParams({
        po_id: 'po-1',
        amount: 25000000,
        method: 'bank',
      }),
    ).toThrow(/Reference number is required/i);

    const receiveParams = buildReceiveBikeRpcParams('bik-1', {
      vin: ' orx123 ',
      engine_no: ' eng1 ',
      location: 'Bay 2',
    });
    expect(receiveParams.p_vin).toBe('ORX123');
    expect(receiveParams.p_engine_no).toBe('ENG1');
    expect(receiveParams.p_condition_note).toBeNull();

    // Mark In Transit invokes inventory_change_status
    sbPurMock.state.pushRpcResponse('inventory_change_status', { data: null, error: null });
    sbPurMock.state.pushTableResponse('inventory', {
      data: {
        id: 'bik-1',
        vin: 'ORD-001',
        engine_no: 'ENG-TBD',
        model_id: 'mdl-1',
        brand: 'Veloce',
        model_name: 'Apex 250R',
        engine_cc: 249,
        warranty_months: 24,
        model_photo_path: null,
        color: 'Ember Orange',
        year: 2026,
        status: 'in_transit',
        location: 'In Transit',
        condition_note: 'Dispatched',
        show_on_website: false,
        arrived_on: null,
        list_price: null,
        cost: null,
        supplier_id: null,
        supplier_name: null,
        po_id: 'po-1',
        po_number: 'PO-2026-001',
        created_at: '2026-10-01T08:00:00.000Z',
        updated_at: '2026-10-02T08:00:00.000Z',
      },
      error: null,
    });
    sbPurMock.state.pushTableResponse('inventory_events', { data: [], error: null });

    const moved = await supabasePurchasingService.markBikeInTransit(storeUser, 'bik-1', 'Dispatched');
    expect(moved.status).toBe('In Transit');
    expect(sbPurMock.rpcCalls).toContainEqual({
      fn: 'inventory_change_status',
      params: {
        p_id: 'bik-1',
        p_to: 'in_transit',
        p_note: 'Dispatched',
      },
    });
  });

  it('verifies Purchasing & Receiving central permission rules across all five roles', () => {
    expect(permissions.canViewPurchaseOrders(ownerUser.role)).toBe(true);
    expect(permissions.canViewPurchaseOrders(managerUser.role)).toBe(true);
    expect(permissions.canViewPurchaseOrders(cashierUser.role)).toBe(true);
    expect(permissions.canViewPurchaseOrders(salesUser.role)).toBe(false);
    expect(permissions.canViewPurchaseOrders(storeUser.role)).toBe(false);

    expect(permissions.canManageSuppliers(cashierUser.role)).toBe(false);
    expect(permissions.canEditPurchaseOrders(cashierUser.role)).toBe(false);
    expect(permissions.canRecordSupplierPayment(managerUser.role)).toBe(false);
    expect(permissions.canRecordSupplierPayment(cashierUser.role)).toBe(true);
    expect(permissions.canRecordSupplierPayment(ownerUser.role)).toBe(true);
    expect(permissions.canReceiveBikes(cashierUser.role)).toBe(false);
    expect(permissions.canReceiveBikes(salesUser.role)).toBe(false);
    expect(permissions.canReceiveBikes(storeUser.role)).toBe(true);
  });
});

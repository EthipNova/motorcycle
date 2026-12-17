import { beforeEach, describe, expect, it, vi } from 'vitest';

interface QueryCallRecord {
  table: string;
  selectCols?: string;
  selectOpts?: unknown;
  eqs: [string, unknown][];
  ors: string[];
  orders: { col: string; opts: unknown }[];
  range?: [number, number];
  maybeSingle?: boolean;
}

const sbInvMock = vi.hoisted(() => {
  const records: QueryCallRecord[] = [];
  const rpcCalls: { fn: string; params: Record<string, unknown> }[] = [];

  const state = {
    tableResponses: new Map<string, { data: unknown; error: unknown; count?: number | null }>(),
    rpcResponses: new Map<string, { data: unknown; error: unknown }>(),
    signOutCalls: 0,
    reset() {
      records.length = 0;
      rpcCalls.length = 0;
      this.tableResponses.clear();
      this.rpcResponses.clear();
      this.signOutCalls = 0;
    },
  };

  function makeBuilder(table: string) {
    const rec: QueryCallRecord = {
      table,
      eqs: [],
      ors: [],
      orders: [],
    };
    records.push(rec);

    const resolve = async () => {
      return state.tableResponses.get(table) ?? { data: [], error: null, count: 0 };
    };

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
        return resolve();
      },
      then<TResult1 = { data: unknown; error: unknown; count?: number | null }>(
        onfulfilled?:
          | ((value: { data: unknown; error: unknown; count?: number | null }) => TResult1 | PromiseLike<TResult1>)
          | null,
      ) {
        return resolve().then(onfulfilled ?? undefined);
      },
    };
    return builder;
  }

  const client = {
    from: vi.fn((table: string) => makeBuilder(table)),
    rpc: vi.fn(async (fn: string, params: Record<string, unknown>) => {
      rpcCalls.push({ fn, params });
      return state.rpcResponses.get(fn) ?? { data: null, error: null };
    }),
    auth: {
      signOut: vi.fn(async () => {
        state.signOutCalls += 1;
        return { error: null };
      }),
    },
  };

  return { state, records, rpcCalls, client };
});

vi.mock('@/lib/supabase', () => ({
  supabase: sbInvMock.client,
}));

import {
  buildAddBikeRpcPayload,
  buildUpdateBikeChanges,
  escapeIlikePattern,
  fromDbBikeStatus,
  mapInventoryEventRow,
  mapInventoryRowToDTO,
  mapSupabaseInventoryError,
  toDbBikeStatus,
  type DbInventoryRow,
} from '@/services/supabase/inventoryMapper';
import { supabaseMotorcycleService } from '@/services/supabase/inventoryService';
import { getStatusTransitionOptions } from '@/services/mock/rules/lifecycle';
import { useAuthStore } from '@/store/authStore';
import type { SafeUser } from '@/types';

const STORE_ACTOR: SafeUser = {
  id: 'uuid-store',
  name: 'Storekeeper User',
  email: 'store@ornix.et',
  username: 'store',
  phone: '',
  role: 'storekeeper',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

const MANAGER_ACTOR: SafeUser = {
  id: 'uuid-manager',
  name: 'Manager User',
  email: 'manager@ornix.et',
  username: 'manager',
  phone: '',
  role: 'manager',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

const OWNER_ACTOR: SafeUser = {
  id: 'uuid-owner',
  name: 'Owner User',
  email: 'owner@ornix.et',
  username: 'owner',
  phone: '',
  role: 'owner',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

const SAMPLE_DB_ROW: DbInventoryRow = {
  id: 'bike-uuid-1',
  vin: 'ORNX26VLC250001',
  engine_no: 'ENG-VLC-1001',
  model_id: 'mdl-uuid-1',
  brand: 'Veloce',
  model_name: 'Apex 250R',
  engine_cc: 249,
  warranty_months: 24,
  model_photo_path: 'bike:sport:Ember Orange:side',
  color: 'Ember Orange',
  year: 2026,
  status: 'in_stock',
  location: 'Main Showroom',
  condition_note: 'Fresh crate arrival',
  show_on_website: true,
  arrived_on: '2026-10-01',
  list_price: 45000000,
  cost: 35000000,
  supplier_id: 'sup-uuid-1',
  supplier_name: 'Addis Moto Imports',
  po_id: 'po-uuid-1',
  po_number: 'PO-2026-001',
  created_at: '2026-10-01T08:00:00.000Z',
  updated_at: '2026-10-01T09:00:00.000Z',
};

describe('Supabase Inventory Mapper, Query Builder, RPC Payloads & Error Handling', () => {
  beforeEach(() => {
    sbInvMock.state.reset();
    useAuthStore.setState({ user: OWNER_ACTOR, initialized: true, sessionExpiredMessage: null });
  });

  it('maps DB status values, minor-unit money, null-masked columns, events, and wildcard escaping', () => {
    expect(fromDbBikeStatus('in_transit')).toBe('In Transit');
    expect(fromDbBikeStatus('in_stock')).toBe('In Stock');
    expect(toDbBikeStatus('In Stock')).toBe('in_stock');
    expect(toDbBikeStatus('Workshop')).toBe('workshop');

    // Full Owner/Manager row preserves minor-unit money without scaling
    const ownerDto = mapInventoryRowToDTO(SAMPLE_DB_ROW);
    expect(ownerDto.status).toBe('In Stock');
    expect('list_price' in ownerDto && ownerDto.list_price).toBe(45000000);
    expect('cost' in ownerDto && ownerDto.cost).toBe(35000000);
    expect(ownerDto.attachments).toEqual([]);

    // Storekeeper DB row has null list_price & null cost -> keys must be omitted (not 0)
    const storeDto = mapInventoryRowToDTO({
      ...SAMPLE_DB_ROW,
      list_price: null,
      cost: null,
      supplier_id: null,
      supplier_name: null,
      po_id: null,
      po_number: null,
    });
    expect('list_price' in storeDto).toBe(false);
    expect('cost' in storeDto).toBe(false);
    expect('supplier_id' in storeDto).toBe(false);
    expect('po_id' in storeDto).toBe(false);

    const evt = mapInventoryEventRow({
      id: 'evt-1',
      motorcycle_id: 'bike-uuid-1',
      from_status: 'in_transit',
      to_status: 'in_stock',
      note: 'Arrived cleanly',
      created_at: '2026-10-01T08:30:00.000Z',
      changed_by_name: 'Yohannes Girma',
    });
    expect(evt.from_status).toBe('In Transit');
    expect(evt.to_status).toBe('In Stock');
    expect(evt.changed_by_name).toBe('Yohannes Girma');

    // Escapes %, _, \ and strips PostgREST delimiter characters (, )
    expect(escapeIlikePattern(' 100%_test\\a,(b) ')).toBe('100\\%\\_test\\\\a  b ');
  });

  it('builds server-side query filters, escaped ilike search, sorting, range pagination & lookups', async () => {
    sbInvMock.state.tableResponses.set('inventory', {
      data: [SAMPLE_DB_ROW],
      error: null,
      count: 42,
    });

    const paged = await supabaseMotorcycleService.listPaged(OWNER_ACTOR, {
      status: 'In Stock',
      brand: 'Veloce',
      location: 'Main Showroom',
      year: 2026,
      search: 'VLC_25%01',
      sortBy: 'list_price',
      sortDir: 'asc',
      page: 1,
      pageSize: 15,
    });

    expect(paged.totalCount).toBe(42);
    expect(paged.items).toHaveLength(1);
    const call = sbInvMock.records[0];
    expect(call.table).toBe('inventory');
    expect(call.selectOpts).toEqual({ count: 'exact' });
    expect(call.eqs).toEqual([
      ['status', 'in_stock'],
      ['brand', 'Veloce'],
      ['location', 'Main Showroom'],
      ['year', 2026],
    ]);
    expect(call.ors).toEqual(['vin.ilike.%VLC\\_25\\%01%,engine_no.ilike.%VLC\\_25\\%01%']);
    expect(call.orders[0]).toEqual({ col: 'list_price', opts: { ascending: true, nullsFirst: false } });
    expect(call.range).toEqual([15, 29]);

    sbInvMock.state.tableResponses.set('models_lookup', {
      data: [
        {
          id: 'mdl-1',
          brand: 'Veloce',
          name: 'Apex 250R',
          engine_cc: 249,
          warranty_months: 24,
          photo_path: null,
          is_active: true,
          default_price: null,
        },
      ],
      error: null,
    });
    sbInvMock.state.tableResponses.set('suppliers_lookup', {
      data: [{ id: 'sup-1', name: 'Addis Moto', is_active: true }],
      error: null,
    });
    sbInvMock.state.tableResponses.set('po_lookup', {
      data: [
        { id: 'po-1', po_number: 'PO-1', supplier_id: 'sup-1', supplier_name: 'Addis Moto', status: 'ordered', order_date: '2026-10-01' },
        { id: 'po-2', po_number: 'PO-2', supplier_id: 'sup-1', supplier_name: 'Addis Moto', status: 'cancelled', order_date: '2026-10-01' },
      ],
      error: null,
    });
    sbInvMock.state.tableResponses.set('po_lines_lookup', {
      data: [{ id: 'pol-1', po_id: 'po-1', model_id: 'mdl-1', quantity: 5, unit_cost: null, registered: 1 }],
      error: null,
    });

    const lookups = await supabaseMotorcycleService.getFormLookups(STORE_ACTOR);
    expect(lookups.models).toHaveLength(1);
    expect('default_price' in lookups.models[0]).toBe(false);
    expect(lookups.purchaseOrders.map((p) => p.id)).toEqual(['po-1']);
    expect('unit_cost' in lookups.poLines[0]).toBe(false);
  });

  it('enforces Storekeeper vs Owner/Manager RPC payloads and minimal diff updates', async () => {
    // Storekeeper must choose a PO
    expect(() =>
      buildAddBikeRpcPayload('storekeeper', {
        model_id: 'mdl-1',
        vin: 'ornx99',
        engine_no: 'eng99',
        color: 'Black',
        year: 2026,
        status: 'In Stock',
        location: 'Warehouse',
        show_on_website: true,
        cost: 123,
        list_price: 456,
      }),
    ).toThrow(/Storekeeper must select a Purchase Order/i);

    // Storekeeper never sends cost, list_price, supplier_id, or show_on_website=true
    const storePayload = buildAddBikeRpcPayload('storekeeper', {
      model_id: 'mdl-1',
      po_id: 'po-uuid-1',
      supplier_id: 'sup-uuid-1',
      vin: 'ornx99',
      engine_no: 'eng99',
      color: 'Black',
      year: 2026,
      status: 'In Transit',
      location: 'Customs Warehouse',
      show_on_website: true,
      cost: 99999,
      list_price: 123456,
    });
    expect('p_cost' in storePayload).toBe(false);
    expect('p_list_price' in storePayload).toBe(false);
    expect('p_supplier_id' in storePayload).toBe(false);
    expect(storePayload.p_po_id).toBe('po-uuid-1');
    expect(storePayload.p_show_on_website).toBe(false);
    expect(storePayload.p_status).toBe('in_transit');

    // Manager sends cost & price in minor units
    const managerPayload = buildAddBikeRpcPayload('manager', {
      model_id: 'mdl-1',
      vin: 'ornx88',
      engine_no: 'eng88',
      color: 'Red',
      year: 2026,
      status: 'In Stock',
      location: 'Main Showroom',
      show_on_website: true,
      cost: 35000000,
      list_price: 45000000,
    });
    expect(managerPayload.p_cost).toBe(35000000);
    expect(managerPayload.p_list_price).toBe(45000000);
    expect(managerPayload.p_show_on_website).toBe(true);

    // Storekeeper update allowlist & minimal diff
    expect(() =>
      buildUpdateBikeChanges('storekeeper', { vin: 'NEWVIN' }),
    ).toThrow(/permission/i);
    expect(() =>
      buildUpdateBikeChanges('storekeeper', { cost: 100 }),
    ).toThrow(/permission/i);

    const storeChanges = buildUpdateBikeChanges(
      'storekeeper',
      { color: 'Matte Graphite', location: 'Showroom B' },
      mapInventoryRowToDTO(SAMPLE_DB_ROW),
    );
    expect(storeChanges).toEqual({ color: 'Matte Graphite', location: 'Showroom B' });

    const noChanges = buildUpdateBikeChanges(
      'owner',
      { location: 'Main Showroom', vin: 'ornx26vlc250001' },
      mapInventoryRowToDTO(SAMPLE_DB_ROW),
    );
    expect(noChanges).toEqual({});

    // Supabase status transitions allow only Ordered->In Transit/In Stock, In Transit->In Stock, Workshop->In Stock
    const fromInStock = getStatusTransitionOptions('In Stock', 'supabase');
    expect(fromInStock.every((o) => !o.allowed)).toBe(true);
    const fromWorkshop = getStatusTransitionOptions('Workshop', 'supabase');
    expect(fromWorkshop.filter((o) => o.allowed).map((o) => o.status)).toEqual(['In Stock']);

    // Service RPC invocation for add/update/status
    sbInvMock.state.rpcResponses.set('inventory_add_bike', { data: 'bike-uuid-1', error: null });
    sbInvMock.state.tableResponses.set('inventory', { data: SAMPLE_DB_ROW, error: null });
    const added = await supabaseMotorcycleService.create(STORE_ACTOR, {
      model_id: 'mdl-uuid-1',
      po_id: 'po-uuid-1',
      vin: 'ORNX26VLC250001',
      engine_no: 'ENG-VLC-1001',
      color: 'Ember Orange',
      year: 2026,
      status: 'In Stock',
      location: 'Main Showroom',
      show_on_website: false,
    });
    expect(added.id).toBe('bike-uuid-1');
    expect(sbInvMock.rpcCalls[0].fn).toBe('inventory_add_bike');
    expect('p_cost' in sbInvMock.rpcCalls[0].params).toBe(false);
    expect('p_list_price' in sbInvMock.rpcCalls[0].params).toBe(false);

    sbInvMock.state.rpcResponses.set('inventory_change_status', { data: null, error: null });
    sbInvMock.state.tableResponses.set('inventory_events', { data: [], error: null });
    await supabaseMotorcycleService.changeStatus(MANAGER_ACTOR, 'bike-uuid-1', 'In Stock', 'Ready');
    expect(sbInvMock.rpcCalls[1]).toEqual({
      fn: 'inventory_change_status',
      params: { p_id: 'bike-uuid-1', p_to: 'in_stock', p_note: 'Ready' },
    });
  });

  it('maps database error codes cleanly and triggers session expiry on 401/PGRST301', async () => {
    expect(mapSupabaseInventoryError({ code: '42501', message: 'permission denied for table x' }).status).toBe(403);

    const dupVinErr = mapSupabaseInventoryError({
      code: '23505',
      message: 'duplicate key value violates unique constraint motorcycles_vin_key',
    });
    expect(dupVinErr.status).toBe(409);
    expect(dupVinErr.field).toBe('vin');

    const ruleErr = mapSupabaseInventoryError({
      code: '23514',
      message: 'Storekeeper must select a Purchase Order.',
    });
    expect(ruleErr.status).toBe(400);
    expect(ruleErr.message).toBe('Storekeeper must select a Purchase Order.');

    const rawSqlLeakCheck = mapSupabaseInventoryError({
      code: '23514',
      message: 'new row for relation "motorcycles" violates check constraint "chk_cost"',
    });
    expect(rawSqlLeakCheck.message).not.toMatch(/relation|constraint/i);

    expect(mapSupabaseInventoryError({ code: '23503', message: 'fk' }).status).toBe(400);
    expect(mapSupabaseInventoryError({ code: 'P0002', message: 'not found' }).status).toBe(404);

    // PGRST301 / 401 during live query triggers signOut & sessionExpiredMessage
    sbInvMock.state.tableResponses.set('inventory', {
      data: null,
      error: { code: 'PGRST301', message: 'JWT expired' },
    });

    await expect(supabaseMotorcycleService.listPaged(OWNER_ACTOR, {})).rejects.toThrow(
      /session has expired/i,
    );
    expect(sbInvMock.state.signOutCalls).toBe(1);
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().sessionExpiredMessage).toMatch(/session has expired/i);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SafeUser } from '@/types';
import { ServiceError } from '@/services/mock/store';
import { canAccessRoute, permissions } from '@/config/permissions';

interface QueryCallRecord {
  table: string;
  selectCols?: string;
  selectOpts?: unknown;
  eqs: [string, unknown][];
  ins: [string, unknown[]][];
  gts: [string, unknown][];
  gtes: [string, unknown][];
  ltes: [string, unknown][];
  ors: string[];
  orders: { col: string; opts: unknown }[];
  range?: [number, number];
  maybeSingle?: boolean;
}

const sbRetMock = vi.hoisted(() => {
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
      ins: [],
      gts: [],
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
      in(col: string, vals: unknown[]) {
        rec.ins.push([col, vals]);
        return builder;
      },
      gt(col: string, val: unknown) {
        rec.gts.push([col, val]);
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
      then<TResult1 = { data: unknown; error: unknown; count?: number | null }>(
        onfulfilled?:
          | ((value: {
              data: unknown;
              error: unknown;
              count?: number | null;
            }) => TResult1 | PromiseLike<TResult1>)
          | null,
      ) {
        return Promise.resolve(nextTable(table)).then(onfulfilled ?? undefined);
      },
    };
    return builder;
  }

  return {
    records,
    rpcCalls,
    state,
    client: {
      auth: { signOut: vi.fn(async () => ({ error: null })) },
      from: vi.fn((table: string) => makeBuilder(table)),
      rpc: vi.fn(async (fn: string, params: Record<string, unknown>) => {
        rpcCalls.push({ fn, params });
        return nextRpc(fn);
      }),
    },
  };
});

vi.mock('@/lib/supabase', () => ({
  supabase: sbRetMock.client,
}));

import {
  buildAddWarrantyClaimRpcParams,
  buildDecideReturnRpcParams,
  buildInspectReturnRpcParams,
  buildRequestReturnRpcParams,
  buildUpdateWarrantyClaimRpcParams,
  getReturnStatusDisplayLabel,
  mapReturnAdminRowToDTO,
  mapReturnStoreQueueRowToDTO,
  mapSupabaseReturnError,
  mapSupabaseWarrantyError,
  mapWarrantyAdminRowToDTO,
  type DbReturnAdminRow,
  type DbReturnStoreQueueRow,
  type DbWarrantyAdminRow,
  type DbWarrantyClaimAdminRow,
} from '@/services/supabase/returnsAndWarrantyMapper';
import {
  supabaseReturnService,
  supabaseWarrantyService,
} from '@/services/supabase/returnsAndWarrantyService';

const managerActor: SafeUser = {
  id: 'uuid-manager',
  name: 'Selamawit Tadesse',
  email: 'manager@ornix.et',
  username: 'manager',
  phone: '+251911000002',
  role: 'manager',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

const salesActor: SafeUser = {
  id: 'uuid-sales',
  name: 'Bereket Alemu',
  email: 'sales@ornix.et',
  username: 'sales',
  phone: '+251911000003',
  role: 'sales',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

const storeActor: SafeUser = {
  id: 'uuid-store',
  name: 'Yohannes Girma',
  email: 'store@ornix.et',
  username: 'storekeeper',
  phone: '+251911000005',
  role: 'storekeeper',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

function makeReturnRow(overrides: Partial<DbReturnAdminRow> = {}): DbReturnAdminRow {
  return {
    id: 'ret-uuid-12345678',
    sale_id: 'sale-uuid-1',
    sale_no: 'SL-2026-0001',
    customer_id: 'cust-uuid-1',
    customer_name: 'Abebe Kebede',
    customer_phone: '+251911000011',
    brand: 'Veloce',
    model_name: 'Apex 250R',
    color: 'Ember Orange',
    year: 2026,
    vin: 'ORNX26VLC250001',
    reason: 'Electrical fault',
    bike_condition: 'Odometer 12km, scratch free',
    refund_amount: 48500000,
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
    sale_final_price: 48500000,
    sale_net_paid: 48500000,
    exchange_sale_id: null,
    exchange_sale_no: null,
    created_at: '2026-10-03T08:00:00.000Z',
    created_on: '2026-10-03',
    updated_at: '2026-10-03T08:00:00.000Z',
    ...overrides,
  };
}

function makeWarrantyRow(overrides: Partial<DbWarrantyAdminRow> = {}): DbWarrantyAdminRow {
  return {
    id: 'war-uuid-1234',
    sale_id: 'sale-uuid-1',
    sale_no: 'SL-2026-0001',
    customer_id: 'cust-uuid-1',
    customer_name: 'Abebe Kebede',
    customer_phone: '+251911000011',
    brand: 'Veloce',
    model_name: 'Apex 250R',
    color: 'Ember Orange',
    year: 2026,
    vin: 'ORNX26VLC250001',
    start_date: '2026-10-01',
    end_date: '2028-10-01',
    terms: '24 months engine & transmission coverage.',
    status: 'active',
    effective_status: 'expired',
    days_remaining: 0,
    voided_at: null,
    void_reason: null,
    voided_by_return_id: null,
    claims_count: 1,
    open_claims_count: 1,
    created_at: '2026-10-01T08:00:00.000Z',
    ...overrides,
  };
}

describe('Supabase Returns & Warranty mappers, payloads, errors, queue isolation & RBAC', () => {
  beforeEach(() => {
    sbRetMock.state.reset();
  });

  it('maps returns_admin, returns_store_queue (no money/customer), warranties_admin effective_status & claims', () => {
    const retDto = mapReturnAdminRowToDTO(makeReturnRow({ status: 'approved', inspection_result: 'workshop' }));
    expect(retDto.status).toBe('Approved');
    expect(getReturnStatusDisplayLabel('Pending')).toBe('Pending approval');
    expect(getReturnStatusDisplayLabel('Approved')).toBe('Approved: awaiting inspection');
    expect(getReturnStatusDisplayLabel('Completed')).toBe('Completed');
    expect(getReturnStatusDisplayLabel('Rejected')).toBe('Rejected');
    expect(retDto.inspection_outcome).toBe('Workshop');
    expect(retDto.sale_status).toBe('Completed');

    const storeRow: DbReturnStoreQueueRow = {
      id: 'ret-uuid-12345678',
      vin: 'ORNX26VLC250001',
      brand: 'Veloce',
      model_name: 'Apex 250R',
      color: 'Ember Orange',
      year: 2026,
      bike_condition: 'Odometer 12km',
      status: 'approved',
      approved_at: '2026-10-04T09:00:00.000Z',
      inspection_note: null,
      inspection_result: null,
      inspected_at: null,
      completed_at: null,
      created_at: '2026-10-03T08:00:00.000Z',
      bike_status: 'returned',
    };
    const storeDto = mapReturnStoreQueueRowToDTO(storeRow);
    expect(storeDto.bike_status).toBe('Returned');
    expect('refund_amount' in storeDto).toBe(false);
    expect('customer_name' in storeDto).toBe(false);
    expect('customer_phone' in storeDto).toBe(false);

    const claimRow: DbWarrantyClaimAdminRow = {
      id: 'clm-1',
      warranty_id: 'war-uuid-1234',
      claim_date: '2026-10-05',
      issue: 'Stator replacement',
      status: 'in_review',
      resolution_note: 'Checking stock',
      recorded_by_name: 'Selamawit Tadesse',
      created_at: '2026-10-05T10:00:00.000Z',
      updated_at: '2026-10-05T11:00:00.000Z',
    };
    const warDto = mapWarrantyAdminRowToDTO(
      makeWarrantyRow({ status: 'active', effective_status: 'expired' }),
      [claimRow],
    );
    // Must use effective_status (`expired`), not raw status (`active`)
    expect(warDto.status).toBe('Expired');
    expect(warDto.claims[0].status).toBe('In Review');
    expect(warDto.claims[0].logged_by_name).toBe('Selamawit Tadesse');
  });

  it('maps Postgres error codes, all 11 hint fields, and detail paid=<minor> limit', () => {
    const onExpired = vi.fn();

    const refundTooHigh = mapSupabaseReturnError(
      {
        code: '23514',
        message: 'Refund exceeds net paid.',
        hint: 'refund_amount',
        detail: 'paid=15000000',
      },
      onExpired,
    );
    expect(refundTooHigh.status).toBe(400);
    expect(refundTooHigh.field).toBe('refund_amount');
    expect(refundTooHigh.message).toContain('Maximum refundable:');
    expect(refundTooHigh.message).toContain('150,000');

    const hintFields = [
      'reason',
      'condition',
      'refund_amount',
      'refund_method',
      'refund_reference_no',
      'note',
      'result',
      'issue',
      'claim_date',
      'status',
      'resolution_note',
    ] as const;

    for (const h of hintFields) {
      const err = mapSupabaseWarrantyError({ code: '23514', message: `Invalid ${h}`, hint: h }, onExpired);
      expect(err.field).toBe(h);
    }

    expect(mapSupabaseReturnError({ code: '23505', message: 'dup' }, onExpired).status).toBe(409);
    expect(mapSupabaseReturnError({ code: '42501', message: 'denied' }, onExpired).status).toBe(403);
    expect(mapSupabaseReturnError({ code: 'P0002', message: 'missing' }, onExpired).status).toBe(404);
    expect(mapSupabaseReturnError({ code: '22P02', message: 'invalid' }, onExpired).status).toBe(400);

    mapSupabaseWarrantyError({ code: 'PGRST301', message: 'JWT expired' }, onExpired);
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it('builds RPC payloads for completed vs reservation returns, cash vs bank approvals, reject, inspect, and claims', () => {
    const completedReq = buildRequestReturnRpcParams({
      sale_id: 'sale-1',
      reason: 'Customer return',
      condition: 'Good condition',
      refund_amount: 10000000,
      refund_method: 'bank',
      is_exchange: true,
    });
    expect(completedReq).toEqual({
      p_sale_id: 'sale-1',
      p_reason: 'Customer return',
      p_condition: 'Good condition',
      p_refund_amount: 10000000,
      p_refund_method: 'bank',
      p_is_exchange: true,
    });

    const reservationReq = buildRequestReturnRpcParams({
      sale_id: 'sale-2',
      reason: 'Deposit cancel',
      refund_amount: 5000000,
      refund_method: 'cash',
      is_exchange: false,
    });
    expect(reservationReq.p_condition).toBeNull();

    const zeroRefundReq = buildRequestReturnRpcParams({
      sale_id: 'sale-3',
      reason: 'Zero refund swap',
      refund_amount: 0,
      is_exchange: true,
    });
    expect(zeroRefundReq.p_refund_method).toBeNull();

    const approveCash = buildDecideReturnRpcParams('ret-1', true, {});
    expect(approveCash).toEqual({
      p_return_id: 'ret-1',
      p_approve: true,
      p_note: null,
      p_refund_reference_no: null,
    });

    const approveBank = buildDecideReturnRpcParams('ret-1', true, {
      refund_reference_no: 'CBE-REF-88',
      note: 'Verified receipt',
    });
    expect(approveBank.p_refund_reference_no).toBe('CBE-REF-88');

    expect(() => buildDecideReturnRpcParams('ret-1', false, {})).toThrowError(ServiceError);
    expect(() => buildInspectReturnRpcParams('ret-1', 'Workshop', '')).toThrowError(ServiceError);
    expect(buildInspectReturnRpcParams('ret-1', 'In Stock', '')).toEqual({
      p_return_id: 'ret-1',
      p_result: 'in_stock',
      p_note: null,
    });

    expect(buildAddWarrantyClaimRpcParams('war-1', { date: '2026-10-05', issue: 'Fork seal' })).toEqual({
      p_warranty_id: 'war-1',
      p_issue: 'Fork seal',
      p_claim_date: '2026-10-05',
    });
    expect(() =>
      buildUpdateWarrantyClaimRpcParams('clm-1', { status: 'Resolved', resolution_note: ' ' }),
    ).toThrowError(ServiceError);
  });

  it('builds escaped/digit queries on returns_admin and warranties_admin, and isolates Storekeeper to returns_store_queue', async () => {
    sbRetMock.state.pushTableResponse('returns_admin', {
      data: [makeReturnRow()],
      error: null,
      count: 1,
    });

    const mgrList = await supabaseReturnService.listPaged(managerActor, {
      status: 'Pending',
      startDate: '2026-10-01',
      endDate: '2026-10-31',
      search: '0001',
      page: 0,
      pageSize: 15,
    });
    expect(mgrList.totalCount).toBe(1);
    const rq = sbRetMock.records[0];
    expect(rq.table).toBe('returns_admin');
    expect(rq.eqs).toEqual([['status', 'pending']]);
    expect(rq.gtes).toEqual([['created_on', '2026-10-01']]);
    expect(rq.ltes).toEqual([['created_on', '2026-10-31']]);
    expect(rq.ors[0]).toContain('sale_no.eq.0001');

    // Storekeeper queries ONLY returns_store_queue and never selects refund or customer columns
    sbRetMock.state.pushTableResponse('returns_store_queue', { data: [], error: null, count: 0 });
    await supabaseReturnService.listPaged(storeActor, { status: 'Approved', page: 0, pageSize: 15 });
    const sq = sbRetMock.records[1];
    expect(sq.table).toBe('returns_store_queue');
    expect(sq.selectCols).not.toContain('refund_amount');
    expect(sq.selectCols).not.toContain('customer_name');
    expect(sq.selectCols).not.toContain('customer_phone');

    sbRetMock.state.pushTableResponse('warranties_admin', {
      data: [makeWarrantyRow()],
      error: null,
      count: 1,
    });
    await supabaseWarrantyService.listPaged(managerActor, {
      status: 'Expired',
      search: '50%_Abebe',
      sortBy: 'effective_status',
      sortDir: 'asc',
    });
    const wq = sbRetMock.records[2];
    expect(wq.table).toBe('warranties_admin');
    expect(wq.eqs).toEqual([['effective_status', 'expired']]);
    expect(wq.ors[0]).toContain('50\\%\\_Abebe');
    expect(wq.orders[0]).toEqual({ col: 'effective_status', opts: { ascending: true } });
  });

  it('handles approveReturn for completed vs reservation sales and executes returns_link_exchange', async () => {
    // Completed sale approval -> awaiting_inspection: true, fetches refund payment & voided warranty
    sbRetMock.state.pushRpcResponse('returns_decide', {
      data: {
        return_id: 'ret-1',
        status: 'approved',
        awaiting_inspection: true,
        refund_receipt_no: 'RCP-REF-1',
        bike_status: 'returned',
        warranty_voided: true,
      },
      error: null,
    });
    sbRetMock.state.pushTableResponse('returns_admin', {
      data: makeReturnRow({ id: 'ret-1', status: 'approved', sale_status: 'cancelled' }),
      error: null,
    });
    sbRetMock.state.pushTableResponse('sale_payments', {
      data: {
        id: 'pay-ref-1',
        receipt_no: 'RCP-REF-1',
        sale_id: 'sale-uuid-1',
        sale_no: 'SL-2026-0001',
        customer_id: 'cust-uuid-1',
        customer_name: 'Abebe Kebede',
        brand: 'Veloce',
        model_name: 'Apex 250R',
        vin: 'ORNX26VLC250001',
        amount: -48500000,
        method: 'bank',
        reference_no: 'CBE-REF-1',
        paid_at: '2026-10-04T10:00:00.000Z',
        paid_on: '2026-10-04',
        note: 'Refund',
        return_id: 'ret-1',
        is_refund: true,
        received_by_name: 'Selamawit Tadesse',
        balance_after: 0,
      },
      error: null,
    });
    sbRetMock.state.pushTableResponse('warranties_admin', {
      data: makeWarrantyRow({ effective_status: 'voided', voided_by_return_id: 'ret-1' }),
      error: null,
    });

    const completedEffects = await supabaseReturnService.approveReturn(managerActor, 'ret-1', {
      refund_reference_no: 'CBE-REF-1',
    });
    expect(completedEffects.awaiting_inspection).toBe(true);
    expect(completedEffects.bike_new_status).toBe('Returned');
    expect(completedEffects.refund_payment?.amount).toBe(-48500000);
    expect(completedEffects.voided_warranty?.status).toBe('Voided');

    // Reservation approval -> completed immediately, bike returns straight to In Stock
    sbRetMock.state.pushRpcResponse('returns_decide', {
      data: {
        return_id: 'ret-2',
        status: 'completed',
        awaiting_inspection: false,
        refund_receipt_no: 'RCP-REF-2',
        bike_status: 'in_stock',
        warranty_voided: false,
      },
      error: null,
    });
    sbRetMock.state.pushTableResponse('returns_admin', {
      data: makeReturnRow({
        id: 'ret-2',
        status: 'completed',
        sale_status: 'cancelled',
      }),
      error: null,
    });
    sbRetMock.state.pushTableResponse('sale_payments', { data: null, error: null });

    const resEffects = await supabaseReturnService.approveReturn(managerActor, 'ret-2', {
      refund_reference_no: 'CASH',
    });
    expect(resEffects.awaiting_inspection).toBe(false);
    expect(resEffects.bike_new_status).toBe('In Stock');
    expect(resEffects.return_record.status).toBe('Completed');

    // Exchange link RPC
    sbRetMock.state.pushRpcResponse('returns_link_exchange', { data: null, error: null });
    sbRetMock.state.pushTableResponse('returns_admin', {
      data: makeReturnRow({
        id: 'ret-1',
        status: 'approved',
        exchange_sale_id: 'sale-ex-9',
        exchange_sale_no: 'SL-2026-0099',
      }),
      error: null,
    });
    const linked = await supabaseReturnService.linkExchangeSale(salesActor, 'ret-1', 'sale-ex-9');
    expect(linked.exchange_sale_id).toBe('sale-ex-9');
    expect(sbRetMock.rpcCalls[sbRetMock.rpcCalls.length - 1]).toEqual({
      fn: 'returns_link_exchange',
      params: { p_return_id: 'ret-1', p_sale_id: 'sale-ex-9' },
    });
  });

  it('enforces Return and Warranty RBAC permissions across all five roles', () => {
    expect(canAccessRoute('owner', 'returns')).toBe(true);
    expect(canAccessRoute('manager', 'returns')).toBe(true);
    expect(canAccessRoute('storekeeper', 'returns')).toBe(true);
    expect(canAccessRoute('sales', 'returns')).toBe(false);
    expect(canAccessRoute('sales', 'returnsNew')).toBe(true);
    expect(canAccessRoute('cashier', 'returns')).toBe(false);
    expect(canAccessRoute('cashier', 'returnsNew')).toBe(false);

    expect(canAccessRoute('owner', 'warranty')).toBe(true);
    expect(canAccessRoute('manager', 'warranty')).toBe(true);
    expect(canAccessRoute('sales', 'warranty')).toBe(false);
    expect(canAccessRoute('cashier', 'warranty')).toBe(false);
    expect(canAccessRoute('storekeeper', 'warranty')).toBe(false);

    expect(permissions.canManageWarranty('sales')).toBe(false);
    expect(permissions.canApproveReturn('storekeeper')).toBe(false);
    expect(permissions.canInspectReturn('sales')).toBe(false);
  });
});

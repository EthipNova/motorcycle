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

const sbSalesMock = vi.hoisted(() => {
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
      auth: {
        signOut: vi.fn(async () => ({ error: null })),
      },
      from: vi.fn((table: string) => makeBuilder(table)),
      rpc: vi.fn(async (fn: string, params: Record<string, unknown>) => {
        rpcCalls.push({ fn, params });
        return nextRpc(fn);
      }),
    },
  };
});

vi.mock('@/lib/supabase', () => ({
  supabase: sbSalesMock.client,
}));

import {
  buildCreateSaleRpcParams,
  buildRecordPaymentRpcParams,
  mapEligibleBikeRowToDTO,
  mapPaymentSummaryResponse,
  mapSaleAdminRowToDTO,
  mapSaleInstallmentRowToStatus,
  mapSalePaymentRowToDTO,
  mapSupabasePaymentError,
  mapSupabaseSaleError,
  type DbSaleAdminRow,
  type DbSaleEligibleBikeRow,
  type DbSaleInstallmentRow,
  type DbSalePaymentRow,
} from '@/services/supabase/salesMapper';
import {
  supabasePaymentService,
  supabaseSalesService,
} from '@/services/supabase/salesService';

const ownerActor: SafeUser = {
  id: 'uuid-owner',
  name: 'Dawit Bekele',
  email: 'owner@ornix.et',
  username: 'owner',
  phone: '+251911000001',
  role: 'owner',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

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

const cashierActor: SafeUser = {
  id: 'uuid-cashier',
  name: 'Tigist Haile',
  email: 'cashier@ornix.et',
  username: 'cashier',
  phone: '+251911000004',
  role: 'cashier',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

function makeSaleRow(overrides: Partial<DbSaleAdminRow> = {}): DbSaleAdminRow {
  return {
    id: 'sale-uuid-1',
    sale_no: 'SL-2026-0001',
    customer_id: 'cust-uuid-1',
    customer_name: 'Abebe Kebede',
    customer_phone: '+251911000011',
    motorcycle_id: 'bike-uuid-1',
    brand: 'Veloce',
    model_name: 'Apex 250R',
    color: 'Ember Orange',
    year: 2026,
    vin: 'ORNX26VLC250001',
    sold_by: 'uuid-sales',
    sold_by_name: 'Bereket Alemu',
    list_price: 48500000,
    discount: 1000000,
    discount_reason: 'Loyalty customer',
    discount_approval: 'approved',
    discount_approved_by_name: 'Dawit Bekele',
    discount_decided_at: '2026-10-01T10:00:00.000Z',
    discount_decision_note: 'Approved',
    final_price: 47500000,
    payment_plan: 'installments',
    status: 'active',
    cancelled_reason: null,
    cancelled_by_name: null,
    cancelled_at: null,
    exchange_of_return_id: null,
    paid: 20000000,
    balance: 27500000,
    receipt_nos: 'RCP-2026-0001',
    overdue_count: 1,
    next_due_date: '2026-10-15',
    warranty_id: null,
    warranty_status: null,
    warranty_end_date: null,
    bike_cost_at_sale: null,
    gross_profit: null,
    created_at: '2026-10-01T09:00:00.000Z',
    created_on: '2026-10-01',
    updated_at: '2026-10-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('Supabase Sales & Payments mappers, payloads, errors & queries', () => {
  beforeEach(() => {
    sbSalesMock.state.reset();
  });

  it('maps sales_admin rows preserving Owner cost/profit only when present and omitting nulls for non-Owners', () => {
    const instRows: DbSaleInstallmentRow[] = [
      { id: 'i1', sale_id: 'sale-uuid-1', installment_no: 1, due_date: '2026-10-10', amount: 13750000, is_paid: true, is_overdue: false },
      { id: 'i2', sale_id: 'sale-uuid-1', installment_no: 2, due_date: '2026-10-15', amount: 13750000, is_paid: false, is_overdue: true },
    ];

    const maskedDto = mapSaleAdminRowToDTO(makeSaleRow({ bike_cost_at_sale: null, gross_profit: null }), instRows);
    expect(maskedDto.status).toBe('Active');
    expect(maskedDto.discount_approval_status).toBe('Approved');
    expect(maskedDto.plan_type).toBe('installments');
    expect(maskedDto.has_overdue_installment).toBe(true);
    expect('bike_cost_at_sale' in maskedDto).toBe(false);
    expect('gross_profit' in maskedDto).toBe(false);
    expect(maskedDto.installment_schedule_status.map((r) => r.state)).toEqual(['Paid', 'Overdue']);

    const ownerDto = mapSaleAdminRowToDTO(
      makeSaleRow({
        status: 'completed',
        payment_plan: 'full',
        paid: 47500000,
        balance: 0,
        overdue_count: 0,
        warranty_id: 'war-uuid-1',
        warranty_status: 'active',
        warranty_end_date: '2028-10-01',
        bike_cost_at_sale: 37500000,
        gross_profit: 10000000,
      }),
    );
    expect(ownerDto.status).toBe('Completed');
    expect(ownerDto.bike_status).toBe('Sold');
    expect(ownerDto.warranty_id).toBe('war-uuid-1');
    expect('bike_cost_at_sale' in ownerDto && ownerDto.bike_cost_at_sale).toBe(37500000);
    expect('gross_profit' in ownerDto && ownerDto.gross_profit).toBe(10000000);
  });

  it('maps installment, payment, eligible bike, and summary rows accurately', () => {
    const inst = mapSaleInstallmentRowToStatus({
      id: 'i3',
      sale_id: 's1',
      installment_no: 3,
      due_date: '2026-12-01',
      amount: 500000,
      is_paid: false,
      is_overdue: false,
    });
    expect(inst.state).toBe('Due');
    expect(inst.remaining).toBe(500000);

    const payRow: DbSalePaymentRow = {
      id: 'pay-1',
      receipt_no: 'RCP-2026-0099',
      sale_id: 'sale-uuid-1',
      sale_no: 'SL-2026-0001',
      customer_id: 'cust-uuid-1',
      customer_name: 'Abebe Kebede',
      brand: 'Veloce',
      model_name: 'Apex 250R',
      vin: 'ORNX26VLC250001',
      amount: -500000,
      method: 'bank',
      reference_no: 'CBE-REF-99',
      paid_at: '2026-10-05T11:00:00.000Z',
      paid_on: '2026-10-05',
      note: 'Refund entry',
      return_id: 'ret-1',
      is_refund: true,
      received_by_name: 'Tigist Haile',
      balance_after: 0,
    };
    const payDto = mapSalePaymentRowToDTO(payRow);
    expect(payDto.amount).toBe(-500000);
    expect(payDto.is_refund).toBe(true);
    expect(payDto.remaining_balance_after).toBe(0);
    expect(payDto.paid_on).toBe('2026-10-05');

    const bikeRow: DbSaleEligibleBikeRow = {
      id: 'bike-uuid-2',
      vin: 'ORNX26KSL150009',
      brand: 'Kestrel',
      model_name: 'City 150',
      engine_cc: 149,
      color: 'Pearl White',
      year: 2026,
      list_price: 29500000,
      status: 'reserved',
      open_sale_id: 'sale-uuid-9',
      reserved_for_customer_id: 'cust-uuid-1',
      is_available: false,
    };
    const bikeDto = mapEligibleBikeRowToDTO(bikeRow);
    expect(bikeDto.status).toBe('Reserved');
    expect(bikeDto.is_available).toBe(false);
    expect(bikeDto.open_sale_id).toBe('sale-uuid-9');

    expect(
      mapPaymentSummaryResponse({
        cash_collected: 40000000,
        outstanding_balances: 12000000,
        overdue_installments: 2,
      }),
    ).toEqual({
      cash_collected: 40000000,
      outstanding_balances: 12000000,
      overdue_installments: 2,
    });
  });

  it('builds sales_create payloads per role and NEVER sends payment params for pending-discount Sales', () => {
    const salesPending = buildCreateSaleRpcParams('sales', {
      customer_id: 'cust-1',
      motorcycle_id: 'bike-1',
      discount: 500000,
      discount_reason: 'Showroom promo request',
      plan_type: 'full',
      initial_payment: {
        amount: 48000000,
        method: 'bank',
        reference_no: 'SHOULD-NOT-BE-SENT',
      },
    });
    expect(salesPending).toEqual({
      p_customer_id: 'cust-1',
      p_motorcycle_id: 'bike-1',
      p_discount: 500000,
      p_discount_reason: 'Showroom promo request',
    });
    expect('p_payment_plan' in salesPending).toBe(false);
    expect('p_amount' in salesPending).toBe(false);
    expect('p_method' in salesPending).toBe(false);
    expect('p_reference_no' in salesPending).toBe(false);
    expect('p_paid_at' in salesPending).toBe(false);
    expect('p_installment_count' in salesPending).toBe(false);

    const salesNoDiscount = buildCreateSaleRpcParams('sales', {
      customer_id: 'cust-1',
      motorcycle_id: 'bike-1',
      discount: 0,
      plan_type: 'full',
      initial_payment: {
        amount: 48500000,
        method: 'cash',
        paid_at: '2026-10-01T12:00:00.000Z',
      },
    });
    expect(salesNoDiscount).toEqual({
      p_customer_id: 'cust-1',
      p_motorcycle_id: 'bike-1',
      p_discount: 0,
      p_discount_reason: null,
      p_payment_plan: 'full',
      p_amount: 48500000,
      p_method: 'cash',
      p_reference_no: null,
      p_paid_at: '2026-10-01T12:00:00.000Z',
    });

    const ownerDiscountInstallments = buildCreateSaleRpcParams('owner', {
      customer_id: 'cust-1',
      motorcycle_id: 'bike-1',
      discount: 2000000,
      discount_reason: 'Owner corporate deal',
      plan_type: 'installments',
      installment_config: {
        installment_count: 4,
        interval: 'biweekly',
        first_due_date: '2026-11-01',
        downpayment: 16500000,
      },
      initial_payment: {
        amount: 16500000,
        method: 'mobile',
        reference_no: 'TELE-7712',
        paid_at: '2026-10-01T09:00:00.000Z',
      },
    });
    expect(ownerDiscountInstallments).toEqual({
      p_customer_id: 'cust-1',
      p_motorcycle_id: 'bike-1',
      p_discount: 2000000,
      p_discount_reason: 'Owner corporate deal',
      p_payment_plan: 'installments',
      p_amount: 16500000,
      p_method: 'mobile',
      p_reference_no: 'TELE-7712',
      p_paid_at: '2026-10-01T09:00:00.000Z',
      p_installment_count: 4,
      p_interval: 'biweekly',
      p_first_due_date: '2026-11-01',
    });

    const managerDeposit = buildCreateSaleRpcParams('manager', {
      customer_id: 'cust-1',
      motorcycle_id: 'bike-1',
      discount: 1000000,
      discount_reason: 'Manager seasonal offer',
      plan_type: 'deposit',
      initial_payment: {
        amount: 10000000,
        method: 'bank',
        reference_no: 'CBE-101',
        paid_at: '2026-10-01T09:00:00.000Z',
      },
    });
    expect(managerDeposit.p_payment_plan).toBe('deposit');
    expect(managerDeposit.p_amount).toBe(10000000);
    expect('p_installment_count' in managerDeposit).toBe(false);

    expect(() =>
      buildCreateSaleRpcParams('owner', {
        customer_id: 'cust-1',
        motorcycle_id: 'bike-1',
        discount: 100000,
        plan_type: 'full',
      }),
    ).toThrowError(ServiceError);
  });

  it('builds sales_record_payment payloads including plan only when payment_plan is null', () => {
    const firstPayment = buildRecordPaymentRpcParams(false, {
      sale_id: 'sale-1',
      amount: 10000000,
      method: 'bank',
      reference_no: 'CBE-111',
      paid_at: '2026-10-02T09:00:00.000Z',
      plan_type: 'installments',
      installment_count: 3,
      interval: 'monthly',
      first_due_date: '2026-11-02',
    });
    expect(firstPayment.p_payment_plan).toBe('installments');
    expect(firstPayment.p_installment_count).toBe(3);
    expect(firstPayment.p_interval).toBe('monthly');
    expect(firstPayment.p_first_due_date).toBe('2026-11-02');

    const laterPayment = buildRecordPaymentRpcParams(true, {
      sale_id: 'sale-1',
      amount: 5000000,
      method: 'cash',
      paid_at: '2026-10-15T09:00:00.000Z',
      plan_type: 'installments',
      installment_count: 3,
      interval: 'monthly',
      first_due_date: '2026-11-02',
    });
    expect(laterPayment.p_reference_no).toBeNull();
    expect('p_payment_plan' in laterPayment).toBe(false);
    expect('p_installment_count' in laterPayment).toBe(false);
    expect('p_interval' in laterPayment).toBe(false);
    expect('p_first_due_date' in laterPayment).toBe(false);
  });

  it('maps Postgres error codes, hint fields, and detail remaining balance', () => {
    const onExpired = vi.fn();

    const exceedErr = mapSupabasePaymentError(
      {
        code: '23514',
        message: 'Payment amount exceeds remaining balance.',
        hint: 'amount',
        detail: 'balance=12500000',
      },
      onExpired,
    );
    expect(exceedErr.status).toBe(400);
    expect(exceedErr.field).toBe('amount');
    expect(exceedErr.message).toContain('Remaining balance:');
    expect(exceedErr.message).toContain('125,000');

    const hintFields = [
      'customer_id',
      'motorcycle_id',
      'discount',
      'discount_reason',
      'amount',
      'method',
      'reference_no',
      'paid_at',
      'payment_plan',
      'installment_count',
      'interval',
      'first_due_date',
      'note',
      'reason',
    ] as const;
    for (const h of hintFields) {
      const mapped = mapSupabaseSaleError(
        { code: '23514', message: `Invalid ${h}`, hint: h },
        onExpired,
      );
      expect(mapped.field).toBe(h);
    }

    const noHint = mapSupabaseSaleError({ code: '23514', message: 'Sale already paid' }, onExpired);
    expect(noHint.field).toBeUndefined();

    expect(mapSupabaseSaleError({ code: '23505', message: 'dup' }, onExpired).status).toBe(409);
    expect(mapSupabaseSaleError({ code: '42501', message: 'denied' }, onExpired).status).toBe(403);
    expect(mapSupabaseSaleError({ code: '23503', message: 'fk' }, onExpired).status).toBe(400);
    expect(mapSupabaseSaleError({ code: 'P0002', message: 'missing' }, onExpired).status).toBe(404);
    expect(mapSupabaseSaleError({ code: '22P02', message: 'invalid enum' }, onExpired).status).toBe(400);

    mapSupabaseSaleError({ code: 'PGRST301', message: 'JWT expired' }, onExpired);
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it('builds server filter/escape queries for sales_admin, restricts soldBy for Sales, and fetches summary via RPC', async () => {
    sbSalesMock.state.pushTableResponse('sales_admin', {
      data: [makeSaleRow()],
      error: null,
      count: 1,
    });

    const ownerPage = await supabaseSalesService.listPaged(ownerActor, {
      status: 'Active',
      soldBy: 'uuid-sales',
      startDate: '2026-10-01',
      endDate: '2026-10-31',
      search: '50%_Abebe(1)',
      discountApproval: 'Approved',
      sortBy: 'balance_due',
      sortDir: 'asc',
      page: 1,
      pageSize: 10,
    });
    expect(ownerPage.totalCount).toBe(1);
    const q1 = sbSalesMock.records[0];
    expect(q1.table).toBe('sales_admin');
    expect(q1.eqs).toEqual([
      ['status', 'active'],
      ['discount_approval', 'approved'],
      ['sold_by', 'uuid-sales'],
    ]);
    expect(q1.gtes).toEqual([['created_on', '2026-10-01']]);
    expect(q1.ltes).toEqual([['created_on', '2026-10-31']]);
    expect(q1.ors[0]).toContain('50\\%\\_Abebe 1 ');
    expect(q1.range).toEqual([10, 19]);
    expect(q1.orders[0]).toEqual({ col: 'balance', opts: { ascending: true } });

    // Sales role does NOT pass sold_by client filter
    sbSalesMock.state.pushTableResponse('sales_admin', { data: [], error: null, count: 0 });
    await supabaseSalesService.listPaged(salesActor, { soldBy: 'someone-else', onlyMine: true });
    const q2 = sbSalesMock.records[1];
    expect(q2.eqs.find(([col]) => col === 'sold_by')).toBeUndefined();

    // Cashiers call payments_summary & listPaged on sale_payments
    sbSalesMock.state.pushRpcResponse('payments_summary', {
      data: { cash_collected: 30000000, outstanding_balances: 18500000, overdue_installments: 1 },
      error: null,
    });
    const summary = await supabasePaymentService.getSummary(cashierActor, {
      startDate: '2026-10-01',
      endDate: '2026-10-31',
    });
    expect(summary.cash_collected).toBe(30000000);
    expect(sbSalesMock.rpcCalls[0]).toEqual({
      fn: 'payments_summary',
      params: { p_from: '2026-10-01', p_to: '2026-10-31' },
    });

    sbSalesMock.state.pushTableResponse('sale_payments', { data: [], error: null, count: 0 });
    await supabasePaymentService.listPaged(cashierActor, {
      method: 'mobile',
      startDate: '2026-10-01',
      search: '100%TELE',
      page: 0,
      pageSize: 15,
    });
    const pq = sbSalesMock.records[2];
    expect(pq.table).toBe('sale_payments');
    expect(pq.eqs).toEqual([['method', 'mobile']]);
    expect(pq.gtes).toEqual([['paid_on', '2026-10-01']]);
    expect(pq.ors[0]).toContain('100\\%TELE');
    expect(pq.range).toEqual([0, 14]);
  });

  it('routes create, recordPayment (plan vs no plan), decideDiscount, and cancelSale through Supabase RPCs', async () => {
    // 1. Sales create pending discount -> no payment keys sent, fetches created sale without payment
    sbSalesMock.state.pushRpcResponse('sales_create', {
      data: { sale_id: 'sale-new-1', sale_no: 'SL-2026-0009', discount_approval: 'pending', payment: null },
      error: null,
    });
    sbSalesMock.state.pushTableResponse('sales_admin', {
      data: makeSaleRow({
        id: 'sale-new-1',
        discount_approval: 'pending',
        payment_plan: null,
        status: 'reserved',
        paid: 0,
        balance: 47500000,
      }),
      error: null,
    });
    sbSalesMock.state.pushTableResponse('sale_installments', { data: [], error: null });

    const createdPending = await supabaseSalesService.create(salesActor, {
      customer_id: 'cust-1',
      motorcycle_id: 'bike-1',
      discount: 1000000,
      discount_reason: 'VIP customer',
      plan_type: 'full',
      initial_payment: { amount: 47500000, method: 'cash' },
    });
    expect(createdPending.sale.discount_approval_status).toBe('Pending');
    expect(createdPending.initial_receipt).toBeUndefined();
    expect('p_payment_plan' in sbSalesMock.rpcCalls[0].params).toBe(false);

    // 2. recordPayment on sale with payment_plan = null includes plan fields
    sbSalesMock.state.pushTableResponse('sales_admin', {
      data: makeSaleRow({ id: 'sale-new-1', payment_plan: null }),
      error: null,
    });
    sbSalesMock.state.pushTableResponse('sale_installments', { data: [], error: null });
    sbSalesMock.state.pushRpcResponse('sales_record_payment', {
      data: { payment_id: 'pay-new-1', receipt_no: 'RCP-1', sale_id: 'sale-new-1', warranty_created: false },
      error: null,
    });
    sbSalesMock.state.pushTableResponse('sale_payments', {
      data: {
        id: 'pay-new-1',
        receipt_no: 'RCP-1',
        sale_id: 'sale-new-1',
        sale_no: 'SL-2026-0009',
        customer_id: 'cust-1',
        customer_name: 'Abebe',
        brand: 'Veloce',
        model_name: 'Apex 250R',
        vin: 'ORNX26VLC250001',
        amount: 20000000,
        method: 'bank',
        reference_no: 'CBE-90',
        paid_at: '2026-10-02T10:00:00.000Z',
        paid_on: '2026-10-02',
        note: null,
        return_id: null,
        is_refund: false,
        received_by_name: 'Tigist',
        balance_after: 27500000,
      },
      error: null,
    });
    sbSalesMock.state.pushTableResponse('sales_admin', {
      data: makeSaleRow({ id: 'sale-new-1', payment_plan: 'deposit', paid: 20000000, balance: 27500000 }),
      error: null,
    });
    sbSalesMock.state.pushTableResponse('sale_installments', { data: [], error: null });

    await supabasePaymentService.recordPayment(managerActor, {
      sale_id: 'sale-new-1',
      amount: 20000000,
      method: 'bank',
      reference_no: 'CBE-90',
      plan_type: 'deposit',
    });
    expect(sbSalesMock.rpcCalls[1].fn).toBe('sales_record_payment');
    expect(sbSalesMock.rpcCalls[1].params.p_payment_plan).toBe('deposit');

    // 3. decideDiscount approve/reject + cancelSale
    sbSalesMock.state.pushRpcResponse('sales_decide_discount', { data: null, error: null });
    sbSalesMock.state.pushTableResponse('sales_admin', {
      data: makeSaleRow({ id: 'sale-new-1', discount_approval: 'rejected', discount: 0, final_price: 48500000 }),
      error: null,
    });
    sbSalesMock.state.pushTableResponse('sale_installments', { data: [], error: null });
    const rejected = await supabaseSalesService.rejectDiscount(managerActor, 'sale-new-1', 'Too high');
    expect(rejected.discount_approval_status).toBe('Rejected');
    expect(sbSalesMock.rpcCalls[2]).toEqual({
      fn: 'sales_decide_discount',
      params: { p_sale_id: 'sale-new-1', p_approve: false, p_note: 'Too high' },
    });

    sbSalesMock.state.pushRpcResponse('sales_cancel', { data: null, error: null });
    sbSalesMock.state.pushTableResponse('sales_admin', {
      data: makeSaleRow({ id: 'sale-new-1', status: 'cancelled' }),
      error: null,
    });
    sbSalesMock.state.pushTableResponse('sale_installments', { data: [], error: null });
    await supabaseSalesService.cancelSale(ownerActor, 'sale-new-1', 'Customer changed mind');
    expect(sbSalesMock.rpcCalls[3]).toEqual({
      fn: 'sales_cancel',
      params: { p_sale_id: 'sale-new-1', p_reason: 'Customer changed mind' },
    });
  });
});

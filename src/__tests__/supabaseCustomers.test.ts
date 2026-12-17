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

const sbCustMock = vi.hoisted(() => {
  const records: QueryCallRecord[] = [];
  const rpcCalls: { fn: string; params: Record<string, unknown> }[] = [];

  const state = {
    tableQueue: new Map<string, { data: unknown; error: unknown; count?: number | null }[]>(),
    tableDefault: new Map<string, { data: unknown; error: unknown; count?: number | null }>(),
    rpcResponses: new Map<string, { data: unknown; error: unknown }>(),
    signOutCalls: 0,
    reset() {
      records.length = 0;
      rpcCalls.length = 0;
      this.tableQueue.clear();
      this.tableDefault.clear();
      this.rpcResponses.clear();
      this.signOutCalls = 0;
    },
    pushTableResponse(
      table: string,
      response: { data: unknown; error: unknown; count?: number | null },
    ) {
      const list = this.tableQueue.get(table) ?? [];
      list.push(response);
      this.tableQueue.set(table, list);
    },
  };

  function nextResponse(table: string) {
    const queued = state.tableQueue.get(table);
    if (queued && queued.length > 0) {
      return queued.shift()!;
    }
    return state.tableDefault.get(table) ?? { data: [], error: null, count: 0 };
  }

  function makeBuilder(table: string) {
    const rec: QueryCallRecord = {
      table,
      eqs: [],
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
        return Promise.resolve(nextResponse(table));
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
        return Promise.resolve(nextResponse(table)).then(onfulfilled ?? undefined);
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
  supabase: sbCustMock.client,
}));

import { escapeIlikePattern } from '@/services/supabase/errors';
import {
  buildCreateCustomerRpcParams,
  buildUpdateCustomerChanges,
  mapCustomerAdminRowToDTO,
  mapCustomerFollowUpRowToEntry,
  mapCustomerPaymentRowToDTO,
  mapCustomerPurchaseRowToSaleDTO,
  mapCustomerWarrantyRowToDTO,
  mapSupabaseCustomerError,
  type DbCustomerAdminRow,
  type DbCustomerFollowUpRow,
  type DbCustomerPaymentRow,
  type DbCustomerPurchaseRow,
  type DbCustomerWarrantyRow,
} from '@/services/supabase/customersMapper';
import { supabaseCustomersService } from '@/services/supabase/customersService';
import { supabaseLeadsService } from '@/services/supabase/leadsService';
import type { SafeUser } from '@/types';

const managerActor: SafeUser = {
  id: 'auth-manager',
  name: 'Selamawit Tadesse',
  email: 'manager@ornix.et',
  username: 'manager',
  phone: '+251911100002',
  role: 'manager',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

const salesActor: SafeUser = {
  id: 'auth-sales',
  name: 'Bereket Alemu',
  email: 'sales@ornix.et',
  username: 'sales',
  phone: '+251911100003',
  role: 'sales',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

const sampleCustomerRow: DbCustomerAdminRow = {
  id: 'cus-uuid-1',
  full_name: 'Abebe Kebede',
  phone: '+251911000001',
  email: 'abebe@example.com',
  address: 'Addis Ababa, Bole',
  national_id_no: 'ETH-AA-10001',
  created_at: '2026-09-10T08:00:00.000Z',
  updated_at: '2026-09-12T08:00:00.000Z',
  created_by_name: 'Bereket Alemu',
  balance_owed: 15000000,
  vins: 'ORNX26VLC250001 ORNX26KST300002',
  next_follow_up_date: '2026-10-20',
  next_follow_up_note: 'Call about installment balance',
};

describe('Supabase Customers & Lead Conversion Mappers, Hint Errors, and Services', () => {
  beforeEach(() => {
    sbCustMock.state.reset();
    vi.clearAllMocks();
  });

  describe('Mappers & Minimal Diffs', () => {
    it('maps customers_admin without overdue/fake purchase count and keeps minor units intact', () => {
      const dto = mapCustomerAdminRowToDTO(sampleCustomerRow);
      expect(dto.national_id_number).toBe('ETH-AA-10001');
      expect(dto.balance_owed).toBe(15000000);
      expect(dto.purchased_vins).toEqual(['ORNX26VLC250001', 'ORNX26KST300002']);
      expect(dto.follow_up_date).toBe('2026-10-20');
      expect(dto.follow_up_note).toBe('Call about installment balance');
      expect(dto.has_overdue).toBeUndefined();
      expect(dto.purchases_count).toBeUndefined();
    });

    it('maps customer follow-ups, purchases, negative-refund payments, and derives Expired warranty', () => {
      const fuRow: DbCustomerFollowUpRow = {
        id: 'cfu-1',
        customer_id: 'cus-uuid-1',
        note: 'Confirm delivery',
        due_date: '2026-10-15',
        done_at: '2026-10-15T11:00:00.000Z',
        done_by_name: 'Selamawit Tadesse',
        created_at: '2026-10-10T08:00:00.000Z',
      };
      expect(mapCustomerFollowUpRowToEntry(fuRow)).toEqual({
        id: 'cfu-1',
        note: 'Confirm delivery',
        due_date: '2026-10-15',
        done: true,
        done_at: '2026-10-15T11:00:00.000Z',
        done_by_name: 'Selamawit Tadesse',
        created_by: 'Selamawit Tadesse',
        created_at: '2026-10-10T08:00:00.000Z',
      });

      const purchaseRow: DbCustomerPurchaseRow = {
        sale_id: 'sal-1',
        sale_no: 'SL-2026-001',
        customer_id: 'cus-uuid-1',
        motorcycle_id: 'bik-1',
        brand: 'Veloce',
        model_name: 'Apex 250R',
        color: 'Ember Orange',
        year: 2026,
        vin: 'ORNX26VLC250001',
        list_price: 48500000,
        discount: 1000000,
        final_price: 47500000,
        status: 'reserved',
        discount_approval: 'approved',
        created_at: '2026-10-01T08:00:00.000Z',
        paid: 20000000,
        balance: 27500000,
      };
      const mappedSale = mapCustomerPurchaseRowToSaleDTO(purchaseRow, 'Abebe Kebede', '+251911000001');
      expect(mappedSale.status).toBe('Reserved');
      expect(mappedSale.discount_approval_status).toBe('Approved');
      expect(mappedSale.paid_amount).toBe(20000000);
      expect(mappedSale.balance_due).toBe(27500000);

      const refundRow: DbCustomerPaymentRow = {
        id: 'pay-refund-1',
        sale_id: 'sal-1',
        customer_id: 'cus-uuid-1',
        receipt_no: 'RCP-2026-099',
        amount: -5000000,
        method: 'bank',
        reference_no: 'REF-99',
        paid_at: '2026-10-05T10:00:00.000Z',
        received_by_name: 'Tigist Haile',
        is_refund: true,
      };
      const mappedRefund = mapCustomerPaymentRowToDTO(
        refundRow,
        'Abebe Kebede',
        new Map([['sal-1', { saleNo: 'SL-2026-001', vin: 'ORNX26VLC250001', bikeLabel: 'Veloce Apex 250R' }]]),
      );
      expect(mappedRefund.amount).toBe(-5000000);
      expect(mappedRefund.is_refund).toBe(true);
      expect(mappedRefund.sale_no).toBe('SL-2026-001');

      const pastWarranty: DbCustomerWarrantyRow = {
        id: 'war-1',
        sale_id: 'sal-1',
        customer_id: 'cus-uuid-1',
        brand: 'Veloce',
        model_name: 'Apex 250R',
        vin: 'ORNX26VLC250001',
        start_date: '2024-01-01',
        end_date: '2026-01-01',
        status: 'active',
        terms: '24 months',
      };
      const voidWarranty: DbCustomerWarrantyRow = {
        ...pastWarranty,
        id: 'war-2',
        end_date: '2027-01-01',
        status: 'voided',
      };
      const futureWarranty: DbCustomerWarrantyRow = {
        ...pastWarranty,
        id: 'war-3',
        end_date: '2026-10-20',
        status: 'active',
      };
      expect(mapCustomerWarrantyRowToDTO(pastWarranty, 'Abebe', '+251911', '2026-10-10').status).toBe('Expired');
      expect(mapCustomerWarrantyRowToDTO(voidWarranty, 'Abebe', '+251911', '2026-10-10').status).toBe('Voided');
      const activeWar = mapCustomerWarrantyRowToDTO(futureWarranty, 'Abebe', '+251911', '2026-10-10');
      expect(activeWar.status).toBe('Active');
      expect(activeWar.days_remaining).toBe(10);
    });

    it('builds create params keeping entered phone and minimal-diff p_changes mapping national_id_no', () => {
      expect(
        buildCreateCustomerRpcParams({
          full_name: ' Abebe Kebede ',
          phone: ' 0911000001 ',
          email: ' ',
          address: ' Bole, Addis Ababa ',
          national_id_number: ' ETH-AA-10001 ',
        }),
      ).toEqual({
        p_full_name: 'Abebe Kebede',
        p_phone: '0911000001',
        p_email: null,
        p_address: 'Bole, Addis Ababa',
        p_national_id_no: 'ETH-AA-10001',
      });

      const current = mapCustomerAdminRowToDTO(sampleCustomerRow);
      expect(
        buildUpdateCustomerChanges(current, {
          full_name: 'Abebe Kebede',
          phone: '+251911000001',
          email: '',
          address: 'Kazanchis, Addis Ababa',
          national_id_number: 'ETH-AA-99999',
        }),
      ).toEqual({
        email: null,
        address: 'Kazanchis, Addis Ababa',
        national_id_no: 'ETH-AA-99999',
      });

      expect(
        buildUpdateCustomerChanges(current, {
          full_name: 'Abebe Kebede',
          phone: '+251911000001',
          email: 'abebe@example.com',
          address: 'Addis Ababa, Bole',
          national_id_number: 'ETH-AA-10001',
        }),
      ).toEqual({});
    });
  });

  describe('Error Mapping with PostgREST `hint` Support', () => {
    it('routes 23505 duplicates and 23514 validation errors to the exact UI field using `hint`', () => {
      const expired = vi.fn();

      const dupPhone = mapSupabaseCustomerError(
        { code: '23505', message: 'duplicate key value', hint: 'phone' },
        expired,
      );
      expect(dupPhone.status).toBe(409);
      expect(dupPhone.field).toBe('phone');
      expect(dupPhone.message).toMatch(/phone number already exists/i);

      const dupId = mapSupabaseCustomerError(
        { code: '23505', message: 'duplicate key value', hint: 'national_id_no' },
        expired,
      );
      expect(dupId.status).toBe(409);
      expect(dupId.field).toBe('national_id_number');
      expect(dupId.message).toMatch(/national id number already exists/i);

      const dupNoHint = mapSupabaseCustomerError(
        { code: '23505', message: 'duplicate key value' },
        expired,
      );
      expect(dupNoHint.field).toBeUndefined();

      const ruleEmail = mapSupabaseCustomerError(
        { code: '23514', message: 'Please enter a valid email address.', hint: 'email' },
        expired,
      );
      expect(ruleEmail.status).toBe(400);
      expect(ruleEmail.field).toBe('email');
      expect(ruleEmail.message).toBe('Please enter a valid email address.');

      const permErr = mapSupabaseCustomerError({ code: '42501', message: 'permission denied' }, expired);
      expect(permErr.status).toBe(403);

      const jwtErr = mapSupabaseCustomerError({ code: 'PGRST301', message: 'JWT expired' }, expired);
      expect(jwtErr.status).toBe(401);
      expect(expired).toHaveBeenCalledTimes(1);
    });
  });

  describe('supabaseCustomersService & Lead Conversion RPCs', () => {
    it('searches customers_admin across name, phone, email, and vins with escaped wildcards', async () => {
      sbCustMock.state.tableDefault.set('customers_admin', {
        data: [sampleCustomerRow],
        error: null,
        count: 1,
      });

      const res = await supabaseCustomersService.listPaged(salesActor, {
        search: 'ORNX_%26,(x)',
        sortBy: 'balance_owed',
        sortDir: 'desc',
        page: 1,
        pageSize: 15,
      });

      expect(res.totalCount).toBe(1);
      expect(res.items[0].purchased_vins).toContain('ORNX26VLC250001');

      const rec = sbCustMock.records[0];
      expect(rec.table).toBe('customers_admin');
      const escaped = escapeIlikePattern('ORNX_%26,(x)');
      expect(rec.ors).toEqual([
        `full_name.ilike.%${escaped}%,phone.ilike.%${escaped}%,email.ilike.%${escaped}%,vins.ilike.%${escaped}%`,
      ]);
      expect(rec.orders[0]).toEqual({ col: 'balance_owed', opts: { ascending: false } });
      expect(rec.range).toEqual([15, 29]);
      expect(sbCustMock.records.some((r) => r.table === 'customers')).toBe(false);
    });

    it('creates, updates with minimal diff, adds & completes follow-ups, and reads profile tabs', async () => {
      sbCustMock.state.rpcResponses.set('customers_create', {
        data: 'cus-uuid-1',
        error: null,
      });
      sbCustMock.state.pushTableResponse('customers_admin', {
        data: sampleCustomerRow,
        error: null,
      });

      const created = await supabaseCustomersService.create(salesActor, {
        full_name: 'Abebe Kebede',
        phone: '0911000001',
        address: 'Addis Ababa, Bole',
        national_id_number: 'ETH-AA-10001',
      });
      expect(created.id).toBe('cus-uuid-1');
      expect(sbCustMock.rpcCalls[0]).toEqual({
        fn: 'customers_create',
        params: {
          p_full_name: 'Abebe Kebede',
          p_phone: '0911000001',
          p_email: null,
          p_address: 'Addis Ababa, Bole',
          p_national_id_no: 'ETH-AA-10001',
        },
      });

      // Update minimal diff
      sbCustMock.state.pushTableResponse('customers_admin', { data: sampleCustomerRow, error: null });
      sbCustMock.state.pushTableResponse('customers_admin', {
        data: { ...sampleCustomerRow, address: 'CMC, Addis Ababa' },
        error: null,
      });
      const updated = await supabaseCustomersService.update(managerActor, 'cus-uuid-1', {
        full_name: 'Abebe Kebede',
        address: 'CMC, Addis Ababa',
      });
      expect(updated.address).toBe('CMC, Addis Ababa');
      expect(sbCustMock.rpcCalls[1]).toEqual({
        fn: 'customers_update',
        params: {
          p_id: 'cus-uuid-1',
          p_changes: { address: 'CMC, Addis Ababa' },
        },
      });

      // Follow-up add & complete + getById 5 views
      sbCustMock.state.pushTableResponse('customers_admin', { data: sampleCustomerRow, error: null });
      sbCustMock.state.pushTableResponse('customer_follow_ups', { data: [], error: null });
      sbCustMock.state.pushTableResponse('customer_purchases', { data: [], error: null });
      sbCustMock.state.pushTableResponse('customer_payments', { data: [], error: null });
      sbCustMock.state.pushTableResponse('customer_warranties', { data: [], error: null });
      await supabaseCustomersService.addFollowUp(salesActor, 'cus-uuid-1', {
        note: 'Call tomorrow',
        due_date: '2026-10-18',
      });
      expect(sbCustMock.rpcCalls[2]).toEqual({
        fn: 'customers_add_follow_up',
        params: {
          p_customer_id: 'cus-uuid-1',
          p_note: 'Call tomorrow',
          p_due_date: '2026-10-18',
        },
      });

      sbCustMock.state.pushTableResponse('customers_admin', { data: sampleCustomerRow, error: null });
      sbCustMock.state.pushTableResponse('customer_follow_ups', { data: [], error: null });
      sbCustMock.state.pushTableResponse('customer_purchases', { data: [], error: null });
      sbCustMock.state.pushTableResponse('customer_payments', { data: [], error: null });
      sbCustMock.state.pushTableResponse('customer_warranties', { data: [], error: null });
      await supabaseCustomersService.completeFollowUp(salesActor, 'cus-uuid-1', 'cfu-1');
      expect(sbCustMock.rpcCalls[3]).toEqual({
        fn: 'customers_complete_follow_up',
        params: { p_id: 'cfu-1' },
      });
    });

    it('converts lead via leads_convert_to_customer for Owner/Manager and maps duplicate hint errors', async () => {
      sbCustMock.state.rpcResponses.set('leads_convert_to_customer', {
        data: 'cus-uuid-1',
        error: null,
      });
      sbCustMock.state.pushTableResponse('leads_admin', {
        data: {
          id: 'lead-1',
          name: 'Abebe Kebede',
          phone: '+251911000001',
          email: 'abebe@example.com',
          message: 'Interested in Apex 250R',
          source: 'website_inquiry',
          status: 'converted',
          motorcycle_id: null,
          bike_brand: null,
          bike_model: null,
          bike_color: null,
          bike_year: null,
          bike_vin: null,
          preferred_visit_date: null,
          notes: '',
          converted_customer_id: 'cus-uuid-1',
          closed_reason: null,
          next_follow_up_date: null,
          next_follow_up_note: null,
          created_at: '2026-10-01T08:00:00.000Z',
          updated_at: '2026-10-10T08:00:00.000Z',
        },
        error: null,
      });
      sbCustMock.state.pushTableResponse('customers_admin', {
        data: sampleCustomerRow,
        error: null,
      });

      const res = await supabaseLeadsService.convertToCustomer(managerActor, 'lead-1', {
        full_name: 'Abebe Kebede',
        phone: '+251911000001',
        email: 'abebe@example.com',
        address: 'Addis Ababa, Bole',
        national_id_number: 'ETH-AA-10001',
      });

      expect(res.lead.status).toBe('Converted');
      expect(res.lead.converted_customer_id).toBe('cus-uuid-1');
      expect(res.customer.id).toBe('cus-uuid-1');
      expect(sbCustMock.rpcCalls[0]).toEqual({
        fn: 'leads_convert_to_customer',
        params: {
          p_lead_id: 'lead-1',
          p_full_name: 'Abebe Kebede',
          p_phone: '+251911000001',
          p_email: 'abebe@example.com',
          p_address: 'Addis Ababa, Bole',
          p_national_id_no: 'ETH-AA-10001',
        },
      });

      // Duplicate hint error on lead conversion
      sbCustMock.state.rpcResponses.set('leads_convert_to_customer', {
        data: null,
        error: { code: '23505', message: 'duplicate key value', hint: 'national_id_no' },
      });
      await expect(
        supabaseLeadsService.convertToCustomer(managerActor, 'lead-1', {
          full_name: 'Abebe Kebede',
          phone: '+251911000001',
          address: 'Addis Ababa, Bole',
          national_id_number: 'ETH-AA-10001',
        }),
      ).rejects.toMatchObject({
        status: 409,
        code: '23505',
        field: 'national_id_number',
      });

      // Sales cannot convert leads
      await expect(
        supabaseLeadsService.convertToCustomer(salesActor, 'lead-1', {
          full_name: 'Abebe Kebede',
          phone: '+251911000001',
          address: 'Addis Ababa',
          national_id_number: 'ETH-AA-10001',
        }),
      ).rejects.toMatchObject({
        status: 403,
        code: '42501',
      });
    });
  });
});

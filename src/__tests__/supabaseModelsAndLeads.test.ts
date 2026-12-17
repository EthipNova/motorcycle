import { beforeEach, describe, expect, it, vi } from 'vitest';

interface QueryCallRecord {
  table: string;
  selectCols?: string;
  selectOpts?: unknown;
  eqs: [string, unknown][];
  ins: [string, unknown[]][];
  ltes: [string, unknown][];
  ors: string[];
  orders: { col: string; opts: unknown }[];
  range?: [number, number];
  maybeSingle?: boolean;
}

const sbModLeadMock = vi.hoisted(() => {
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
      ins: [],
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
  supabase: sbModLeadMock.client,
}));

import { appConfig } from '@/config/app';
import { ServiceError } from '@/services/mock/store';
import { escapeIlikePattern } from '@/services/supabase/errors';
import {
  buildCreateModelRpcParams,
  buildUpdateModelChanges,
  mapModelAdminRowToModel,
  mapSupabaseModelError,
  type DbModelAdminRow,
} from '@/services/supabase/modelsMapper';
import { supabaseModelsService } from '@/services/supabase/modelsService';
import {
  buildUpdateLeadChanges,
  formatLeadBikeLabel,
  formatLocalDateISO,
  fromDbLeadSource,
  fromDbLeadStatus,
  mapLeadAdminRowToDTO,
  mapLeadFollowUpRowToDTO,
  mapSupabaseLeadError,
  toDbLeadStatus,
  type DbLeadAdminRow,
  type DbLeadFollowUpRow,
} from '@/services/supabase/leadsMapper';
import { supabaseLeadsService } from '@/services/supabase/leadsService';
import type { SafeUser } from '@/types';

const ownerActor: SafeUser = {
  id: 'auth-owner',
  name: 'Dawit Bekele',
  email: 'owner@ornix.et',
  username: 'owner',
  phone: '+251911100001',
  role: 'owner',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

const sampleModelRow: DbModelAdminRow = {
  id: 'mdl-uuid-1',
  brand: 'Veloce',
  name: 'Apex 250R',
  engine_cc: 249,
  default_price: 48500000,
  warranty_months: 24,
  photo_path: null,
  is_active: true,
  deactivation_reason: null,
  created_at: '2026-09-01T08:00:00.000Z',
  updated_at: '2026-09-10T08:00:00.000Z',
};

const sampleLeadRow: DbLeadAdminRow = {
  id: 'lead-uuid-1',
  name: 'Meron Tadesse',
  phone: '+251911555111',
  email: 'meron@example.com',
  message: 'Interested in the 250cc sport model.',
  source: 'book_visit',
  status: 'new',
  motorcycle_id: 'bik-uuid-1',
  bike_brand: 'Veloce',
  bike_model: 'Apex 250R',
  bike_color: 'Ember Orange',
  bike_year: 2026,
  bike_vin: 'ORNX26VLC250001',
  preferred_visit_date: '2026-10-15',
  notes: 'Called once, asked for showroom appointment.',
  converted_customer_id: null,
  closed_reason: null,
  next_follow_up_date: '2026-10-12',
  next_follow_up_note: 'Confirm visit slot',
  created_at: '2026-10-10T09:00:00.000Z',
  updated_at: '2026-10-10T10:00:00.000Z',
};

describe('Supabase Models & Leads Mappers, Error Handling, and Services', () => {
  beforeEach(() => {
    sbModLeadMock.state.reset();
    vi.clearAllMocks();
  });

  describe('Models Mapper & Minimal Diff', () => {
    it('maps models_admin rows cleanly preserving integer minor-unit default_price', () => {
      const inactive: DbModelAdminRow = {
        ...sampleModelRow,
        is_active: false,
        deactivation_reason: 'Discontinued for 2027',
      };
      const mapped = mapModelAdminRowToModel(inactive);
      expect(mapped.id).toBe('mdl-uuid-1');
      expect(mapped.default_price).toBe(48500000);
      expect(mapped.is_active).toBe(false);
      expect(mapped.deactivation_reason).toBe('Discontinued for 2027');
      expect(mapped.photo).toBe('');
    });

    it('builds minimal-diff p_changes payload sending ONLY modified model fields', () => {
      const current = mapModelAdminRowToModel(sampleModelRow);

      expect(
        buildUpdateModelChanges(current, {
          brand: ' Veloce ',
          name: 'Apex 250R',
          engine_cc: 249,
          default_price: 49900000,
          warranty_months: 24,
        }),
      ).toEqual({
        default_price: 49900000,
      });

      expect(
        buildUpdateModelChanges(current, {
          brand: 'Veloce',
          name: 'Apex 250R',
          engine_cc: 249,
          default_price: 48500000,
          warranty_months: 24,
        }),
      ).toEqual({});
    });

    it('builds models_create RPC params with trimmed brand/name and rounded integers', () => {
      expect(
        buildCreateModelRpcParams({
          brand: '  Kestrel ',
          name: ' Strada 300 ',
          engine_cc: 298.4,
          default_price: 54000000,
          warranty_months: 24,
        }),
      ).toEqual({
        p_brand: 'Kestrel',
        p_name: 'Strada 300',
        p_engine_cc: 298,
        p_default_price: 54000000,
        p_warranty_months: 24,
      });
    });
  });

  describe('Leads Mappers & Payload Builders', () => {
    it('maps enum sources and statuses between database snake_case and UI labels', () => {
      expect(fromDbLeadSource('website_inquiry')).toBe('Website inquiry');
      expect(fromDbLeadSource('book_visit')).toBe('Book a Visit');
      expect(fromDbLeadSource('contact_form')).toBe('Contact form');

      expect(fromDbLeadStatus('new')).toBe('New');
      expect(fromDbLeadStatus('contacted')).toBe('Contacted');
      expect(fromDbLeadStatus('converted')).toBe('Converted');
      expect(fromDbLeadStatus('closed')).toBe('Closed');

      expect(toDbLeadStatus('New')).toBe('new');
      expect(toDbLeadStatus('Contacted')).toBe('contacted');
      expect(toDbLeadStatus('Converted')).toBe('converted');
      expect(toDbLeadStatus('Closed')).toBe('closed');
    });

    it('maps leads_admin and lead_follow_ups rows including bike_* summary and single notes text', () => {
      const dto = mapLeadAdminRowToDTO(sampleLeadRow);
      expect(dto.source).toBe('Book a Visit');
      expect(dto.status).toBe('New');
      expect(dto.preferred_date).toBe('2026-10-15');
      expect(dto.bike_label).toBe('Veloce Apex 250R 2026 (Ember Orange)');
      expect(dto.bike_vin).toBe('ORNX26VLC250001');
      expect(dto.notes_text).toBe('Called once, asked for showroom appointment.');
      expect(dto.notes).toEqual([]);
      expect(dto.follow_up_date).toBe('2026-10-12');
      expect(dto.next_follow_up_note).toBe('Confirm visit slot');

      expect(
        formatLeadBikeLabel({
          bike_brand: null,
          bike_model: null,
          bike_color: null,
          bike_year: null,
        }),
      ).toBeUndefined();

      const fuRow: DbLeadFollowUpRow = {
        id: 'lfu-1',
        lead_id: 'lead-uuid-1',
        note: 'Follow-up call',
        due_date: '2026-10-12',
        done_at: '2026-10-12T14:00:00.000Z',
        done_by_name: 'Selamawit Tadesse',
        created_at: '2026-10-10T10:00:00.000Z',
      };
      expect(mapLeadFollowUpRowToDTO(fuRow)).toEqual({
        id: 'lfu-1',
        lead_id: 'lead-uuid-1',
        note: 'Follow-up call',
        due_date: '2026-10-12',
        done_at: '2026-10-12T14:00:00.000Z',
        done_by_name: 'Selamawit Tadesse',
        created_at: '2026-10-10T10:00:00.000Z',
      });
    });

    it('builds leads_update payload only for New/Contacted and notes; rejects Closed/Converted', () => {
      expect(buildUpdateLeadChanges({ status: 'Contacted', notes: '  Spoke by phone ' })).toEqual({
        status: 'contacted',
        notes: 'Spoke by phone',
      });
      expect(buildUpdateLeadChanges({ status: 'New' })).toEqual({ status: 'new' });
      expect(() =>
        buildUpdateLeadChanges({ status: 'Closed' as unknown as 'New' }),
      ).toThrow(ServiceError);
    });

    it('formats local calendar date without UTC drift', () => {
      const d = new Date(2026, 9, 5, 23, 55, 0);
      expect(formatLocalDateISO(d)).toBe('2026-10-05');
    });
  });

  describe('Shared Supabase Error Mapping', () => {
    it('maps 42501, 23505, 22P02, 23514, 23503, P0002, and 401/PGRST301 cleanly', () => {
      const expired = vi.fn();

      const errPerm = mapSupabaseModelError({ code: '42501', message: 'permission denied' }, expired);
      expect(errPerm.status).toBe(403);
      expect(errPerm.code).toBe('42501');

      const errDup = mapSupabaseModelError({ code: '23505', message: 'duplicate key value' }, expired);
      expect(errDup.status).toBe(409);
      expect(errDup.code).toBe('23505');
      expect(errDup.field).toBe('name');

      const errInvalid = mapSupabaseLeadError({ code: '22P02', message: 'invalid input syntax for type uuid' }, expired);
      expect(errInvalid.status).toBe(400);
      expect(errInvalid.code).toBe('22P02');
      expect(errInvalid.message).not.toMatch(/uuid/i);

      const errRule = mapSupabaseLeadError({ code: '23514', message: 'Closed leads cannot be modified' }, expired);
      expect(errRule.status).toBe(400);
      expect(errRule.message).toBe('Closed leads cannot be modified');

      const errUnsafe = mapSupabaseLeadError(
        { code: '23514', message: 'new row for relation "leads" violates check constraint' },
        expired,
      );
      expect(errUnsafe.status).toBe(400);
      expect(errUnsafe.message).not.toMatch(/relation/i);

      const errFk = mapSupabaseLeadError({ code: '23503', message: 'fk error' }, expired);
      expect(errFk.status).toBe(400);

      const errNotFound = mapSupabaseLeadError({ code: 'P0002', message: 'missing' }, expired);
      expect(errNotFound.status).toBe(404);

      const errJwt = mapSupabaseModelError({ code: 'PGRST301', message: 'JWT expired' }, expired);
      expect(errJwt.status).toBe(401);
      expect(expired).toHaveBeenCalledTimes(1);
    });
  });

  describe('supabaseModelsService Queries & RPCs', () => {
    it('fetches models from models_admin with explicit high range (never querying base table models)', async () => {
      sbModLeadMock.state.tableDefault.set('models_admin', {
        data: [sampleModelRow],
        error: null,
      });

      const list = await supabaseModelsService.list(ownerActor);
      expect(list).toHaveLength(1);
      expect(sbModLeadMock.records[0].table).toBe('models_admin');
      expect(sbModLeadMock.records[0].range).toEqual([0, 999]);
      expect(sbModLeadMock.records.some((r) => r.table === 'models')).toBe(false);
    });

    it('creates model, edits only changed fields, skips empty diff, and handles deactivate/reactivate', async () => {
      sbModLeadMock.state.rpcResponses.set('models_create', {
        data: 'mdl-uuid-1',
        error: null,
      });
      sbModLeadMock.state.pushTableResponse('models_admin', {
        data: sampleModelRow,
        error: null,
      });

      const created = await supabaseModelsService.create(ownerActor, {
        brand: 'Veloce',
        name: 'Apex 250R',
        engine_cc: 249,
        default_price: 48500000,
        warranty_months: 24,
      });
      expect(created.id).toBe('mdl-uuid-1');
      expect(sbModLeadMock.rpcCalls[0]).toEqual({
        fn: 'models_create',
        params: {
          p_brand: 'Veloce',
          p_name: 'Apex 250R',
          p_engine_cc: 249,
          p_default_price: 48500000,
          p_warranty_months: 24,
        },
      });

      // Update with minimal diff
      sbModLeadMock.state.pushTableResponse('models_admin', { data: sampleModelRow, error: null });
      sbModLeadMock.state.pushTableResponse('models_admin', {
        data: { ...sampleModelRow, default_price: 51000000 },
        error: null,
      });

      const updated = await supabaseModelsService.update(ownerActor, 'mdl-uuid-1', {
        brand: 'Veloce',
        default_price: 51000000,
      });
      expect(updated.default_price).toBe(51000000);
      expect(sbModLeadMock.rpcCalls[1]).toEqual({
        fn: 'models_update',
        params: {
          p_id: 'mdl-uuid-1',
          p_changes: { default_price: 51000000 },
        },
      });

      // No-op update does NOT fire models_update RPC
      sbModLeadMock.state.pushTableResponse('models_admin', { data: sampleModelRow, error: null });
      const rpcCountBefore = sbModLeadMock.rpcCalls.length;
      await supabaseModelsService.update(ownerActor, 'mdl-uuid-1', { brand: 'Veloce' });
      expect(sbModLeadMock.rpcCalls.length).toBe(rpcCountBefore);

      // Deactivate requires reason; Reactivate sends null when omitted
      sbModLeadMock.state.pushTableResponse('models_admin', {
        data: { ...sampleModelRow, is_active: false, deactivation_reason: 'End of season' },
        error: null,
      });
      await supabaseModelsService.deactivate(ownerActor, 'mdl-uuid-1', 'End of season');
      expect(sbModLeadMock.rpcCalls[sbModLeadMock.rpcCalls.length - 1]).toEqual({
        fn: 'models_set_active',
        params: { p_id: 'mdl-uuid-1', p_active: false, p_reason: 'End of season' },
      });

      sbModLeadMock.state.pushTableResponse('models_admin', {
        data: { ...sampleModelRow, is_active: true, deactivation_reason: null },
        error: null,
      });
      await supabaseModelsService.reactivate(ownerActor, 'mdl-uuid-1');
      expect(sbModLeadMock.rpcCalls[sbModLeadMock.rpcCalls.length - 1]).toEqual({
        fn: 'models_set_active',
        params: { p_id: 'mdl-uuid-1', p_active: true, p_reason: null },
      });
    });

    it('surfaces 23505 duplicate model errors with field=name for inline form rendering', async () => {
      sbModLeadMock.state.rpcResponses.set('models_create', {
        data: null,
        error: { code: '23505', message: 'duplicate key value violates unique constraint' },
      });

      await expect(
        supabaseModelsService.create(ownerActor, {
          brand: 'Veloce',
          name: 'Apex 250R',
          engine_cc: 249,
          default_price: 48500000,
          warranty_months: 24,
        }),
      ).rejects.toMatchObject({
        status: 409,
        code: '23505',
        field: 'name',
      });
    });
  });

  describe('supabaseLeadsService Queries & RPCs', () => {
    it('builds server-side filtered/sorted/paginated query with escaped wildcards and follow_up_date->next_follow_up_date', async () => {
      sbModLeadMock.state.tableDefault.set('leads_admin', {
        data: [sampleLeadRow],
        error: null,
        count: 1,
      });

      const res = await supabaseLeadsService.listPaged(ownerActor, {
        status: 'Contacted',
        search: '50%_test,(drop)',
        sortBy: 'follow_up_date',
        sortDir: 'asc',
        page: 1,
        pageSize: 15,
      });

      expect(res.totalCount).toBe(1);
      expect(res.items[0].status).toBe('New');

      const rec = sbModLeadMock.records[0];
      expect(rec.table).toBe('leads_admin');
      expect(rec.selectOpts).toEqual({ count: 'exact' });
      expect(rec.eqs).toContainEqual(['status', 'contacted']);

      const expectedEscaped = escapeIlikePattern('50%_test,(drop)');
      expect(rec.ors).toEqual([
        `name.ilike.%${expectedEscaped}%,phone.ilike.%${expectedEscaped}%,email.ilike.%${expectedEscaped}%`,
      ]);
      expect(rec.orders[0]).toEqual({
        col: 'next_follow_up_date',
        opts: { ascending: true, nullsFirst: false },
      });
      expect(rec.range).toEqual([15, 29]);
    });

    it('runs lightweight head count queries per status and local-date due follow-up query', async () => {
      sbModLeadMock.state.pushTableResponse('leads_admin', { data: null, error: null, count: 3 });
      sbModLeadMock.state.pushTableResponse('leads_admin', { data: null, error: null, count: 2 });
      sbModLeadMock.state.pushTableResponse('leads_admin', { data: null, error: null, count: 1 });
      sbModLeadMock.state.pushTableResponse('leads_admin', { data: null, error: null, count: 4 });

      const counts = await supabaseLeadsService.getStatusCounts(ownerActor);
      expect(counts).toEqual({
        all: 10,
        New: 3,
        Contacted: 2,
        Converted: 1,
        Closed: 4,
      });
      expect(sbModLeadMock.records.every((r) => r.selectCols === 'id')).toBe(true);
      expect(
        sbModLeadMock.records.every(
          (r) =>
            JSON.stringify(r.selectOpts) === JSON.stringify({ count: 'exact', head: true }),
        ),
      ).toBe(true);

      sbModLeadMock.records.length = 0;
      sbModLeadMock.state.pushTableResponse('leads_admin', {
        data: [sampleLeadRow],
        error: null,
      });

      const due = await supabaseLeadsService.getFollowUpsDue(ownerActor, '2026-10-12');
      expect(due).toHaveLength(1);
      const dueRec = sbModLeadMock.records[0];
      expect(dueRec.ins).toContainEqual(['status', ['new', 'contacted']]);
      expect(dueRec.ltes).toContainEqual(['next_follow_up_date', '2026-10-12']);
      expect(dueRec.orders[0]).toEqual({
        col: 'next_follow_up_date',
        opts: { ascending: true },
      });
    });

    it('loads lead detail + follow-ups and calls leads_update, leads_close, leads_add_follow_up, leads_complete_follow_up', async () => {
      const fuRow: DbLeadFollowUpRow = {
        id: 'lfu-uuid-1',
        lead_id: 'lead-uuid-1',
        note: 'Call prospect',
        due_date: '2026-10-12',
        done_at: null,
        done_by_name: null,
        created_at: '2026-10-10T10:00:00.000Z',
      };
      sbModLeadMock.state.pushTableResponse('leads_admin', { data: sampleLeadRow, error: null });
      sbModLeadMock.state.pushTableResponse('lead_follow_ups', { data: [fuRow], error: null });

      const detail = await supabaseLeadsService.getById(ownerActor, 'lead-uuid-1');
      expect(detail?.follow_ups).toHaveLength(1);
      expect(detail?.notes_text).toBe('Called once, asked for showroom appointment.');

      // leads_update for notes + status
      sbModLeadMock.state.pushTableResponse('leads_admin', {
        data: { ...sampleLeadRow, status: 'contacted', notes: 'Updated note' },
        error: null,
      });
      await supabaseLeadsService.update(ownerActor, 'lead-uuid-1', {
        status: 'Contacted',
        notes: 'Updated note',
      });
      expect(sbModLeadMock.rpcCalls[sbModLeadMock.rpcCalls.length - 1]).toEqual({
        fn: 'leads_update',
        params: {
          p_id: 'lead-uuid-1',
          p_changes: { status: 'contacted', notes: 'Updated note' },
        },
      });

      // leads_add_follow_up
      sbModLeadMock.state.rpcResponses.set('leads_add_follow_up', {
        data: 'lfu-uuid-2',
        error: null,
      });
      sbModLeadMock.state.pushTableResponse('lead_follow_ups', {
        data: { ...fuRow, id: 'lfu-uuid-2', due_date: '2026-10-16', note: 'Confirm test ride' },
        error: null,
      });
      const added = await supabaseLeadsService.addFollowUp(ownerActor, 'lead-uuid-1', {
        note: 'Confirm test ride',
        due_date: '2026-10-16',
      });
      expect(added.id).toBe('lfu-uuid-2');
      expect(sbModLeadMock.rpcCalls[sbModLeadMock.rpcCalls.length - 1]).toEqual({
        fn: 'leads_add_follow_up',
        params: {
          p_lead_id: 'lead-uuid-1',
          p_note: 'Confirm test ride',
          p_due_date: '2026-10-16',
        },
      });

      // leads_complete_follow_up
      sbModLeadMock.state.pushTableResponse('lead_follow_ups', {
        data: { ...fuRow, done_at: '2026-10-12T12:00:00.000Z', done_by_name: 'Dawit Bekele' },
        error: null,
      });
      const completed = await supabaseLeadsService.completeFollowUp(ownerActor, 'lfu-uuid-1');
      expect(completed.done_by_name).toBe('Dawit Bekele');
      expect(sbModLeadMock.rpcCalls[sbModLeadMock.rpcCalls.length - 1]).toEqual({
        fn: 'leads_complete_follow_up',
        params: { p_id: 'lfu-uuid-1' },
      });

      // leads_close
      sbModLeadMock.state.pushTableResponse('leads_admin', {
        data: { ...sampleLeadRow, status: 'closed', closed_reason: 'Bought elsewhere' },
        error: null,
      });
      const closed = await supabaseLeadsService.close(ownerActor, 'lead-uuid-1', 'Bought elsewhere');
      expect(closed.status).toBe('Closed');
      expect(sbModLeadMock.rpcCalls[sbModLeadMock.rpcCalls.length - 1]).toEqual({
        fn: 'leads_close',
        params: { p_id: 'lead-uuid-1', p_reason: 'Bought elsewhere' },
      });

      // convertToCustomer rejects cleanly when dataSources.customers is rolled back to mock
      const mutableDataSources = appConfig.dataSources as { customers: 'supabase' | 'mock' };
      const prevCustomersSource = mutableDataSources.customers;
      mutableDataSources.customers = 'mock';
      try {
        await expect(
          supabaseLeadsService.convertToCustomer(ownerActor, 'lead-uuid-1', {
            full_name: 'Meron Tadesse',
            phone: '+251911555111',
            address: 'Addis Ababa',
            national_id_number: 'ETH-1',
          }),
        ).rejects.toThrow('Customers is not connected to the database yet.');
      } finally {
        mutableDataSources.customers = prevCustomersSource;
      }
    });
  });
});

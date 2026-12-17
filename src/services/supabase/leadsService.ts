import { appConfig } from '@/config/app';
import { permissions } from '@/config/permissions';
import { supabase } from '@/lib/supabase';
import type { LeadService } from '@/services/api';
import { ServiceError } from '@/services/mock/store';
import type {
  LeadDetailDTO,
  LeadEnrichedDTO,
  LeadFollowUpDTO,
  LeadSortField,
  LeadStatus,
  LeadStatusCountsDTO,
} from '@/types';
import { mapSupabaseCustomerError } from './customersMapper';
import { fetchCustomerAdminById } from './customersService';
import { escapeIlikePattern } from './errors';
import {
  buildUpdateLeadChanges,
  type DbLeadAdminRow,
  type DbLeadFollowUpRow,
  type DbLeadStatus,
  mapLeadAdminRowToDTO,
  mapLeadFollowUpRowToDTO,
  mapSupabaseLeadError,
  toDbLeadStatus,
} from './leadsMapper';
import { handleSupabaseSessionExpired } from './session';

export const LEADS_ADMIN_COLUMNS =
  'id,name,phone,email,message,source,status,motorcycle_id,bike_brand,bike_model,bike_color,bike_year,bike_vin,preferred_visit_date,notes,converted_customer_id,closed_reason,next_follow_up_date,next_follow_up_note,created_at,updated_at';

export const LEAD_FOLLOW_UPS_COLUMNS =
  'id,lead_id,note,due_date,done_at,done_by_name,created_at';

const SORT_COLUMN_MAP: Record<LeadSortField, string> = {
  created_at: 'created_at',
  name: 'name',
  source: 'source',
  status: 'status',
  follow_up_date: 'next_follow_up_date',
};

function handleError(err: unknown): never {
  throw mapSupabaseLeadError(err, handleSupabaseSessionExpired);
}

async function fetchLeadRowById(id: string): Promise<LeadEnrichedDTO> {
  const { data, error } = await supabase
    .from('leads_admin')
    .select(LEADS_ADMIN_COLUMNS)
    .eq('id', id)
    .maybeSingle();

  if (error) handleError(error);
  if (!data) {
    throw new ServiceError('Lead record not found.', 404, 'P0002');
  }
  return mapLeadAdminRowToDTO(data as DbLeadAdminRow);
}

async function fetchFollowUpById(id: string): Promise<LeadFollowUpDTO | null> {
  const { data, error } = await supabase
    .from('lead_follow_ups')
    .select(LEAD_FOLLOW_UPS_COLUMNS)
    .eq('id', id)
    .maybeSingle();

  if (error) handleError(error);
  return data ? mapLeadFollowUpRowToDTO(data as DbLeadFollowUpRow) : null;
}

export const supabaseLeadsService: LeadService = {
  async list(actor) {
    const res = await this.listPaged(actor, { page: 0, pageSize: 200 });
    return res.items;
  },

  async listPaged(_actor, params) {
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const sortColumn = params?.sortBy
      ? SORT_COLUMN_MAP[params.sortBy] ?? 'created_at'
      : 'created_at';
    const ascending = params?.sortDir === 'asc';

    let query = supabase
      .from('leads_admin')
      .select(LEADS_ADMIN_COLUMNS, { count: 'exact' });

    if (params?.status) {
      query = query.eq('status', toDbLeadStatus(params.status));
    }

    if (params?.search && params.search.trim()) {
      const escaped = escapeIlikePattern(params.search);
      if (escaped) {
        query = query.or(
          `name.ilike.%${escaped}%,phone.ilike.%${escaped}%,email.ilike.%${escaped}%`,
        );
      }
    }

    if (sortColumn === 'next_follow_up_date') {
      query = query.order(sortColumn, { ascending, nullsFirst: false });
    } else {
      query = query.order(sortColumn, { ascending });
    }
    if (sortColumn !== 'created_at') {
      query = query.order('created_at', { ascending: false });
    }

    let data: DbLeadAdminRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    try {
      const res = await query.range(from, to);
      data = (res.data ?? null) as DbLeadAdminRow[] | null;
      count = res.count ?? null;
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);

    const rows = data ?? [];
    return {
      items: rows.map(mapLeadAdminRowToDTO),
      totalCount: count ?? rows.length,
      page,
      pageSize,
    };
  },

  async getStatusCounts() {
    const statuses: { ui: LeadStatus; db: DbLeadStatus }[] = [
      { ui: 'New', db: 'new' },
      { ui: 'Contacted', db: 'contacted' },
      { ui: 'Converted', db: 'converted' },
      { ui: 'Closed', db: 'closed' },
    ];

    let results: { ui: LeadStatus; count: number; error: unknown }[];
    try {
      results = await Promise.all(
        statuses.map(async (st) => {
          const res = await supabase
            .from('leads_admin')
            .select('id', { count: 'exact', head: true })
            .eq('status', st.db);
          return { ui: st.ui, count: res.count ?? 0, error: res.error };
        }),
      );
    } catch (err) {
      handleError(err);
    }

    const firstErr = results.find((r) => r.error)?.error;
    if (firstErr) handleError(firstErr);

    const counts: LeadStatusCountsDTO = {
      all: 0,
      New: 0,
      Contacted: 0,
      Converted: 0,
      Closed: 0,
    };

    for (const r of results) {
      counts[r.ui] = r.count;
      counts.all += r.count;
    }
    return counts;
  },

  async getFollowUpsDue(_actor, localToday) {
    let data: DbLeadAdminRow[] | null = null;
    let error: unknown = null;

    try {
      const res = await supabase
        .from('leads_admin')
        .select(LEADS_ADMIN_COLUMNS)
        .in('status', ['new', 'contacted'])
        .lte('next_follow_up_date', localToday)
        .order('next_follow_up_date', { ascending: true })
        .range(0, 99);
      data = (res.data ?? null) as DbLeadAdminRow[] | null;
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);
    return (data ?? []).map(mapLeadAdminRowToDTO);
  },

  async getById(_actor, id): Promise<LeadDetailDTO | null> {
    let leadRes: { data: unknown; error: unknown };
    let followUpsRes: { data: unknown; error: unknown };

    try {
      [leadRes, followUpsRes] = await Promise.all([
        supabase
          .from('leads_admin')
          .select(LEADS_ADMIN_COLUMNS)
          .eq('id', id)
          .maybeSingle(),
        supabase
          .from('lead_follow_ups')
          .select(LEAD_FOLLOW_UPS_COLUMNS)
          .eq('lead_id', id)
          .order('done_at', { ascending: true, nullsFirst: true })
          .order('due_date', { ascending: true })
          .order('created_at', { ascending: true }),
      ]);
    } catch (err) {
      handleError(err);
    }

    if (leadRes.error) handleError(leadRes.error);
    if (followUpsRes.error) handleError(followUpsRes.error);

    if (!leadRes.data) return null;

    const base = mapLeadAdminRowToDTO(leadRes.data as DbLeadAdminRow);
    const followUps = ((followUpsRes.data ?? []) as DbLeadFollowUpRow[]).map(
      mapLeadFollowUpRowToDTO,
    );

    return {
      ...base,
      follow_ups: followUps,
    };
  },

  async update(_actor, id, patch) {
    const changes = buildUpdateLeadChanges(patch);
    if (Object.keys(changes).length === 0) {
      return fetchLeadRowById(id);
    }

    let error: unknown = null;
    try {
      const res = await supabase.rpc('leads_update', {
        p_id: id,
        p_changes: changes,
      });
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);
    return fetchLeadRowById(id);
  },

  async updateStatus(actor, id, status) {
    if (status !== 'New' && status !== 'Contacted') {
      throw new ServiceError(
        'Lead status can only be changed between New and Contacted here.',
        400,
        '23514',
      );
    }
    return this.update(actor, id, { status });
  },

  async addNote() {
    throw new ServiceError(
      'Lead notes use a single notes field saved via update.',
      400,
      '23514',
    );
  },

  async addFollowUp(_actor, leadId, input) {
    const trimmedNote = input.note.trim();
    if (!trimmedNote) {
      throw new ServiceError('Follow-up note is required.', 400, '23514');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.due_date)) {
      throw new ServiceError('Valid follow-up date (YYYY-MM-DD) is required.', 400, '22P02');
    }

    let data: unknown = null;
    let error: unknown = null;

    try {
      const res = await supabase.rpc('leads_add_follow_up', {
        p_lead_id: leadId,
        p_note: trimmedNote,
        p_due_date: input.due_date,
      });
      data = res.data;
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);

    const createdId =
      typeof data === 'string'
        ? data
        : data && typeof data === 'object' && 'id' in data
          ? String((data as { id: unknown }).id)
          : '';

    if (createdId) {
      const row = await fetchFollowUpById(createdId);
      if (row) return row;
    }

    return {
      id: createdId || `lfu-${Date.now()}`,
      lead_id: leadId,
      note: trimmedNote,
      due_date: input.due_date,
      created_at: new Date().toISOString(),
    };
  },

  async completeFollowUp(_actor, followUpId) {
    let error: unknown = null;
    try {
      const res = await supabase.rpc('leads_complete_follow_up', {
        p_id: followUpId,
      });
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);

    const updated = await fetchFollowUpById(followUpId);
    if (updated) return updated;

    return {
      id: followUpId,
      lead_id: '',
      note: '',
      due_date: new Date().toISOString().slice(0, 10),
      done_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    };
  },

  async close(_actor, id, reason) {
    const trimmed = reason.trim();
    if (!trimmed) {
      throw new ServiceError('Close reason is required.', 400, '23514');
    }

    let error: unknown = null;
    try {
      const res = await supabase.rpc('leads_close', {
        p_id: id,
        p_reason: trimmed,
      });
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);
    return fetchLeadRowById(id);
  },

  async convertToCustomer(actor, leadId, customerInput) {
    if (appConfig.dataSources.customers !== 'supabase') {
      throw new ServiceError('Customers is not connected to the database yet.', 400);
    }
    if (!permissions.canManageLeads(actor.role)) {
      throw new ServiceError('Only Owner or Manager can convert leads to customers.', 403, '42501');
    }

    let data: unknown = null;
    let error: unknown = null;
    try {
      const res = await supabase.rpc('leads_convert_to_customer', {
        p_lead_id: leadId,
        p_full_name: customerInput.full_name.trim(),
        p_phone: customerInput.phone.trim(),
        p_email: customerInput.email?.trim() ? customerInput.email.trim() : null,
        p_address: customerInput.address.trim(),
        p_national_id_no: customerInput.national_id_number.trim(),
      });
      data = res.data;
      error = res.error;
    } catch (err) {
      throw mapSupabaseCustomerError(err, handleSupabaseSessionExpired);
    }

    if (error) {
      throw mapSupabaseCustomerError(error, handleSupabaseSessionExpired);
    }

    const customerId =
      typeof data === 'string'
        ? data
        : data && typeof data === 'object' && 'id' in data
          ? String((data as { id: unknown }).id)
          : '';

    if (!customerId) {
      throw new ServiceError('Lead converted, but no customer ID was returned.', 500);
    }

    const [lead, customer] = await Promise.all([
      fetchLeadRowById(leadId),
      fetchCustomerAdminById(customerId),
    ]);

    return { lead, customer };
  },
};

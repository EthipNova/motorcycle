import { permissions } from '@/config/permissions';
import { normalizePhone } from '@/lib/format';
import {
  calcCustomerOwes,
  computeInstallmentStatus,
} from '@/lib/finance';
import type { CustomerService, LeadService } from '@/services/api';
import type {
  Customer,
  CustomerListDTO,
  LeadDetailDTO,
  LeadEnrichedDTO,
  LeadFollowUpDTO,
  LeadStatusCountsDTO,
  WarrantyEnrichedDTO,
} from '@/types';
import { getDb, saveDb, ServiceError, simulateLatency } from '../store';
import { appendAudit, maskSaleForRole } from '../rules/masking';
import { assertPermission } from '../rules/businessRules';
import { differenceInDays, parseISO, startOfDay } from 'date-fns';

function enrichCustomer(c: Customer, db: ReturnType<typeof getDb>): CustomerListDTO {
  const customerSales = db.sales.filter((s) => s.customer_id === c.id && s.status !== 'Cancelled');
  const balanceOwed = customerSales.reduce(
    (sum, s) => sum + calcCustomerOwes(s, db.payments, db.returns),
    0,
  );
  const hasOverdue = customerSales.some((s) =>
    computeInstallmentStatus(s, db.payments).some((r) => r.state === 'Overdue'),
  );
  const purchasedVins = customerSales
    .map((s) => db.motorcycles.find((b) => b.id === s.motorcycle_id)?.vin)
    .filter((v): v is string => Boolean(v));

  return {
    ...c,
    purchases_count: customerSales.length,
    balance_owed: balanceOwed,
    has_overdue: hasOverdue,
    purchased_vins: purchasedVins,
  };
}

function enrichLead(lead: ReturnType<typeof getDb>['leads'][number], db: ReturnType<typeof getDb>): LeadEnrichedDTO {
  const bike = lead.motorcycle_id
    ? db.motorcycles.find((b) => b.id === lead.motorcycle_id)
    : undefined;
  const model = bike ? db.models.find((m) => m.id === bike.model_id) : undefined;
  return {
    ...lead,
    bike_label: model ? `${model.brand} ${model.name} (${bike?.color ?? ''})` : undefined,
    bike_status: bike?.status,
    bike_vin: bike?.vin,
    notes_text: lead.notes.map((n) => n.text).join('\n\n'),
  };
}

function buildMockFollowUps(lead: ReturnType<typeof getDb>['leads'][number]): LeadFollowUpDTO[] {
  const items: LeadFollowUpDTO[] = [];
  if (lead.follow_up_date) {
    items.push({
      id: `lfu-${lead.id}-next`,
      lead_id: lead.id,
      note: 'Scheduled follow-up',
      due_date: lead.follow_up_date,
      created_at: lead.created_at,
    });
  }
  return items;
}

export const mockLeadService: LeadService = {
  async list(actor) {
    await simulateLatency(180, 320);
    assertPermission(permissions.canManageLeads(actor.role));
    const db = getDb();
    return db.leads
      .slice()
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .map((l) => enrichLead(l, db));
  },

  async listPaged(actor, params) {
    await simulateLatency(180, 300);
    assertPermission(permissions.canManageLeads(actor.role));
    const db = getDb();
    let list = db.leads.map((l) => enrichLead(l, db));
    if (params?.status) {
      list = list.filter((l) => l.status === params.status);
    }
    if (params?.search && params.search.trim()) {
      const q = params.search.trim().toLowerCase();
      list = list.filter(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          l.phone.toLowerCase().includes(q) ||
          (l.email?.toLowerCase().includes(q) ?? false),
      );
    }
    const dir = params?.sortDir === 'asc' ? 1 : -1;
    const sortBy = params?.sortBy ?? 'created_at';
    list.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name) * dir;
      if (sortBy === 'source') return a.source.localeCompare(b.source) * dir;
      if (sortBy === 'status') return a.status.localeCompare(b.status) * dir;
      if (sortBy === 'follow_up_date') {
        return (a.follow_up_date ?? '').localeCompare(b.follow_up_date ?? '') * dir;
      }
      return (new Date(a.created_at).getTime() - new Date(b.created_at).getTime()) * dir;
    });
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const start = page * pageSize;
    return {
      items: list.slice(start, start + pageSize),
      totalCount: list.length,
      page,
      pageSize,
    };
  },

  async getStatusCounts(actor) {
    await simulateLatency(100, 180);
    assertPermission(permissions.canManageLeads(actor.role));
    const db = getDb();
    const counts: LeadStatusCountsDTO = {
      all: db.leads.length,
      New: 0,
      Contacted: 0,
      Converted: 0,
      Closed: 0,
    };
    for (const l of db.leads) {
      counts[l.status] += 1;
    }
    return counts;
  },

  async getFollowUpsDue(actor, localToday) {
    await simulateLatency(100, 180);
    assertPermission(permissions.canManageLeads(actor.role));
    const db = getDb();
    return db.leads
      .filter(
        (l) =>
          (l.status === 'New' || l.status === 'Contacted') &&
          l.follow_up_date &&
          l.follow_up_date <= localToday,
      )
      .sort((a, b) => (a.follow_up_date ?? '').localeCompare(b.follow_up_date ?? ''))
      .map((l) => enrichLead(l, db));
  },

  async getById(actor, id): Promise<LeadDetailDTO | null> {
    await simulateLatency(150, 260);
    assertPermission(permissions.canManageLeads(actor.role));
    const db = getDb();
    const lead = db.leads.find((l) => l.id === id);
    if (!lead) return null;
    return {
      ...enrichLead(lead, db),
      follow_ups: buildMockFollowUps(lead),
    };
  },

  async update(actor, id, patch) {
    await simulateLatency(200, 320);
    assertPermission(permissions.canManageLeads(actor.role));
    const db = getDb();
    const lead = db.leads.find((l) => l.id === id);
    if (!lead) throw new ServiceError('Lead not found.', 404);
    if (lead.status === 'Converted' || lead.status === 'Closed') {
      throw new ServiceError('Closed or converted leads cannot be changed.', 400);
    }
    const oldSnap = { status: lead.status };
    if (patch.status) {
      lead.status = patch.status;
    }
    if (patch.notes !== undefined) {
      const trimmed = patch.notes.trim();
      lead.notes = trimmed
        ? [{ id: `ln-${Date.now()}`, text: trimmed, author_name: actor.name, created_at: new Date().toISOString() }]
        : [];
    }
    appendAudit(db, actor, {
      action: 'UPDATE_LEAD',
      table: 'leads',
      record_id: lead.id,
      old_value: oldSnap,
      new_value: { status: lead.status, notes_updated: patch.notes !== undefined },
    });
    saveDb(db);
    return enrichLead(lead, db);
  },

  async addFollowUp(actor, leadId, input) {
    await simulateLatency(180, 280);
    assertPermission(permissions.canManageLeads(actor.role));
    const db = getDb();
    const lead = db.leads.find((l) => l.id === leadId);
    if (!lead) throw new ServiceError('Lead not found.', 404);
    lead.follow_up_date = input.due_date;
    saveDb(db);
    return {
      id: `lfu-${Date.now()}`,
      lead_id: lead.id,
      note: input.note.trim(),
      due_date: input.due_date,
      created_at: new Date().toISOString(),
    };
  },

  async completeFollowUp(actor, _followUpId) {
    await simulateLatency(150, 250);
    assertPermission(permissions.canManageLeads(actor.role));
    return {
      id: _followUpId,
      lead_id: '',
      note: 'Completed',
      due_date: new Date().toISOString().slice(0, 10),
      done_at: new Date().toISOString(),
      done_by_name: actor.name,
      created_at: new Date().toISOString(),
    };
  },

  async updateStatus(actor, id, status, followUpDate) {
    await simulateLatency(200, 320);
    assertPermission(permissions.canManageLeads(actor.role));
    const db = getDb();
    const lead = db.leads.find((l) => l.id === id);
    if (!lead) throw new ServiceError('Lead not found.', 404);
    const oldStatus = lead.status;
    lead.status = status;
    if (followUpDate !== undefined) lead.follow_up_date = followUpDate || undefined;
    appendAudit(db, actor, {
      action: 'UPDATE_LEAD_STATUS',
      table: 'leads',
      record_id: lead.id,
      old_value: { status: oldStatus },
      new_value: { status: lead.status, follow_up_date: lead.follow_up_date },
    });
    saveDb(db);
    return enrichLead(lead, db);
  },

  async addNote(actor, id, text) {
    await simulateLatency(180, 300);
    assertPermission(permissions.canManageLeads(actor.role));
    if (!text.trim()) throw new ServiceError('Note text is required.', 400);
    const db = getDb();
    const lead = db.leads.find((l) => l.id === id);
    if (!lead) throw new ServiceError('Lead not found.', 404);
    lead.notes.unshift({
      id: `ln-${Date.now()}`,
      text: text.trim(),
      author_name: actor.name,
      created_at: new Date().toISOString(),
    });
    if (lead.status === 'New') lead.status = 'Contacted';
    saveDb(db);
    return enrichLead(lead, db);
  },

  async close(actor, id, reason) {
    await simulateLatency(200, 320);
    assertPermission(permissions.canManageLeads(actor.role));
    if (!reason.trim()) throw new ServiceError('Close reason is required.', 400);
    const db = getDb();
    const lead = db.leads.find((l) => l.id === id);
    if (!lead) throw new ServiceError('Lead not found.', 404);
    const oldStatus = lead.status;
    lead.status = 'Closed';
    lead.close_reason = reason.trim();
    appendAudit(db, actor, {
      action: 'CLOSE_LEAD',
      table: 'leads',
      record_id: lead.id,
      old_value: { status: oldStatus },
      new_value: { status: 'Closed', reason: lead.close_reason },
    });
    saveDb(db);
    return enrichLead(lead, db);
  },

  async convertToCustomer(actor, leadId, customerInput) {
    await simulateLatency(240, 400);
    assertPermission(permissions.canManageLeads(actor.role));
    const db = getDb();
    const lead = db.leads.find((l) => l.id === leadId);
    if (!lead) throw new ServiceError('Lead not found.', 404);

    const customer: Customer = {
      ...customerInput,
      id: `cus-${Date.now()}`,
      phone: normalizePhone(customerInput.phone),
      follow_up_history: customerInput.follow_up_note
        ? [
            {
              id: `fu-${Date.now()}`,
              note: customerInput.follow_up_note,
              due_date: customerInput.follow_up_date,
              done: false,
              created_by: actor.id,
              created_at: new Date().toISOString(),
            },
          ]
        : [],
      created_at: new Date().toISOString(),
    };
    db.customers.unshift(customer);

    lead.status = 'Converted';
    lead.converted_customer_id = customer.id;

    appendAudit(db, actor, {
      action: 'CONVERT_LEAD_TO_CUSTOMER',
      table: 'leads',
      record_id: lead.id,
      old_value: { status: 'Contacted' },
      new_value: { status: 'Converted', customer_id: customer.id },
    });
    saveDb(db);

    return {
      lead: enrichLead(lead, db),
      customer: enrichCustomer(customer, db),
    };
  },
};

export const mockCustomerService: CustomerService = {
  async list(actor, search) {
    await simulateLatency(180, 320);
    assertPermission(permissions.canManageCustomers(actor.role));
    const db = getDb();
    let list = db.customers.map((c) => enrichCustomer(c, db));

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (c) =>
          c.full_name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.national_id_number.toLowerCase().includes(q) ||
          c.purchased_vins.some((vin) => vin.toLowerCase().includes(q)),
      );
    }

    return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },

  async listPaged(actor, params) {
    await simulateLatency(180, 300);
    assertPermission(permissions.canManageCustomers(actor.role));
    const list = await this.list(actor, params?.search);
    const dir = params?.sortDir === 'asc' ? 1 : -1;
    const sortBy = params?.sortBy ?? 'created_at';
    const sorted = list.slice().sort((a, b) => {
      if (sortBy === 'full_name') return a.full_name.localeCompare(b.full_name) * dir;
      if (sortBy === 'balance_owed') return (a.balance_owed - b.balance_owed) * dir;
      if (sortBy === 'follow_up_date') {
        return (a.follow_up_date ?? '').localeCompare(b.follow_up_date ?? '') * dir;
      }
      return (new Date(a.created_at).getTime() - new Date(b.created_at).getTime()) * dir;
    });
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const start = page * pageSize;
    return {
      items: sorted.slice(start, start + pageSize),
      totalCount: sorted.length,
      page,
      pageSize,
    };
  },

  async getById(actor, id) {
    await simulateLatency(200, 340);
    assertPermission(permissions.canManageCustomers(actor.role));
    const db = getDb();
    const customer = db.customers.find((c) => c.id === id);
    if (!customer) return null;

    const customerSales = db.sales
      .filter((s) => s.customer_id === id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const saleIds = new Set(customerSales.map((s) => s.id));

    const payments = db.payments
      .filter((p) => saleIds.has(p.sale_id))
      .sort((a, b) => new Date(b.paid_at).getTime() - new Date(a.paid_at).getTime())
      .map((p) => {
        const s = customerSales.find((sal) => sal.id === p.sale_id)!;
        const bike = db.motorcycles.find((b) => b.id === s.motorcycle_id);
        const model = bike ? db.models.find((m) => m.id === bike.model_id) : undefined;
        const receiver = db.users.find((u) => u.id === p.received_by);
        return {
          ...p,
          sale_no: s.sale_no,
          customer_id: customer.id,
          customer_name: customer.full_name,
          bike_vin: bike?.vin ?? '',
          bike_label: model ? `${model.brand} ${model.name}` : 'Motorcycle',
          received_by_name: receiver?.name ?? 'Staff',
        };
      });

    const today = startOfDay(new Date());
    const warranties: WarrantyEnrichedDTO[] = db.warranties
      .filter((w) => w.customer_id === id)
      .map((w) => {
        const s = customerSales.find((sal) => sal.id === w.sale_id);
        const bike = db.motorcycles.find((b) => b.id === w.motorcycle_id);
        const model = bike ? db.models.find((m) => m.id === bike.model_id) : undefined;
        const diff = differenceInDays(startOfDay(parseISO(w.end_date)), today);
        const status = w.voided_at ? 'Voided' : diff < 0 ? 'Expired' : 'Active';
        return {
          ...w,
          status,
          days_remaining: status === 'Active' ? diff : 0,
          sale_no: s?.sale_no ?? '',
          bike_vin: bike?.vin ?? '',
          bike_label: model ? `${model.brand} ${model.name}` : 'Motorcycle',
          customer_name: customer.full_name,
          customer_phone: customer.phone,
        };
      });

    return {
      customer: enrichCustomer(customer, db),
      sales: customerSales.map((s) => maskSaleForRole(s, db, actor.role)),
      payments,
      warranties,
    };
  },

  async create(actor, input) {
    await simulateLatency(220, 360);
    assertPermission(permissions.canManageCustomers(actor.role));
    const db = getDb();
    const customer: Customer = {
      ...input,
      id: `cus-${Date.now()}`,
      phone: normalizePhone(input.phone),
      follow_up_history: input.follow_up_note
        ? [
            {
              id: `fu-${Date.now()}`,
              note: input.follow_up_note,
              due_date: input.follow_up_date,
              done: false,
              created_by: actor.id,
              created_at: new Date().toISOString(),
            },
          ]
        : [],
      created_at: new Date().toISOString(),
    };
    db.customers.unshift(customer);
    appendAudit(db, actor, {
      action: 'CREATE_CUSTOMER',
      table: 'customers',
      record_id: customer.id,
      old_value: null,
      new_value: { full_name: customer.full_name, phone: customer.phone },
    });
    saveDb(db);
    return enrichCustomer(customer, db);
  },

  async update(actor, id, patch) {
    await simulateLatency(220, 340);
    assertPermission(permissions.canManageCustomers(actor.role));
    const db = getDb();
    const customer = db.customers.find((c) => c.id === id);
    if (!customer) throw new ServiceError('Customer not found.', 404);
    Object.assign(customer, {
      ...patch,
      phone: patch.phone ? normalizePhone(patch.phone) : customer.phone,
    });
    appendAudit(db, actor, {
      action: 'UPDATE_CUSTOMER',
      table: 'customers',
      record_id: customer.id,
      old_value: null,
      new_value: { full_name: customer.full_name, phone: customer.phone },
    });
    saveDb(db);
    return enrichCustomer(customer, db);
  },

  async addFollowUp(actor, customerId, input) {
    await simulateLatency(180, 300);
    assertPermission(permissions.canManageCustomers(actor.role));
    const db = getDb();
    const customer = db.customers.find((c) => c.id === customerId);
    if (!customer) throw new ServiceError('Customer not found.', 404);
    customer.follow_up_history.unshift({
      id: `fu-${Date.now()}`,
      note: input.note.trim(),
      due_date: input.due_date || undefined,
      done: false,
      created_by: actor.id,
      created_at: new Date().toISOString(),
    });
    customer.follow_up_date = input.due_date || customer.follow_up_date;
    customer.follow_up_note = input.note.trim();
    saveDb(db);
    const detail = await this.getById(actor, customerId);
    if (!detail) throw new ServiceError('Customer not found.', 404);
    return detail;
  },

  async toggleFollowUpDone(actor, customerId, entryId) {
    await simulateLatency(160, 260);
    assertPermission(permissions.canManageCustomers(actor.role));
    const db = getDb();
    const customer = db.customers.find((c) => c.id === customerId);
    if (!customer) throw new ServiceError('Customer not found.', 404);
    const entry = customer.follow_up_history.find((f) => f.id === entryId);
    if (entry) entry.done = !entry.done;
    saveDb(db);
    const detail = await this.getById(actor, customerId);
    if (!detail) throw new ServiceError('Customer not found.', 404);
    return detail;
  },

  async completeFollowUp(actor, customerId, entryId) {
    await simulateLatency(160, 260);
    assertPermission(permissions.canManageCustomers(actor.role));
    const db = getDb();
    const customer = db.customers.find((c) => c.id === customerId);
    if (!customer) throw new ServiceError('Customer not found.', 404);
    const entry = customer.follow_up_history.find((f) => f.id === entryId);
    if (entry) {
      entry.done = true;
      entry.done_at = new Date().toISOString();
      entry.done_by_name = actor.name;
    }
    saveDb(db);
    const detail = await this.getById(actor, customerId);
    if (!detail) throw new ServiceError('Customer not found.', 404);
    return detail;
  },
};

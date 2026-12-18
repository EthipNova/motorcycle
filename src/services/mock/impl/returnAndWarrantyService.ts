import { differenceInDays, parseISO, startOfDay } from 'date-fns';
import { permissions } from '@/config/permissions';
import { calcCustomerOwes, calcSalePositivePaid } from '@/lib/finance';
import { formatAddisAbabaDateISO } from '@/lib/format';
import type { ReturnService, WarrantyService } from '@/services/api';
import type {
  PaymentEnrichedDTO,
  ReturnFullDTO,
  ReturnListResultDTO,
  ReturnRecord,
  SaleDTO,
  Warranty,
  WarrantyEnrichedDTO,
  WarrantyListResultDTO,
} from '@/types';
import { getDb, saveDb, ServiceError, simulateLatency } from '../store';
import {
  appendAudit,
  maskReturnForRole,
  maskSaleForRole,
} from '../rules/masking';
import {
  assertManagerOrOwner,
  assertPermission,
  createPaymentRecord,
  nextReturnNo,
  recordBikeEvent,
} from '../rules/businessRules';

function enrichWarranty(w: Warranty, db: ReturnType<typeof getDb>): WarrantyEnrichedDTO {
  const sale = db.sales.find((s) => s.id === w.sale_id);
  const bike = db.motorcycles.find((b) => b.id === w.motorcycle_id);
  const model = bike ? db.models.find((m) => m.id === bike.model_id) : undefined;
  const customer = db.customers.find((c) => c.id === w.customer_id);
  const linkedRet = w.return_id ? db.returns.find((r) => r.id === w.return_id) : undefined;
  const today = startOfDay(new Date());
  const diff = differenceInDays(startOfDay(parseISO(w.end_date)), today);
  const status = w.voided_at ? 'Voided' : diff < 0 ? 'Expired' : 'Active';

  return {
    ...w,
    status,
    days_remaining: status === 'Active' ? diff : 0,
    sale_no: sale?.sale_no ?? '',
    bike_vin: bike?.vin ?? '',
    bike_label: model ? `${model.brand} ${model.name}` : 'Motorcycle',
    customer_name: customer?.full_name ?? '',
    customer_phone: customer?.phone ?? '',
    return_no: linkedRet?.return_no,
  };
}

export const mockReturnService: ReturnService = {
  async list(actor) {
    await simulateLatency(200, 340);
    const db = getDb();
    let list = db.returns.slice();

    if (actor.role === 'storekeeper') {
      // Storekeeper inspection queue: focus on Approved (to inspect) and Completed (history)
      list = list.filter((r) => r.status === 'Approved' || r.status === 'Completed');
    } else if (actor.role === 'sales') {
      list = list.filter((r) => r.requested_by === actor.id);
    } else if (!permissions.canApproveReturn(actor.role)) {
      throw new ServiceError('You do not have permission to view returns.', 403);
    }

    return list
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .map((r) => maskReturnForRole(r, db, actor.role));
  },

  async listPaged(actor, params) {
    const all = await this.list(actor);
    let filtered = all;
    if (params?.status) {
      filtered = filtered.filter((r) => r.status === params.status);
    }
    if (params?.saleId && actor.role !== 'storekeeper') {
      filtered = filtered.filter((r) => 'sale_id' in r && r.sale_id === params.saleId);
    }
    if ((params?.startDate || params?.endDate) && actor.role !== 'storekeeper') {
      filtered = filtered.filter((r) => {
        const d = r.created_at.slice(0, 10);
        if (params.startDate && d < params.startDate) return false;
        if (params.endDate && d > params.endDate) return false;
        return true;
      });
    }
    if (params?.search && params.search.trim()) {
      const q = params.search.trim().toLowerCase();
      filtered = filtered.filter((r) => {
        if ('customer_name' in r) {
          return (
            r.customer_name.toLowerCase().includes(q) ||
            r.customer_phone.toLowerCase().includes(q) ||
            r.bike_vin.toLowerCase().includes(q) ||
            r.sale_no.toLowerCase().includes(q) ||
            r.return_no.toLowerCase().includes(q)
          );
        }
        return r.bike_vin.toLowerCase().includes(q) || r.bike_label.toLowerCase().includes(q);
      });
    }
    const dir = params?.sortDir === 'asc' ? 1 : -1;
    const sortBy = params?.sortBy ?? 'created_at';
    filtered.sort((a, b) => {
      if (sortBy === 'status') return a.status.localeCompare(b.status) * dir;
      if (sortBy === 'refund_amount' && 'refund_amount' in a && 'refund_amount' in b) {
        return (a.refund_amount - b.refund_amount) * dir;
      }
      if (sortBy === 'customer_name' && 'customer_name' in a && 'customer_name' in b) {
        return a.customer_name.localeCompare(b.customer_name) * dir;
      }
      if (sortBy === 'sale_no' && 'sale_no' in a && 'sale_no' in b) {
        return a.sale_no.localeCompare(b.sale_no) * dir;
      }
      return (new Date(a.created_at).getTime() - new Date(b.created_at).getTime()) * dir;
    });
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const items = filtered.slice(page * pageSize, (page + 1) * pageSize);
    return {
      items,
      totalCount: filtered.length,
      page,
      pageSize,
    } satisfies ReturnListResultDTO;
  },

  async findEligibleSales(actor, search) {
    await simulateLatency(160, 260);
    assertPermission(permissions.canRequestReturn(actor.role));
    const db = getDb();
    let sales = db.sales.filter((s) => {
      if (actor.role === 'sales' && s.sold_by !== actor.id) return false;
      const openReturn = db.returns.some(
        (r) => r.sale_id === s.id && (r.status === 'Pending' || r.status === 'Approved' || r.status === 'Completed'),
      );
      if (openReturn) return false;
      return s.status === 'Completed';
    });
    let masked: SaleDTO[] = sales.map((s) => maskSaleForRole(s, db, actor.role));
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      masked = masked.filter(
        (s) =>
          s.sale_no.toLowerCase().includes(q) ||
          s.customer_name.toLowerCase().includes(q) ||
          s.bike_vin.toLowerCase().includes(q),
      );
    }
    return masked.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  },

  async getById(actor, id) {
    await simulateLatency(180, 300);
    const db = getDb();
    const ret = db.returns.find((r) => r.id === id);
    if (!ret) return null;
    if (
      actor.role !== 'owner' &&
      actor.role !== 'manager' &&
      actor.role !== 'storekeeper' &&
      ret.requested_by !== actor.id
    ) {
      throw new ServiceError('Access denied to this return record.', 403);
    }
    return maskReturnForRole(ret, db, actor.role);
  },

  async getRefundPayment(actor, returnId): Promise<PaymentEnrichedDTO | null> {
    await simulateLatency(120, 200);
    const db = getDb();
    const ret = db.returns.find((r) => r.id === returnId);
    if (!ret) return null;
    if (actor.role !== 'owner' && actor.role !== 'manager') return null;
    const pay = db.payments.find(
      (p) => p.sale_id === ret.sale_id && p.is_refund,
    );
    if (!pay) return null;
    const sale = db.sales.find((s) => s.id === ret.sale_id);
    const bike = sale ? db.motorcycles.find((b) => b.id === sale.motorcycle_id) : undefined;
    const model = bike ? db.models.find((m) => m.id === bike.model_id) : undefined;
    const customer = db.customers.find((c) => c.id === ret.customer_id);
    const receiver = db.users.find((u) => u.id === pay.received_by);
    return {
      ...pay,
      sale_no: sale?.sale_no ?? '',
      customer_id: ret.customer_id,
      customer_name: customer?.full_name ?? '',
      bike_vin: bike?.vin ?? '',
      bike_label: model ? `${model.brand} ${model.name}` : 'Motorcycle',
      received_by_name: receiver?.name ?? 'Staff',
      remaining_balance_after: sale ? calcCustomerOwes(sale, db.payments, db.returns) : undefined,
    };
  },

  async requestReturn(actor, input) {
    await simulateLatency(240, 400);
    assertPermission(permissions.canRequestReturn(actor.role));
    const db = getDb();
    const sale = db.sales.find((s) => s.id === input.sale_id);
    if (!sale) throw new ServiceError('Original sale not found.', 404);
    if (actor.role === 'sales' && sale.sold_by !== actor.id) {
      throw new ServiceError('Sales staff can only request returns for their own sales.', 403);
    }
    if (sale.status !== 'Completed') {
      throw new ServiceError('Only Completed (sold) sales can be returned. Cancel open reservations instead.', 400);
    }

    const existingOpen = db.returns.find(
      (r) => r.sale_id === sale.id && r.status !== 'Rejected',
    );
    if (existingOpen) {
      throw new ServiceError(`Return ${existingOpen.return_no} already exists for this sale.`, 409);
    }

    const maxRefund = calcSalePositivePaid(sale.id, db.payments);
    if (input.refund_amount < 0 || input.refund_amount > maxRefund) {
      throw new ServiceError('Refund amount cannot exceed total amount paid on this sale.', 400);
    }
    if (!input.reason.trim() || !(input.condition ?? '').trim()) {
      throw new ServiceError('Reason and bike condition are required.', 400);
    }

    const record: ReturnRecord = {
      id: `ret-${Date.now()}`,
      return_no: nextReturnNo(db),
      sale_id: sale.id,
      motorcycle_id: sale.motorcycle_id,
      customer_id: sale.customer_id,
      reason: input.reason.trim(),
      condition: (input.condition ?? '').trim(),
      refund_amount: Math.round(input.refund_amount),
      refund_method: input.refund_method ?? 'cash',
      requested_by: actor.id,
      status: 'Pending',
      is_exchange: input.is_exchange,
      created_at: new Date().toISOString(),
    };

    db.returns.unshift(record);
    appendAudit(db, actor, {
      action: 'REQUEST_RETURN',
      table: 'returns',
      record_id: record.id,
      old_value: null,
      new_value: {
        return_no: record.return_no,
        sale_id: sale.id,
        refund_amount: record.refund_amount,
        is_exchange: record.is_exchange,
      },
    });
    saveDb(db);
    return maskReturnForRole(record, db, actor.role) as ReturnFullDTO;
  },

  async approveReturn(actor, returnId) {
    await simulateLatency(260, 420);
    assertManagerOrOwner(actor);
    const db = getDb();
    const ret = db.returns.find((r) => r.id === returnId);
    if (!ret) throw new ServiceError('Return request not found.', 404);
    if (ret.status !== 'Pending') {
      throw new ServiceError('Only Pending returns can be approved.', 400);
    }

    const bike = db.motorcycles.find((b) => b.id === ret.motorcycle_id);
    if (!bike) throw new ServiceError('Linked motorcycle not found.', 404);

    const nowIso = new Date().toISOString();
    ret.status = 'Approved';
    ret.approved_by = actor.id;
    ret.approved_at = nowIso;

    // 1. Set bike status to Returned
    const prevBikeStatus = bike.status;
    bike.status = 'Returned';
    bike.location = 'Inspection Bay';
    bike.condition_note = `Returned (${ret.return_no}): ${ret.condition}`;
    recordBikeEvent(db, actor, bike.id, prevBikeStatus, 'Returned', `Return ${ret.return_no} approved`);
    appendAudit(db, actor, {
      action: 'BIKE_STATUS_CHANGE',
      table: 'motorcycles',
      record_id: bike.id,
      old_value: { status: prevBikeStatus },
      new_value: { status: 'Returned', return_no: ret.return_no },
    });

    // 2. Record negative refund payment
    const method = ret.refund_method ?? 'cash';
    const refundPayment = createPaymentRecord(db, actor, {
      sale_id: ret.sale_id,
      amount: ret.refund_amount,
      method,
      reference_no: method === 'cash' ? undefined : `REF-${ret.return_no}`,
      note: `Refund for ${ret.return_no}: ${ret.reason}`,
      is_refund: true,
    });

    // 3. Void linked warranty automatically
    const warranty = db.warranties.find((w) => w.sale_id === ret.sale_id);
    if (warranty && !warranty.voided_at) {
      warranty.voided_at = nowIso;
      warranty.void_reason = `Voided automatically on return ${ret.return_no}`;
      warranty.return_id = ret.id;
      appendAudit(db, actor, {
        action: 'VOID_WARRANTY',
        table: 'warranties',
        record_id: warranty.id,
        old_value: { voided_at: null },
        new_value: { voided_at: nowIso, void_reason: warranty.void_reason },
      });
    }

    appendAudit(db, actor, {
      action: 'APPROVE_RETURN',
      table: 'returns',
      record_id: ret.id,
      old_value: { status: 'Pending' },
      new_value: {
        status: 'Approved',
        refund_amount: ret.refund_amount,
        bike_status: 'Returned',
        warranty_voided: warranty?.id ?? null,
      },
    });
    saveDb(db);

    const sale = db.sales.find((s) => s.id === ret.sale_id);
    const customer = db.customers.find((c) => c.id === ret.customer_id);
    const model = db.models.find((m) => m.id === bike.model_id);

    return {
      return_record: maskReturnForRole(ret, db, actor.role) as ReturnFullDTO,
      bike_new_status: 'Returned',
      refund_payment: {
        ...refundPayment,
        sale_no: sale?.sale_no ?? '',
        customer_id: ret.customer_id,
        customer_name: customer?.full_name ?? '',
        bike_vin: bike.vin,
        bike_label: model ? `${model.brand} ${model.name}` : 'Motorcycle',
        received_by_name: actor.name,
      },
      voided_warranty: warranty ? enrichWarranty(warranty, db) : undefined,
    };
  },

  async rejectReturn(actor, returnId, reason) {
    await simulateLatency(200, 340);
    assertManagerOrOwner(actor);
    if (!reason.trim()) throw new ServiceError('Rejection reason is required.', 400);
    const db = getDb();
    const ret = db.returns.find((r) => r.id === returnId);
    if (!ret) throw new ServiceError('Return request not found.', 404);
    if (ret.status !== 'Pending') {
      throw new ServiceError('Only Pending returns can be rejected.', 400);
    }
    ret.status = 'Rejected';
    ret.approved_by = actor.id;
    ret.rejection_reason = reason.trim();
    appendAudit(db, actor, {
      action: 'REJECT_RETURN',
      table: 'returns',
      record_id: ret.id,
      old_value: { status: 'Pending' },
      new_value: { status: 'Rejected', reason: ret.rejection_reason },
    });
    saveDb(db);
    return maskReturnForRole(ret, db, actor.role) as ReturnFullDTO;
  },

  async completeInspection(actor, returnId, outcome, note = '') {
    await simulateLatency(220, 380);
    assertPermission(permissions.canInspectReturn(actor.role));
    const db = getDb();
    const ret = db.returns.find((r) => r.id === returnId);
    if (!ret) throw new ServiceError('Return record not found.', 404);
    if (ret.status !== 'Approved') {
      throw new ServiceError('Only Approved returns awaiting inspection can be completed.', 400);
    }

    const bike = db.motorcycles.find((b) => b.id === ret.motorcycle_id);
    if (!bike) throw new ServiceError('Motorcycle not found.', 404);

    const nowIso = new Date().toISOString();
    ret.status = 'Completed';
    ret.inspection_outcome = outcome;
    ret.inspection_note = note.trim() || `Routed to ${outcome}`;
    ret.inspected_by = actor.id;
    ret.inspected_at = nowIso;

    const prevStatus = bike.status;
    bike.status = outcome;
    bike.location = outcome === 'Workshop' ? 'Service Bay' : 'Main Showroom';
    if (note.trim()) bike.condition_note = note.trim();
    if (outcome === 'Workshop') bike.show_on_website = false;

    recordBikeEvent(db, actor, bike.id, prevStatus, outcome, `Inspection (${ret.return_no}): ${ret.inspection_note}`);
    appendAudit(db, actor, {
      action: 'COMPLETE_RETURN_INSPECTION',
      table: 'returns',
      record_id: ret.id,
      old_value: { status: 'Approved', bike_status: prevStatus },
      new_value: { status: 'Completed', bike_status: outcome, note: ret.inspection_note },
    });
    saveDb(db);
    return maskReturnForRole(ret, db, actor.role);
  },

  async linkExchangeSale(actor, returnId, saleId) {
    await simulateLatency(140, 220);
    assertPermission(permissions.canRequestReturn(actor.role));
    const db = getDb();
    const ret = db.returns.find((r) => r.id === returnId);
    if (!ret) throw new ServiceError('Return record not found.', 404);
    const sale = db.sales.find((s) => s.id === saleId);
    if (!sale) throw new ServiceError('Replacement sale not found.', 404);
    ret.exchange_sale_id = sale.id;
    sale.exchange_return_id = ret.id;
    saveDb(db);
    return maskReturnForRole(ret, db, actor.role) as ReturnFullDTO;
  },
};

export const mockWarrantyService: WarrantyService = {
  async list(actor, search) {
    await simulateLatency(180, 320);
    assertPermission(permissions.canManageWarranty(actor.role));
    const db = getDb();
    let list = db.warranties.map((w) => enrichWarranty(w, db));
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (w) =>
          w.bike_vin.toLowerCase().includes(q) ||
          w.customer_name.toLowerCase().includes(q) ||
          w.customer_phone.toLowerCase().includes(q) ||
          w.sale_no.toLowerCase().includes(q),
      );
    }
    return list.sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime());
  },

  async listPaged(actor, params) {
    const all = await this.list(actor, params?.search);
    let filtered = all;
    if (params?.status) {
      filtered = filtered.filter((w) => w.status === params.status);
    }
    const dir = params?.sortDir === 'asc' ? 1 : -1;
    const sortBy = params?.sortBy ?? 'created_at';
    filtered.sort((a, b) => {
      if (sortBy === 'effective_status') return a.status.localeCompare(b.status) * dir;
      if (sortBy === 'customer_name') return a.customer_name.localeCompare(b.customer_name) * dir;
      if (sortBy === 'end_date') {
        return (new Date(a.end_date).getTime() - new Date(b.end_date).getTime()) * dir;
      }
      return (new Date(a.start_date).getTime() - new Date(b.start_date).getTime()) * dir;
    });
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    return {
      items: filtered.slice(page * pageSize, (page + 1) * pageSize),
      totalCount: filtered.length,
      page,
      pageSize,
    } satisfies WarrantyListResultDTO;
  },

  async getById(actor, id) {
    await simulateLatency(180, 300);
    assertPermission(permissions.canManageWarranty(actor.role));
    const db = getDb();
    const w = db.warranties.find((item) => item.id === id);
    if (!w) return null;
    return enrichWarranty(w, db);
  },

  async getBySaleId(actor, saleId) {
    await simulateLatency(140, 220);
    assertPermission(permissions.canManageWarranty(actor.role));
    const db = getDb();
    const w = db.warranties.find((item) => item.sale_id === saleId);
    return w ? enrichWarranty(w, db) : null;
  },

  async addClaim(actor, warrantyId, input) {
    await simulateLatency(220, 360);
    assertPermission(permissions.canManageWarranty(actor.role));
    const db = getDb();
    const w = db.warranties.find((item) => item.id === warrantyId);
    if (!w) throw new ServiceError('Warranty not found.', 404);
    if (w.voided_at) {
      throw new ServiceError('Cannot log claims on a voided warranty.', 400);
    }

    const status = input.status ?? 'Open';
    w.claims.unshift({
      id: `clm-${Date.now()}`,
      date: input.date ?? formatAddisAbabaDateISO(),
      issue: input.issue.trim(),
      status,
      resolution_note: input.resolution_note?.trim() || undefined,
      logged_by: actor.id,
      updated_at: new Date().toISOString(),
    });
    appendAudit(db, actor, {
      action: 'ADD_WARRANTY_CLAIM',
      table: 'warranties',
      record_id: w.id,
      old_value: null,
      new_value: { issue: input.issue.trim(), status },
    });
    saveDb(db);
    return enrichWarranty(w, db);
  },

  async updateClaim(actor, warrantyId, claimId, patch) {
    await simulateLatency(200, 320);
    assertPermission(permissions.canManageWarranty(actor.role));
    const db = getDb();
    const w = db.warranties.find((item) => item.id === warrantyId);
    if (!w) throw new ServiceError('Warranty not found.', 404);
    const claim = w.claims.find((c) => c.id === claimId);
    if (!claim) throw new ServiceError('Warranty claim not found.', 404);

    const oldStatus = claim.status;
    claim.status = patch.status;
    if (patch.resolution_note !== undefined) {
      claim.resolution_note = patch.resolution_note.trim() || undefined;
    }
    claim.updated_at = new Date().toISOString();

    appendAudit(db, actor, {
      action: 'UPDATE_WARRANTY_CLAIM',
      table: 'warranties',
      record_id: w.id,
      old_value: { claim_id: claim.id, status: oldStatus },
      new_value: { claim_id: claim.id, status: claim.status, resolution_note: claim.resolution_note },
    });
    saveDb(db);
    return enrichWarranty(w, db);
  },
};

import { permissions } from '@/config/permissions';
import { calcPOBalanceOwed, calcPOTotal } from '@/lib/finance';
import { normalizePhone } from '@/lib/format';
import type { ExpenseService, PurchasingService } from '@/services/api';
import type {
  Expense,
  ExpenseCategory,
  ExpenseEnrichedDTO,
  Motorcycle,
  PurchaseOrder,
  PurchaseOrderEnrichedDTO,
  ReceivingBikeDTO,
  SafeUser,
  Supplier,
  SupplierListDTO,
  SupplierPaymentEnrichedDTO,
} from '@/types';
import { getDb, saveDb, ServiceError, simulateLatency } from '../store';
import { appendAudit, maskMotorcycleForRole } from '../rules/masking';
import {
  assertPermission,
  assertUniqueVin,
  nextPoNo,
  recalculatePOStatus,
  recordBikeEvent,
  requirePaymentReference,
} from '../rules/businessRules';
import { isDateInPeriod } from '@/lib/finance';

function enrichSupplier(s: Supplier, db: ReturnType<typeof getDb>): SupplierListDTO {
  const pos = db.purchase_orders.filter((p) => p.supplier_id === s.id && p.status !== 'Cancelled');
  const payments = db.supplier_payments.filter((p) => p.supplier_id === s.id);
  const totalOrdered = pos.reduce((sum, p) => sum + calcPOTotal(p), 0);
  const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
  return {
    ...s,
    po_count: pos.length,
    total_ordered: totalOrdered,
    total_paid: totalPaid,
    balance_owed: Math.max(0, totalOrdered - totalPaid),
  };
}

function enrichSupplierPayment(
  sp: ReturnType<typeof getDb>['supplier_payments'][number],
  db: ReturnType<typeof getDb>,
): SupplierPaymentEnrichedDTO {
  const supplier = db.suppliers.find((s) => s.id === sp.supplier_id);
  const po = db.purchase_orders.find((p) => p.id === sp.po_id);
  const user = db.users.find((u) => u.id === sp.recorded_by);
  return {
    ...sp,
    supplier_name: supplier?.name ?? 'Supplier',
    po_number: po?.po_number ?? '',
    recorded_by_name: user?.name ?? 'Staff',
  };
}

function enrichPO(
  po: PurchaseOrder,
  db: ReturnType<typeof getDb>,
  actor: SafeUser,
): PurchaseOrderEnrichedDTO {
  const supplier = db.suppliers.find((s) => s.id === po.supplier_id);
  const linkedBikesRaw = db.motorcycles.filter((b) => b.po_id === po.id);
  const payments = db.supplier_payments
    .filter((p) => p.po_id === po.id)
    .sort((a, b) => new Date(b.paid_at).getTime() - new Date(a.paid_at).getTime())
    .map((p) => enrichSupplierPayment(p, db));

  const lines = po.lines.map((l) => {
    const model = db.models.find((m) => m.id === l.model_id);
    const receivedForModel = linkedBikesRaw.filter(
      (b) =>
        b.model_id === l.model_id &&
        b.status !== 'Ordered' &&
        b.status !== 'In Transit',
    ).length;
    const registeredForModel = linkedBikesRaw.filter((b) => b.model_id === l.model_id).length;
    return {
      ...l,
      model_name: model?.name ?? 'Unknown',
      brand: model?.brand ?? 'Unknown',
      received_units: receivedForModel,
      registered_units: registeredForModel,
      line_total: l.unit_cost * l.quantity,
    };
  });

  const totalUnits = po.lines.reduce((sum, l) => sum + l.quantity, 0);
  const receivedUnits = linkedBikesRaw.filter(
    (b) => b.status !== 'Ordered' && b.status !== 'In Transit',
  ).length;
  const totalAmount = calcPOTotal(po);
  const paidAmount = payments.reduce((sum, p) => sum + p.amount, 0);
  const creator = db.users.find((u) => u.id === po.created_by);

  return {
    ...po,
    supplier_name: supplier?.name ?? 'Supplier',
    lines,
    total_amount: totalAmount,
    paid_amount: paidAmount,
    balance_owed: Math.max(0, totalAmount - paidAmount),
    total_units: totalUnits,
    registered_units: linkedBikesRaw.length,
    received_units: receivedUnits,
    order_date: po.ordered_at.slice(0, 10),
    created_by_name: creator?.name ?? 'Staff',
    linked_bikes: linkedBikesRaw.map((b) => maskMotorcycleForRole(b, db, actor.role)),
    payments,
  };
}

export const mockPurchasingService: PurchasingService = {
  async listSuppliersPaged(actor, params) {
    const all = await this.listSuppliers(actor);
    let filtered = all;
    if (params?.status === 'active') filtered = filtered.filter((s) => s.is_active);
    if (params?.status === 'deactivated') filtered = filtered.filter((s) => !s.is_active);
    if (params?.search && params.search.trim()) {
      const q = params.search.trim().toLowerCase();
      filtered = filtered.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.contact_person.toLowerCase().includes(q) ||
          s.phone.toLowerCase().includes(q) ||
          (s.email ?? '').toLowerCase().includes(q),
      );
    }
    const dir = params?.sortDir === 'desc' ? -1 : 1;
    const sortBy = params?.sortBy ?? 'name';
    filtered.sort((a, b) => {
      if (sortBy === 'po_count') return (a.po_count - b.po_count) * dir;
      if (sortBy === 'total_ordered') return (a.total_ordered - b.total_ordered) * dir;
      if (sortBy === 'balance_owed') return (a.balance_owed - b.balance_owed) * dir;
      if (sortBy === 'is_active') return (Number(a.is_active) - Number(b.is_active)) * dir;
      if (sortBy === 'created_at') return a.created_at.localeCompare(b.created_at) * dir;
      return a.name.localeCompare(b.name) * dir;
    });
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    return {
      items: filtered.slice(page * pageSize, (page + 1) * pageSize),
      totalCount: filtered.length,
      page,
      pageSize,
    };
  },

  async listSuppliers(actor) {
    await simulateLatency(180, 320);
    assertPermission(
      permissions.canManageSuppliers(actor.role) || permissions.canRecordSupplierPayment(actor.role),
    );
    const db = getDb();
    return db.suppliers
      .map((s) => enrichSupplier(s, db))
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async getSupplierById(actor, id) {
    await simulateLatency(180, 320);
    assertPermission(
      permissions.canManageSuppliers(actor.role) || permissions.canRecordSupplierPayment(actor.role),
    );
    const db = getDb();
    const s = db.suppliers.find((sup) => sup.id === id);
    if (!s) return null;
    const pos = db.purchase_orders
      .filter((p) => p.supplier_id === id)
      .sort((a, b) => new Date(b.ordered_at).getTime() - new Date(a.ordered_at).getTime())
      .map((p) => enrichPO(p, db, actor));
    const payments = db.supplier_payments
      .filter((p) => p.supplier_id === id)
      .sort((a, b) => new Date(b.paid_at).getTime() - new Date(a.paid_at).getTime())
      .map((p) => enrichSupplierPayment(p, db));

    return {
      supplier: enrichSupplier(s, db),
      purchase_orders: pos,
      payments,
    };
  },

  async createSupplier(actor, input) {
    await simulateLatency(220, 360);
    assertPermission(permissions.canManageSuppliers(actor.role));
    const db = getDb();
    const supplier: Supplier = {
      ...input,
      id: `sup-${Date.now()}`,
      phone: normalizePhone(input.phone),
      is_active: true,
      attachments: [],
      created_at: new Date().toISOString(),
    };
    db.suppliers.unshift(supplier);
    appendAudit(db, actor, {
      action: 'CREATE_SUPPLIER',
      table: 'suppliers',
      record_id: supplier.id,
      old_value: null,
      new_value: { name: supplier.name },
    });
    saveDb(db);
    return enrichSupplier(supplier, db);
  },

  async updateSupplier(actor, id, patch) {
    await simulateLatency(200, 320);
    assertPermission(permissions.canManageSuppliers(actor.role));
    const db = getDb();
    const supplier = db.suppliers.find((s) => s.id === id);
    if (!supplier) throw new ServiceError('Supplier not found.', 404);
    Object.assign(supplier, {
      ...patch,
      phone: patch.phone ? normalizePhone(patch.phone) : supplier.phone,
    });
    saveDb(db);
    return enrichSupplier(supplier, db);
  },

  async deactivateSupplier(actor, id, reason) {
    await simulateLatency(200, 320);
    assertPermission(permissions.canManageSuppliers(actor.role));
    if (!reason.trim()) throw new ServiceError('Deactivation reason is required.', 400);
    const db = getDb();
    const supplier = db.suppliers.find((s) => s.id === id);
    if (!supplier) throw new ServiceError('Supplier not found.', 404);
    supplier.is_active = false;
    supplier.deactivation_reason = reason.trim();
    appendAudit(db, actor, {
      action: 'DEACTIVATE_SUPPLIER',
      table: 'suppliers',
      record_id: supplier.id,
      old_value: { is_active: true },
      new_value: { is_active: false, reason: supplier.deactivation_reason },
    });
    saveDb(db);
    return enrichSupplier(supplier, db);
  },

  async reactivateSupplier(actor, id, reason) {
    await simulateLatency(200, 320);
    assertPermission(permissions.canManageSuppliers(actor.role));
    const db = getDb();
    const supplier = db.suppliers.find((s) => s.id === id);
    if (!supplier) throw new ServiceError('Supplier not found.', 404);
    supplier.is_active = true;
    supplier.deactivation_reason = undefined;
    appendAudit(db, actor, {
      action: 'REACTIVATE_SUPPLIER',
      table: 'suppliers',
      record_id: supplier.id,
      old_value: { is_active: false },
      new_value: { is_active: true, reason: reason?.trim() || null },
    });
    saveDb(db);
    return enrichSupplier(supplier, db);
  },

  async getPurchasingLookups(actor) {
    await simulateLatency(120, 200);
    assertPermission(
      permissions.canEditPurchaseOrders(actor.role) ||
        permissions.canRecordSupplierPayment(actor.role),
    );
    const db = getDb();
    return {
      suppliers: db.suppliers
        .filter((s) => s.is_active)
        .map((s) => ({ id: s.id, name: s.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      models: db.models
        .filter((m) => m.is_active)
        .map((m) => ({
          id: m.id,
          brand: m.brand,
          name: m.name,
          engine_cc: m.engine_cc,
          default_price: m.default_price,
        })),
    };
  },

  async addSupplierAttachment(actor, id, attachment) {
    await simulateLatency(180, 300);
    assertPermission(permissions.canManageSuppliers(actor.role));
    const db = getDb();
    const supplier = db.suppliers.find((s) => s.id === id);
    if (!supplier) throw new ServiceError('Supplier not found.', 404);
    supplier.attachments.unshift({
      ...attachment,
      id: `att-${Date.now()}`,
      uploaded_by: actor.id,
      uploaded_at: new Date().toISOString(),
    });
    saveDb(db);
    return enrichSupplier(supplier, db);
  },

  async listPOsPaged(actor, params) {
    const all = await this.listPOs(actor);
    let filtered = all;
    if (params?.status) filtered = filtered.filter((p) => p.status === params.status);
    if (params?.supplierId && params.supplierId !== 'all') {
      filtered = filtered.filter((p) => p.supplier_id === params.supplierId);
    }
    if (params?.startDate || params?.endDate) {
      filtered = filtered.filter((p) =>
        isDateInPeriod(p.ordered_at, { startDate: params.startDate, endDate: params.endDate }),
      );
    }
    if (params?.search && params.search.trim()) {
      const q = params.search.trim().toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.po_number.toLowerCase().includes(q) ||
          p.supplier_name.toLowerCase().includes(q),
      );
    }
    const dir = params?.sortDir === 'asc' ? 1 : -1;
    const sortBy = params?.sortBy ?? 'order_date';
    filtered.sort((a, b) => {
      if (sortBy === 'po_number') return a.po_number.localeCompare(b.po_number) * dir;
      if (sortBy === 'supplier_name') return a.supplier_name.localeCompare(b.supplier_name) * dir;
      if (sortBy === 'status') return a.status.localeCompare(b.status) * dir;
      if (sortBy === 'total') return (a.total_amount - b.total_amount) * dir;
      if (sortBy === 'paid') return (a.paid_amount - b.paid_amount) * dir;
      if (sortBy === 'balance') return (a.balance_owed - b.balance_owed) * dir;
      return a.ordered_at.localeCompare(b.ordered_at) * dir;
    });
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    return {
      items: filtered.slice(page * pageSize, (page + 1) * pageSize),
      totalCount: filtered.length,
      page,
      pageSize,
    };
  },

  async listPOs(actor) {
    await simulateLatency(200, 360);
    assertPermission(
      permissions.canEditPurchaseOrders(actor.role) ||
        permissions.canRecordSupplierPayment(actor.role),
    );
    const db = getDb();
    return db.purchase_orders
      .slice()
      .sort((a, b) => new Date(b.ordered_at).getTime() - new Date(a.ordered_at).getTime())
      .map((po) => enrichPO(po, db, actor));
  },

  async getPOById(actor, id) {
    await simulateLatency(180, 320);
    assertPermission(
      permissions.canEditPurchaseOrders(actor.role) ||
        permissions.canRecordSupplierPayment(actor.role),
    );
    const db = getDb();
    const po = db.purchase_orders.find((p) => p.id === id);
    if (!po) return null;
    return enrichPO(po, db, actor);
  },

  async createPO(actor, input) {
    await simulateLatency(240, 400);
    assertPermission(permissions.canEditPurchaseOrders(actor.role));
    const db = getDb();
    const supplier = db.suppliers.find((s) => s.id === input.supplier_id);
    if (!supplier) throw new ServiceError('Supplier not found.', 404);
    if (input.lines.length === 0) throw new ServiceError('Add at least one model line.', 400);

    const nowIso = new Date().toISOString();
    const poNumber = nextPoNo(db);
    const po: PurchaseOrder = {
      id: `po-${Date.now()}`,
      po_number: poNumber,
      supplier_id: supplier.id,
      status: 'Ordered',
      lines: input.lines.map((l, i) => ({
        id: `pol-${Date.now()}-${i}`,
        model_id: l.model_id,
        quantity: l.quantity,
        unit_cost: l.unit_cost,
      })),
      ordered_at: input.order_date ? `${input.order_date}T09:00:00.000Z` : nowIso,
      expected_at: input.expected_at || undefined,
      notes: input.notes?.trim() || undefined,
      attachments: [],
      created_by: actor.id,
    };
    db.purchase_orders.unshift(po);

    // Spawn individual Ordered Motorcycle records per unit in each PO line (D6)
    let unitSeq = 1;
    for (const line of input.lines) {
      const model = db.models.find((m) => m.id === line.model_id);
      if (!model) continue;
      for (let q = 0; q < line.quantity; q++) {
        const suffix = String(unitSeq++).padStart(2, '0');
        const tempVin = `ORD-${poNumber.replace(/[^A-Z0-9]/g, '')}-${suffix}-${Date.now().toString().slice(-3)}`;
        const bike: Motorcycle = {
          id: `bik-${Date.now()}-${unitSeq}`,
          vin: tempVin,
          engine_no: `ENG-TBD-${poNumber.slice(-3)}-${suffix}`,
          model_id: model.id,
          color: line.color?.trim() || 'Matte Graphite',
          year: line.year ?? new Date().getFullYear(),
          cost: line.unit_cost,
          supplier_id: supplier.id,
          po_id: po.id,
          status: 'Ordered',
          location: line.location?.trim() || 'Supplier Dispatch',
          list_price: model.default_price,
          show_on_website: true,
          condition_note: `Ordered on ${poNumber} (confirm VIN on arrival)`,
          photos: [
            `bike:${model.body_type}:${line.color?.trim() || 'Matte Graphite'}:side`,
          ],
          attachments: [],
          created_at: nowIso,
        };
        db.motorcycles.unshift(bike);
        recordBikeEvent(db, actor, bike.id, null, 'Ordered', `Created via ${poNumber}`);
      }
    }

    appendAudit(db, actor, {
      action: 'CREATE_PO',
      table: 'purchase_orders',
      record_id: po.id,
      old_value: null,
      new_value: { po_number: po.po_number, total: calcPOTotal(po) },
    });
    saveDb(db);
    return enrichPO(po, db, actor);
  },

  async updatePO(actor, id, patch) {
    await simulateLatency(200, 340);
    assertPermission(permissions.canEditPurchaseOrders(actor.role));
    const db = getDb();
    const po = db.purchase_orders.find((p) => p.id === id);
    if (!po) throw new ServiceError('Purchase order not found.', 404);
    if (po.status === 'Cancelled') {
      throw new ServiceError('Cancelled purchase orders cannot be updated.', 400);
    }
    if (patch.notes !== undefined) {
      po.notes = patch.notes.trim() || undefined;
    }
    if (po.status !== 'Received') {
      if (patch.supplier_id !== undefined) po.supplier_id = patch.supplier_id;
      if (patch.order_date !== undefined) po.ordered_at = `${patch.order_date}T09:00:00.000Z`;
      if (patch.lines) {
        for (const incoming of patch.lines) {
          const existing = po.lines.find((l) => l.model_id === incoming.model_id);
          if (existing) {
            existing.quantity = incoming.quantity;
            existing.unit_cost = incoming.unit_cost;
          } else {
            po.lines.push({
              id: `pol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              model_id: incoming.model_id,
              quantity: incoming.quantity,
              unit_cost: incoming.unit_cost,
            });
          }
        }
      }
      recalculatePOStatus(db, po.id);
    }
    saveDb(db);
    return enrichPO(po, db, actor);
  },

  async markPOInTransit(actor, id) {
    await simulateLatency(200, 340);
    assertPermission(permissions.canEditPurchaseOrders(actor.role));
    const db = getDb();
    const po = db.purchase_orders.find((p) => p.id === id);
    if (!po) throw new ServiceError('Purchase order not found.', 404);
    if (po.status !== 'Ordered') {
      throw new ServiceError('Only Ordered purchase orders can be marked In Transit.', 400);
    }
    for (const bike of db.motorcycles) {
      if (bike.po_id === po.id && bike.status === 'Ordered') {
        bike.status = 'In Transit';
        bike.location = 'In Transit';
        recordBikeEvent(db, actor, bike.id, 'Ordered', 'In Transit', `Marked In Transit via ${po.po_number}`);
      }
    }
    po.status = 'In Transit';
    saveDb(db);
    return enrichPO(po, db, actor);
  },

  async cancelPO(actor, id, reason) {
    await simulateLatency(220, 360);
    assertPermission(permissions.canEditPurchaseOrders(actor.role));
    if (!reason.trim()) throw new ServiceError('Cancellation reason is required.', 400);
    const db = getDb();
    const po = db.purchase_orders.find((p) => p.id === id);
    if (!po) throw new ServiceError('Purchase order not found.', 404);
    const linked = db.motorcycles.filter((b) => b.po_id === po.id);
    if (linked.some((b) => b.status !== 'Ordered')) {
      throw new ServiceError('Cannot cancel a PO once bikes are In Transit or Received.', 400);
    }
    po.status = 'Cancelled';
    po.cancel_reason = reason.trim();
    appendAudit(db, actor, {
      action: 'CANCEL_PO',
      table: 'purchase_orders',
      record_id: po.id,
      old_value: { status: 'Ordered' },
      new_value: { status: 'Cancelled', reason: po.cancel_reason },
    });
    saveDb(db);
    return enrichPO(po, db, actor);
  },

  async addPOAttachment(actor, poId, attachment) {
    await simulateLatency(180, 300);
    assertPermission(permissions.canEditPurchaseOrders(actor.role));
    const db = getDb();
    const po = db.purchase_orders.find((p) => p.id === poId);
    if (!po) throw new ServiceError('Purchase order not found.', 404);
    po.attachments.unshift({
      ...attachment,
      id: `att-${Date.now()}`,
      uploaded_by: actor.id,
      uploaded_at: new Date().toISOString(),
    });
    saveDb(db);
    return enrichPO(po, db, actor);
  },

  async recordSupplierPayment(actor, input) {
    await simulateLatency(220, 380);
    assertPermission(
      permissions.canRecordSupplierPayment(actor.role),
      'Only Owner or Cashier can record supplier payments.',
    );
    const db = getDb();
    const po = db.purchase_orders.find((p) => p.id === input.po_id);
    if (!po) throw new ServiceError('Purchase order not found.', 404);
    if (po.status === 'Cancelled') throw new ServiceError('Cannot pay a cancelled PO.', 400);

    requirePaymentReference(input.method, input.reference_no);
    const balance = calcPOBalanceOwed(po, db.supplier_payments);
    if (input.amount <= 0 || input.amount > balance) {
      throw new ServiceError('Payment amount must be positive and cannot exceed PO balance owed.', 400);
    }

    const sp = {
      id: `sp-${Date.now()}`,
      supplier_id: po.supplier_id,
      po_id: po.id,
      amount: Math.round(input.amount),
      method: input.method,
      reference_no: input.reference_no?.trim() || undefined,
      paid_at: input.paid_at || new Date().toISOString(),
      recorded_by: actor.id,
      note: input.note?.trim() || undefined,
    };
    db.supplier_payments.unshift(sp);
    appendAudit(db, actor, {
      action: 'RECORD_SUPPLIER_PAYMENT',
      table: 'supplier_payments',
      record_id: sp.id,
      old_value: null,
      new_value: { po_number: po.po_number, amount: sp.amount, method: sp.method },
    });
    saveDb(db);
    return enrichSupplierPayment(sp, db);
  },

  async listReceivingQueuePaged(actor, params) {
    const all = await this.listReceivingQueue(actor);
    let filtered = all;
    if (params?.status) filtered = filtered.filter((b) => b.status === params.status);
    if (params?.supplierId && params.supplierId !== 'all') {
      filtered = filtered.filter((b) => b.supplier_id === params.supplierId);
    }
    if (params?.search && params.search.trim()) {
      const q = params.search.trim().toLowerCase();
      filtered = filtered.filter(
        (b) =>
          b.vin.toLowerCase().includes(q) ||
          b.engine_no.toLowerCase().includes(q) ||
          (b.po_number ?? '').toLowerCase().includes(q),
      );
    }
    const dir = params?.sortDir === 'asc' ? 1 : -1;
    const sortBy = params?.sortBy ?? 'created_at';
    filtered.sort((a, b) => {
      if (sortBy === 'vin') return a.vin.localeCompare(b.vin) * dir;
      if (sortBy === 'model_name') return a.model_name.localeCompare(b.model_name) * dir;
      if (sortBy === 'supplier_name') {
        return (a.supplier_name ?? '').localeCompare(b.supplier_name ?? '') * dir;
      }
      if (sortBy === 'po_number') return (a.po_number ?? '').localeCompare(b.po_number ?? '') * dir;
      if (sortBy === 'status') return a.status.localeCompare(b.status) * dir;
      return a.created_at.localeCompare(b.created_at) * dir;
    });
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    return {
      items: filtered.slice(page * pageSize, (page + 1) * pageSize),
      totalCount: filtered.length,
      page,
      pageSize,
    };
  },

  async getReceivingFilterOptions(actor) {
    const all = await this.listReceivingQueue(actor);
    const seen = new Map<string, { id: string; name: string }>();
    for (const item of all) {
      if (item.supplier_id && item.supplier_name && !seen.has(item.supplier_id)) {
        seen.set(item.supplier_id, { id: item.supplier_id, name: item.supplier_name });
      }
    }
    return {
      suppliers: Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name)),
    };
  },

  async listReceivingQueue(actor) {
    await simulateLatency(180, 320);
    assertPermission(permissions.canReceiveBikes(actor.role));
    const db = getDb();
    const cancelledPoIds = new Set(
      db.purchase_orders.filter((p) => p.status === 'Cancelled').map((p) => p.id),
    );
    return db.motorcycles
      .filter(
        (b) =>
          (b.status === 'Ordered' || b.status === 'In Transit') &&
          (!b.po_id || !cancelledPoIds.has(b.po_id)),
      )
      .map((b) => {
        const model = db.models.find((m) => m.id === b.model_id);
        const po = b.po_id ? db.purchase_orders.find((p) => p.id === b.po_id) : undefined;
        const sup = b.supplier_id
          ? db.suppliers.find((s) => s.id === b.supplier_id)
          : undefined;
        const dto: ReceivingBikeDTO = {
          id: b.id,
          vin: b.vin,
          engine_no: b.engine_no,
          model_id: b.model_id,
          brand: model?.brand ?? 'Unknown',
          model_name: model?.name ?? 'Unknown',
          color: b.color,
          year: b.year,
          status: b.status as 'Ordered' | 'In Transit',
          location: b.location,
          condition_note: b.condition_note,
          po_id: b.po_id,
          po_number: po?.po_number,
          supplier_id: sup?.id ?? b.supplier_id,
          supplier_name: sup?.name,
          created_at: b.created_at,
        };
        return dto;
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },

  async markBikeInTransit(actor, bikeId, note) {
    await simulateLatency(200, 320);
    assertPermission(permissions.canReceiveBikes(actor.role));
    const db = getDb();
    const bike = db.motorcycles.find((b) => b.id === bikeId);
    if (!bike) throw new ServiceError('Motorcycle not found.', 404);
    if (bike.status !== 'Ordered') {
      throw new ServiceError('Only Ordered units can be marked In Transit.', 400);
    }
    bike.status = 'In Transit';
    bike.location = 'In Transit';
    if (note?.trim()) bike.condition_note = note.trim();
    recordBikeEvent(db, actor, bike.id, 'Ordered', 'In Transit', note?.trim() || 'Dispatched by supplier');
    recalculatePOStatus(db, bike.po_id);
    appendAudit(db, actor, {
      action: 'BIKE_STATUS_CHANGE',
      table: 'motorcycles',
      record_id: bike.id,
      old_value: { status: 'Ordered' },
      new_value: { status: 'In Transit' },
    });
    saveDb(db);
    const model = db.models.find((m) => m.id === bike.model_id);
    const po = bike.po_id ? db.purchase_orders.find((p) => p.id === bike.po_id) : undefined;
    const sup = bike.supplier_id ? db.suppliers.find((s) => s.id === bike.supplier_id) : undefined;
    return {
      id: bike.id,
      vin: bike.vin,
      engine_no: bike.engine_no,
      model_id: bike.model_id,
      brand: model?.brand ?? 'Unknown',
      model_name: model?.name ?? 'Unknown',
      color: bike.color,
      year: bike.year,
      status: 'In Transit',
      location: bike.location,
      condition_note: bike.condition_note,
      po_id: bike.po_id,
      po_number: po?.po_number,
      supplier_name: sup?.name,
      created_at: bike.created_at,
    };
  },

  async receiveBike(actor, bikeId, input) {
    await simulateLatency(240, 400);
    assertPermission(permissions.canReceiveBikes(actor.role));
    const db = getDb();
    const bike = db.motorcycles.find((b) => b.id === bikeId);
    if (!bike) throw new ServiceError('Motorcycle not found.', 404);
    if (bike.status !== 'Ordered' && bike.status !== 'In Transit') {
      throw new ServiceError('Bike must be Ordered or In Transit to receive.', 400);
    }

    assertUniqueVin(db, input.vin, bike.id);
    if (!input.engine_no.trim() || !input.location.trim()) {
      throw new ServiceError('Engine number and storage location are required.', 400);
    }

    const prevStatus = bike.status;
    bike.vin = input.vin.trim().toUpperCase();
    bike.engine_no = input.engine_no.trim().toUpperCase();
    bike.location = input.location.trim();
    bike.condition_note = input.condition_note?.trim() || undefined;
    bike.status = 'In Stock';
    bike.arrived_on = input.arrived_on?.trim() || new Date().toISOString().slice(0, 10);
    if (permissions.canToggleWebsite(actor.role) && input.show_on_website !== undefined) {
      bike.show_on_website = input.show_on_website;
    }
    if (input.photos && input.photos.length > 0) {
      bike.photos = input.photos;
    }

    recordBikeEvent(
      db,
      actor,
      bike.id,
      prevStatus,
      'In Stock',
      `Received at ${bike.location} (VIN ${bike.vin})`,
    );
    recalculatePOStatus(db, bike.po_id);
    appendAudit(db, actor, {
      action: 'RECEIVE_MOTORCYCLE',
      table: 'motorcycles',
      record_id: bike.id,
      old_value: { status: prevStatus },
      new_value: { status: 'In Stock', vin: bike.vin, location: bike.location },
    });
    saveDb(db);
    return maskMotorcycleForRole(bike, db, actor.role);
  },
};

export const mockExpenseService: ExpenseService = {
  async list(actor, filters) {
    await simulateLatency(180, 320);
    assertPermission(
      permissions.canManageExpenses(actor.role),
      'Only Owner or Cashier can access expenses.',
    );
    const db = getDb();
    let list = db.expenses.slice();

    if (filters?.includeVoided === false) {
      list = list.filter((e) => e.status === 'Active');
    }
    if (filters?.category) {
      list = list.filter((e) => e.category === filters.category);
    }
    if (filters?.startDate || filters?.endDate) {
      list = list.filter((e) =>
        isDateInPeriod(e.date, { startDate: filters.startDate, endDate: filters.endDate }),
      );
    }

    return list
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .map((e): ExpenseEnrichedDTO => {
        const rec = db.users.find((u) => u.id === e.recorded_by);
        const voidUser = e.voided_by ? db.users.find((u) => u.id === e.voided_by) : undefined;
        return {
          ...e,
          recorded_by_name: rec?.name ?? 'Staff',
          voided_by_name: voidUser?.name,
        };
      });
  },

  async listPaged(actor, params) {
    await simulateLatency(150, 260);
    assertPermission(
      permissions.canManageExpenses(actor.role),
      'Only Owner or Cashier can access expenses.',
    );
    const db = getDb();
    let list = db.expenses.slice();

    if (params?.category) {
      list = list.filter((e) => e.category === params.category);
    }
    if (params?.status === 'active') {
      list = list.filter((e) => e.status === 'Active');
    } else if (params?.status === 'voided') {
      list = list.filter((e) => e.status === 'Voided');
    }
    if (params?.startDate || params?.endDate) {
      list = list.filter((e) =>
        isDateInPeriod(e.date, { startDate: params.startDate, endDate: params.endDate }),
      );
    }
    if (params?.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      list = list.filter((e) => e.note.toLowerCase().includes(q));
    }

    const sortBy = params?.sortBy ?? 'expense_date';
    const dir = params?.sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      switch (sortBy) {
        case 'category':
          return a.category.localeCompare(b.category) * dir;
        case 'amount':
          return (a.amount - b.amount) * dir;
        case 'is_voided':
          return ((a.status === 'Voided' ? 1 : 0) - (b.status === 'Voided' ? 1 : 0)) * dir;
        case 'created_at':
          return a.created_at.localeCompare(b.created_at) * dir;
        case 'expense_date':
        default:
          return a.date.localeCompare(b.date) * dir;
      }
    });

    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const start = page * pageSize;
    const paged = list.slice(start, start + pageSize);

    return {
      items: paged.map((e): ExpenseEnrichedDTO => {
        const rec = db.users.find((u) => u.id === e.recorded_by);
        const voidUser = e.voided_by ? db.users.find((u) => u.id === e.voided_by) : undefined;
        return {
          ...e,
          recorded_by_name: rec?.name ?? 'Staff',
          voided_by_name: voidUser?.name,
        };
      }),
      totalCount: list.length,
      page,
      pageSize,
    };
  },

  async getSummary(actor, params) {
    await simulateLatency(120, 220);
    assertPermission(
      permissions.canManageExpenses(actor.role),
      'Only Owner or Cashier can access expenses.',
    );
    const db = getDb();
    let list = db.expenses.slice();
    if (params?.category) {
      list = list.filter((e) => e.category === params.category);
    }
    if (params?.startDate || params?.endDate) {
      list = list.filter((e) =>
        isDateInPeriod(e.date, { startDate: params.startDate, endDate: params.endDate }),
      );
    }
    const active = list.filter((e) => e.status === 'Active');
    const voidedCount = list.filter((e) => e.status === 'Voided').length;
    const catMap = new Map<ExpenseCategory, { total: number; count: number }>();
    let total = 0;
    for (const e of active) {
      total += e.amount;
      const cur = catMap.get(e.category) ?? { total: 0, count: 0 };
      cur.total += e.amount;
      cur.count += 1;
      catMap.set(e.category, cur);
    }
    return {
      total,
      count: active.length,
      voided_count: voidedCount,
      by_category: Array.from(catMap.entries()).map(([category, v]) => ({
        category,
        total: v.total,
        count: v.count,
      })),
    };
  },

  async create(actor, input) {
    await simulateLatency(220, 360);
    assertPermission(permissions.canManageExpenses(actor.role));
    if (input.amount <= 0) throw new ServiceError('Expense amount must be positive.', 400);
    const trimmedNote = input.note?.trim() ?? '';
    if (input.category === 'Other' && !trimmedNote) {
      throw new ServiceError('A note is required when category is Other.', 400, '23514', 'note');
    }
    const db = getDb();
    const expense: Expense = {
      id: `exp-${Date.now()}`,
      category: input.category,
      amount: Math.round(input.amount),
      date: input.date,
      note: trimmedNote,
      recorded_by: actor.id,
      status: 'Active',
      created_at: new Date().toISOString(),
    };
    db.expenses.unshift(expense);
    appendAudit(db, actor, {
      action: 'CREATE_EXPENSE',
      table: 'expenses',
      record_id: expense.id,
      old_value: null,
      new_value: { category: expense.category, amount: expense.amount, date: expense.date },
    });
    saveDb(db);
    return {
      ...expense,
      recorded_by_name: actor.name,
    };
  },

  async voidExpense(actor, id, reason) {
    await simulateLatency(200, 340);
    assertPermission(permissions.canManageExpenses(actor.role));
    if (!reason.trim()) throw new ServiceError('Void reason is required.', 400);
    const db = getDb();
    const expense = db.expenses.find((e) => e.id === id);
    if (!expense) throw new ServiceError('Expense not found.', 404);
    if (expense.status === 'Voided') throw new ServiceError('Expense is already voided.', 400);
    if (actor.role !== 'owner' && expense.recorded_by !== actor.id) {
      throw new ServiceError('Cashiers can only void expenses they recorded.', 403);
    }

    expense.status = 'Voided';
    expense.void_reason = reason.trim();
    expense.voided_by = actor.id;
    expense.voided_at = new Date().toISOString();

    appendAudit(db, actor, {
      action: 'VOID_EXPENSE',
      table: 'expenses',
      record_id: expense.id,
      old_value: { status: 'Active' },
      new_value: { status: 'Voided', reason: expense.void_reason },
    });
    saveDb(db);
    const rec = db.users.find((u) => u.id === expense.recorded_by);
    return {
      ...expense,
      recorded_by_name: rec?.name ?? 'Staff',
      voided_by_name: actor.name,
    };
  },
};

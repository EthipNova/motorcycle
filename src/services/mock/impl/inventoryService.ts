import { permissions } from '@/config/permissions';
import type { ModelService, MotorcycleService } from '@/services/api';
import type {
  InventoryModelLookupDTO,
  InventoryPOLineLookupDTO,
  InventoryPOLookupDTO,
  InventorySupplierLookupDTO,
  Model,
  Motorcycle,
} from '@/types';
import { getDb, saveDb, ServiceError, simulateLatency } from '../store';
import {
  appendAudit,
  maskModelForRole,
  maskMotorcycleForRole,
} from '../rules/masking';
import {
  assertPermission,
  assertUniqueVin,
  recalculatePOStatus,
  recordBikeEvent,
} from '../rules/businessRules';
import { isManualTransitionAllowed } from '../rules/lifecycle';

export const mockModelService: ModelService = {
  async list(actor) {
    await simulateLatency(180, 300);
    const db = getDb();
    return db.models.map((m) => maskModelForRole(m, actor.role));
  },

  async create(actor, input) {
    await simulateLatency(220, 380);
    assertPermission(permissions.canManageModels(actor.role));
    const db = getDb();
    const duplicate = db.models.some(
      (m) =>
        m.brand.trim().toLowerCase() === input.brand.trim().toLowerCase() &&
        m.name.trim().toLowerCase() === input.name.trim().toLowerCase(),
    );
    if (duplicate) {
      throw new ServiceError('A model with this brand and model name already exists.', 409, '23505', 'name');
    }
    const bodyType = input.body_type ?? 'sport';
    const model: Model = {
      brand: input.brand.trim(),
      name: input.name.trim(),
      engine_cc: input.engine_cc,
      body_type: bodyType,
      default_price: input.default_price,
      warranty_months: input.warranty_months,
      photo: input.photo ?? `bike:${bodyType}:Ember Orange:side`,
      id: `mdl-${Date.now()}`,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    db.models.unshift(model);
    appendAudit(db, actor, {
      action: 'CREATE_MODEL',
      table: 'models',
      record_id: model.id,
      old_value: null,
      new_value: { brand: model.brand, name: model.name, default_price: model.default_price },
    });
    saveDb(db);
    return model;
  },

  async update(actor, id, patch) {
    await simulateLatency(220, 360);
    assertPermission(permissions.canManageModels(actor.role));
    const db = getDb();
    const model = db.models.find((m) => m.id === id);
    if (!model) throw new ServiceError('Model not found.', 404);
    const oldSnap = { default_price: model.default_price, warranty_months: model.warranty_months, name: model.name };
    Object.assign(model, patch);
    appendAudit(db, actor, {
      action: 'UPDATE_MODEL',
      table: 'models',
      record_id: model.id,
      old_value: oldSnap,
      new_value: { default_price: model.default_price, warranty_months: model.warranty_months, name: model.name },
    });
    saveDb(db);
    return { ...model };
  },

  async deactivate(actor, id, reason) {
    await simulateLatency(200, 340);
    assertPermission(permissions.canManageModels(actor.role));
    if (!reason.trim()) throw new ServiceError('Deactivation reason is required.', 400);
    const db = getDb();
    const model = db.models.find((m) => m.id === id);
    if (!model) throw new ServiceError('Model not found.', 404);
    model.is_active = false;
    model.deactivation_reason = reason.trim();
    appendAudit(db, actor, {
      action: 'DEACTIVATE_MODEL',
      table: 'models',
      record_id: model.id,
      old_value: { is_active: true },
      new_value: { is_active: false, reason: model.deactivation_reason },
    });
    saveDb(db);
    return { ...model };
  },

  async reactivate(actor, id, reason) {
    await simulateLatency(200, 340);
    assertPermission(permissions.canManageModels(actor.role));
    const db = getDb();
    const model = db.models.find((m) => m.id === id);
    if (!model) throw new ServiceError('Model not found.', 404);
    const note = (reason ?? '').trim();
    model.is_active = true;
    model.deactivation_reason = undefined;
    appendAudit(db, actor, {
      action: 'REACTIVATE_MODEL',
      table: 'models',
      record_id: model.id,
      old_value: { is_active: false },
      new_value: { is_active: true, ...(note ? { reason: note } : {}) },
    });
    saveDb(db);
    return { ...model };
  },
};

export const mockMotorcycleService: MotorcycleService = {
  async list(actor, filters) {
    await simulateLatency(200, 380);
    const db = getDb();
    let bikes = db.motorcycles.slice();

    // [DECISION D15] Sales sees In Stock and Reserved bikes only
    if (!permissions.canViewAllBikeStatuses(actor.role)) {
      bikes = bikes.filter((b) => b.status === 'In Stock' || b.status === 'Reserved');
    }

    if (filters?.status) {
      bikes = bikes.filter((b) => b.status === filters.status);
    }
    if (filters?.modelId) {
      bikes = bikes.filter((b) => b.model_id === filters.modelId);
    }
    if (filters?.brand && filters.brand !== 'all') {
      bikes = bikes.filter((b) => {
        const m = db.models.find((mdl) => mdl.id === b.model_id);
        return m?.brand === filters.brand;
      });
    }
    if (filters?.location && filters.location !== 'all') {
      bikes = bikes.filter((b) => b.location === filters.location);
    }
    if (filters?.year) {
      bikes = bikes.filter((b) => b.year === filters.year);
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      bikes = bikes.filter((b) => {
        const m = db.models.find((mdl) => mdl.id === b.model_id);
        return (
          b.vin.toLowerCase().includes(q) ||
          b.engine_no.toLowerCase().includes(q) ||
          b.color.toLowerCase().includes(q) ||
          `${m?.brand ?? ''} ${m?.name ?? ''}`.toLowerCase().includes(q)
        );
      });
    }

    bikes.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return bikes.map((b) => maskMotorcycleForRole(b, db, actor.role));
  },

  async listPaged(actor, params) {
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const all = await this.list(actor, params);

    const sortBy = params?.sortBy ?? 'created_at';
    const dir = params?.sortDir === 'asc' ? 1 : -1;
    all.sort((a, b) => {
      const av = (a as unknown as Record<string, unknown>)[sortBy];
      const bv = (b as unknown as Record<string, unknown>)[sortBy];
      if (av === bv) return 0;
      if (av === undefined || av === null) return 1;
      if (bv === undefined || bv === null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });

    return {
      items: all.slice(page * pageSize, (page + 1) * pageSize),
      totalCount: all.length,
      page,
      pageSize,
    };
  },

  async getFilterOptions(actor) {
    const bikes = await this.list(actor);
    return {
      brands: Array.from(new Set(bikes.map((b) => b.brand))).sort(),
      locations: Array.from(new Set(bikes.map((b) => b.location))).sort(),
      years: Array.from(new Set(bikes.map((b) => b.year))).sort((a, b) => b - a),
    };
  },

  async getFormLookups(actor) {
    await simulateLatency(120, 220);
    const db = getDb();
    const canSeePrices = permissions.canViewPrices(actor.role);
    const canSeeCost = permissions.canViewCost(actor.role) || actor.role === 'cashier';

    const models: InventoryModelLookupDTO[] = db.models
      .filter((m) => m.is_active)
      .map((m) => ({
        id: m.id,
        brand: m.brand,
        name: m.name,
        engine_cc: m.engine_cc,
        warranty_months: m.warranty_months,
        photo_path: m.photo,
        is_active: m.is_active,
        ...(canSeePrices ? { default_price: m.default_price } : {}),
      }));

    const suppliers: InventorySupplierLookupDTO[] = db.suppliers
      .filter((s) => s.is_active)
      .map((s) => ({
        id: s.id,
        name: s.name,
        is_active: s.is_active,
      }));

    const purchaseOrders: InventoryPOLookupDTO[] = db.purchase_orders
      .filter((po) => po.status !== 'Cancelled')
      .map((po) => {
        const sup = db.suppliers.find((s) => s.id === po.supplier_id);
        return {
          id: po.id,
          po_number: po.po_number,
          supplier_id: po.supplier_id,
          supplier_name: sup?.name,
          status: po.status,
          order_date: po.ordered_at,
        };
      });

    const poLines: InventoryPOLineLookupDTO[] = db.purchase_orders.flatMap((po) =>
      po.lines.map((line) => ({
        id: line.id,
        po_id: po.id,
        model_id: line.model_id,
        quantity: line.quantity,
        registered: db.motorcycles.filter(
          (b) => b.po_id === po.id && b.model_id === line.model_id,
        ).length,
        ...(canSeeCost ? { unit_cost: line.unit_cost } : {}),
      })),
    );

    return { models, suppliers, purchaseOrders, poLines };
  },

  async getById(actor, id) {
    await simulateLatency(180, 320);
    const db = getDb();
    const bike = db.motorcycles.find((b) => b.id === id);
    if (!bike) return null;

    if (
      !permissions.canViewAllBikeStatuses(actor.role) &&
      bike.status !== 'In Stock' &&
      bike.status !== 'Reserved'
    ) {
      throw new ServiceError('You do not have permission to view this motorcycle status.', 403);
    }

    const model = db.models.find((m) => m.id === bike.model_id);
    if (!model) return null;
    const events = db.motorcycle_events
      .filter((e) => e.motorcycle_id === bike.id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return {
      bike: maskMotorcycleForRole(bike, db, actor.role),
      events,
      model: maskModelForRole(model, actor.role),
    };
  },

  async create(actor, input) {
    await simulateLatency(240, 420);
    assertPermission(permissions.canEditInventory(actor.role));
    const db = getDb();
    assertUniqueVin(db, input.vin);

    const model = db.models.find((m) => m.id === input.model_id);
    if (!model) throw new ServiceError('Selected model not found.', 404);

    const nowIso = new Date().toISOString();
    const canSeePrice = permissions.canViewPrices(actor.role);
    const canSeeCost = permissions.canViewCost(actor.role);

    const bike: Motorcycle = {
      id: `bik-${Date.now()}`,
      vin: input.vin.trim().toUpperCase(),
      engine_no: input.engine_no.trim().toUpperCase(),
      model_id: model.id,
      color: input.color.trim(),
      year: input.year,
      cost: canSeeCost && input.cost !== undefined ? input.cost : Math.round(model.default_price * 0.78),
      list_price: canSeePrice && input.list_price !== undefined ? input.list_price : model.default_price,
      supplier_id: input.supplier_id || undefined,
      po_id: input.po_id || undefined,
      status: input.status,
      location: input.location.trim(),
      show_on_website: permissions.canToggleWebsite(actor.role) ? input.show_on_website : false,
      arrived_on: input.status === 'In Stock' ? nowIso.slice(0, 10) : undefined,
      condition_note: input.condition_note?.trim() || undefined,
      photos:
        input.photos && input.photos.length > 0
          ? input.photos
          : [
              `bike:${model.body_type}:${input.color.trim()}:side`,
              `bike:${model.body_type}:${input.color.trim()}:front`,
            ],
      attachments: [],
      created_at: nowIso,
    };

    db.motorcycles.unshift(bike);
    recordBikeEvent(db, actor, bike.id, null, bike.status, `Created unit (${bike.status})`);
    recalculatePOStatus(db, bike.po_id);
    appendAudit(db, actor, {
      action: 'CREATE_MOTORCYCLE',
      table: 'motorcycles',
      record_id: bike.id,
      old_value: null,
      new_value: { vin: bike.vin, status: bike.status, location: bike.location },
    });
    saveDb(db);
    return maskMotorcycleForRole(bike, db, actor.role);
  },

  async update(actor, id, patch) {
    await simulateLatency(220, 380);
    assertPermission(permissions.canEditInventory(actor.role));
    const db = getDb();
    const bike = db.motorcycles.find((b) => b.id === id);
    if (!bike) throw new ServiceError('Motorcycle not found.', 404);

    if (patch.vin) assertUniqueVin(db, patch.vin, bike.id);

    const oldSnap: Record<string, unknown> = {
      location: bike.location,
      list_price: bike.list_price,
      cost: bike.cost,
      show_on_website: bike.show_on_website,
      condition_note: bike.condition_note,
    };

    if (patch.vin !== undefined) bike.vin = patch.vin.trim().toUpperCase();
    if (patch.engine_no !== undefined) bike.engine_no = patch.engine_no.trim().toUpperCase();
    if (patch.model_id !== undefined) bike.model_id = patch.model_id;
    if (patch.color !== undefined) bike.color = patch.color.trim();
    if (patch.year !== undefined) bike.year = patch.year;
    if (patch.location !== undefined) bike.location = patch.location.trim();
    if (patch.arrived_on !== undefined) bike.arrived_on = patch.arrived_on;
    if (patch.condition_note !== undefined) bike.condition_note = patch.condition_note.trim();
    if (patch.photos !== undefined) bike.photos = patch.photos;
    if (patch.supplier_id !== undefined) bike.supplier_id = patch.supplier_id || undefined;
    if (patch.po_id !== undefined) bike.po_id = patch.po_id || undefined;

    if (patch.list_price !== undefined) {
      assertPermission(permissions.canEditBikePrice(actor.role), 'Only Owner or Manager can edit prices.');
      bike.list_price = patch.list_price;
    }
    if (patch.cost !== undefined) {
      assertPermission(permissions.canViewCost(actor.role), 'You cannot modify bike cost.');
      bike.cost = patch.cost;
    }
    if (patch.show_on_website !== undefined) {
      assertPermission(permissions.canToggleWebsite(actor.role), 'Only Owner or Manager can update website visibility.');
      bike.show_on_website = patch.show_on_website;
    }

    const priceChanged = oldSnap.list_price !== bike.list_price || oldSnap.cost !== bike.cost;
    appendAudit(db, actor, {
      action: priceChanged ? 'PRICE_UPDATE' : 'UPDATE_MOTORCYCLE',
      table: 'motorcycles',
      record_id: bike.id,
      old_value: oldSnap,
      new_value: {
        location: bike.location,
        list_price: bike.list_price,
        cost: bike.cost,
        show_on_website: bike.show_on_website,
        condition_note: bike.condition_note,
      },
    });
    saveDb(db);
    return maskMotorcycleForRole(bike, db, actor.role);
  },

  async changeStatus(actor, id, toStatus, note) {
    await simulateLatency(220, 380);
    assertPermission(permissions.canEditInventory(actor.role));
    const db = getDb();
    const bike = db.motorcycles.find((b) => b.id === id);
    if (!bike) throw new ServiceError('Motorcycle not found.', 404);

    const check = isManualTransitionAllowed(bike.status, toStatus);
    if (!check.allowed) {
      throw new ServiceError(check.reason ?? 'Invalid lifecycle transition.', 400);
    }

    const prevStatus = bike.status;
    bike.status = toStatus;
    if (toStatus === 'In Stock' && !bike.arrived_on) {
      bike.arrived_on = new Date().toISOString().slice(0, 10);
    }
    if (note?.trim()) {
      bike.condition_note = note.trim();
    }

    recordBikeEvent(db, actor, bike.id, prevStatus, toStatus, note?.trim() || `Status changed to ${toStatus}`);
    recalculatePOStatus(db, bike.po_id);

    appendAudit(db, actor, {
      action: 'BIKE_STATUS_CHANGE',
      table: 'motorcycles',
      record_id: bike.id,
      old_value: { status: prevStatus },
      new_value: { status: toStatus, note: note?.trim() || null },
    });
    saveDb(db);

    const detail = await this.getById(actor, id);
    if (!detail) throw new ServiceError('Motorcycle not found after update.', 404);
    return detail;
  },

  async addAttachment(actor, id, attachment) {
    await simulateLatency(200, 320);
    assertPermission(permissions.canEditInventory(actor.role));
    const db = getDb();
    const bike = db.motorcycles.find((b) => b.id === id);
    if (!bike) throw new ServiceError('Motorcycle not found.', 404);

    bike.attachments.unshift({
      ...attachment,
      id: `att-${Date.now()}`,
      uploaded_by: actor.id,
      uploaded_at: new Date().toISOString(),
    });

    appendAudit(db, actor, {
      action: 'ADD_MOTORCYCLE_ATTACHMENT',
      table: 'motorcycles',
      record_id: bike.id,
      old_value: null,
      new_value: { file: attachment.name, category: attachment.category },
    });
    saveDb(db);
    return maskMotorcycleForRole(bike, db, actor.role);
  },
};

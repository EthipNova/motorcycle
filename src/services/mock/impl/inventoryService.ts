import { permissions } from '@/config/permissions';
import type { ModelService, MotorcycleService } from '@/services/api';
import type { Model, Motorcycle } from '@/types';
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
    const model: Model = {
      ...input,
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
    if (!reason.trim()) throw new ServiceError('Reactivation reason is required.', 400);
    const db = getDb();
    const model = db.models.find((m) => m.id === id);
    if (!model) throw new ServiceError('Model not found.', 404);
    model.is_active = true;
    model.deactivation_reason = undefined;
    appendAudit(db, actor, {
      action: 'REACTIVATE_MODEL',
      table: 'models',
      record_id: model.id,
      old_value: { is_active: false },
      new_value: { is_active: true, reason: reason.trim() },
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
    if (patch.color !== undefined) bike.color = patch.color.trim();
    if (patch.year !== undefined) bike.year = patch.year;
    if (patch.location !== undefined) bike.location = patch.location.trim();
    if (patch.condition_note !== undefined) bike.condition_note = patch.condition_note.trim();
    if (patch.photos !== undefined) bike.photos = patch.photos;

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

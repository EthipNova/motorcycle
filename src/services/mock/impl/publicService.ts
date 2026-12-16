import { differenceInDays, parseISO, startOfDay } from 'date-fns';
import { appConfig } from '@/config/app';
import { normalizePhone } from '@/lib/format';
import type { PublicService } from '@/services/api';
import type { Lead, WarrantyStatus } from '@/types';
import { getDb, saveDb, ServiceError, simulateLatency } from '../store';
import { toPublicMotorcycleDTO } from '../rules/masking';

export const mockPublicService: PublicService = {
  async getAvailableMotorcycles(filters) {
    await simulateLatency(200, 380);
    const db = getDb();

    let items = db.motorcycles
      .filter(
        (b) =>
          b.show_on_website &&
          (b.status === 'In Stock' || b.status === 'Reserved'),
      )
      .map((bike) => {
        const model = db.models.find((m) => m.id === bike.model_id)!;
        return toPublicMotorcycleDTO(bike, model);
      });

    if (filters?.brand && filters.brand !== 'all') {
      items = items.filter((b) => b.brand === filters.brand);
    }
    if (filters?.year) {
      items = items.filter((b) => b.year === filters.year);
    }
    if (filters?.status) {
      items = items.filter((b) => b.status === filters.status);
    }
    if (filters?.minPrice !== undefined) {
      items = items.filter((b) => b.list_price >= filters.minPrice!);
    }
    if (filters?.maxPrice !== undefined) {
      items = items.filter((b) => b.list_price <= filters.maxPrice!);
    }

    if (filters?.sort === 'price_asc') {
      items.sort((a, b) => a.list_price - b.list_price);
    } else if (filters?.sort === 'price_desc') {
      items.sort((a, b) => b.list_price - a.list_price);
    } else {
      items.sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
    }

    return items;
  },

  async getFeaturedMotorcycles(limit = 4) {
    await simulateLatency(180, 300);
    const db = getDb();
    // [DECISION D12] Featured bikes = newest available (In Stock) bikes
    return db.motorcycles
      .filter((b) => b.show_on_website && b.status === 'In Stock')
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      )
      .slice(0, limit)
      .map((bike) => {
        const model = db.models.find((m) => m.id === bike.model_id)!;
        return toPublicMotorcycleDTO(bike, model);
      });
  },

  async getMotorcycleById(id: string) {
    await simulateLatency(180, 320);
    const db = getDb();
    const bike = db.motorcycles.find(
      (b) =>
        b.id === id &&
        b.show_on_website &&
        (b.status === 'In Stock' || b.status === 'Reserved'),
    );
    if (!bike) return null;
    const model = db.models.find((m) => m.id === bike.model_id);
    if (!model) return null;
    return toPublicMotorcycleDTO(bike, model);
  },

  async checkWarranty(vin: string, phone: string) {
    await simulateLatency(240, 420);
    if (!appConfig.enableWarrantyCheck) {
      throw new ServiceError('Warranty verification is currently disabled.', 404);
    }
    const db = getDb();
    const cleanVin = vin.trim().toUpperCase();
    const cleanPhone = normalizePhone(phone.trim());

    const bike = db.motorcycles.find((b) => b.vin.toUpperCase() === cleanVin);
    if (!bike) return { found: false };

    const matchingWarranties = db.warranties.filter((w) => {
      if (w.motorcycle_id !== bike.id) return false;
      const customer = db.customers.find((c) => c.id === w.customer_id);
      return customer && normalizePhone(customer.phone) === cleanPhone;
    });

    if (matchingWarranties.length === 0) {
      return { found: false };
    }

    const latest = matchingWarranties[0];
    const model = db.models.find((m) => m.id === bike.model_id);
    const today = startOfDay(new Date());
    const endDate = startOfDay(parseISO(latest.end_date));
    const diff = differenceInDays(endDate, today);

    let status: WarrantyStatus = 'Active';
    if (latest.voided_at) {
      status = 'Voided';
    } else if (diff < 0) {
      status = 'Expired';
    }

    return {
      found: true,
      status,
      model_name: model ? `${model.brand} ${model.name}` : 'Motorcycle',
      start_date: latest.start_date,
      end_date: latest.end_date,
      days_remaining: status === 'Active' ? diff : 0,
      void_reason: latest.void_reason,
      terms: latest.terms,
    };
  },

  async submitLead(input) {
    await simulateLatency(220, 380);
    const db = getDb();
    const lead: Lead = {
      id: `led-${Date.now()}`,
      name: input.name.trim(),
      phone: normalizePhone(input.phone.trim()),
      email: input.email?.trim() || undefined,
      source: input.source,
      motorcycle_id: input.motorcycle_id || undefined,
      preferred_date: input.preferred_date || undefined,
      message: input.message.trim(),
      status: 'New',
      notes: [],
      follow_up_date: new Date().toISOString().slice(0, 10),
      created_at: new Date().toISOString(),
    };
    db.leads.unshift(lead);
    saveDb(db);
    return { id: lead.id };
  },
};

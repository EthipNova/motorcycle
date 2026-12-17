import { supabase } from '@/lib/supabase';
import type { ModelService } from '@/services/api';
import { ServiceError } from '@/services/mock/store';
import type { Model } from '@/types';
import {
  buildCreateModelRpcParams,
  buildUpdateModelChanges,
  type DbModelAdminRow,
  mapModelAdminRowToModel,
  mapSupabaseModelError,
} from './modelsMapper';
import { handleSupabaseSessionExpired } from './session';

export const MODELS_ADMIN_COLUMNS =
  'id,brand,name,engine_cc,default_price,warranty_months,photo_path,is_active,deactivation_reason,created_at,updated_at';

function handleError(err: unknown): never {
  throw mapSupabaseModelError(err, handleSupabaseSessionExpired);
}

async function fetchModelById(id: string): Promise<Model> {
  const { data, error } = await supabase
    .from('models_admin')
    .select(MODELS_ADMIN_COLUMNS)
    .eq('id', id)
    .maybeSingle();

  if (error) handleError(error);
  if (!data) {
    throw new ServiceError('Model record not found.', 404, 'P0002');
  }
  return mapModelAdminRowToModel(data as DbModelAdminRow);
}

export const supabaseModelsService: ModelService = {
  async list() {
    let data: DbModelAdminRow[] | null = null;
    let error: unknown = null;

    try {
      const res = await supabase
        .from('models_admin')
        .select(MODELS_ADMIN_COLUMNS)
        .order('created_at', { ascending: false })
        .range(0, 999);
      data = (res.data ?? null) as DbModelAdminRow[] | null;
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);
    return (data ?? []).map(mapModelAdminRowToModel);
  },

  async create(_actor, input) {
    const rpcParams = buildCreateModelRpcParams(input);

    let data: unknown = null;
    let error: unknown = null;

    try {
      const res = await supabase.rpc('models_create', rpcParams);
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

    if (!createdId) {
      throw new ServiceError('Model was created, but no ID was returned.', 500);
    }
    return fetchModelById(createdId);
  },

  async update(_actor, id, patch) {
    const current = await fetchModelById(id);
    const changes = buildUpdateModelChanges(current, patch);

    if (Object.keys(changes).length === 0) {
      return current;
    }

    let error: unknown = null;
    try {
      const res = await supabase.rpc('models_update', {
        p_id: id,
        p_changes: changes,
      });
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);
    return fetchModelById(id);
  },

  async deactivate(_actor, id, reason) {
    const trimmed = reason.trim();
    if (!trimmed) {
      throw new ServiceError('Deactivation reason is required.', 400, '23514');
    }

    let error: unknown = null;
    try {
      const res = await supabase.rpc('models_set_active', {
        p_id: id,
        p_active: false,
        p_reason: trimmed,
      });
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);
    return fetchModelById(id);
  },

  async reactivate(_actor, id, reason) {
    const trimmed = reason?.trim();
    let error: unknown = null;
    try {
      const res = await supabase.rpc('models_set_active', {
        p_id: id,
        p_active: true,
        p_reason: trimmed ? trimmed : null,
      });
      error = res.error;
    } catch (err) {
      handleError(err);
    }

    if (error) handleError(error);
    return fetchModelById(id);
  },
};

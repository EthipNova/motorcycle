import { ServiceError } from '@/services/mock/store';
import type { BikeBodyType, Model } from '@/types';
import { mapSupabaseError } from './errors';

export interface DbModelAdminRow {
  id: string;
  brand: string;
  name: string;
  engine_cc: number;
  default_price: number;
  warranty_months: number;
  photo_path: string | null;
  is_active: boolean;
  deactivation_reason: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface CreateModelRpcParams {
  p_brand: string;
  p_name: string;
  p_engine_cc: number;
  p_default_price: number;
  p_warranty_months: number;
}

export type ModelUpdateChanges = Partial<{
  brand: string;
  name: string;
  engine_cc: number;
  default_price: number;
  warranty_months: number;
}>;

function inferBodyType(photoPath: string | null): BikeBodyType {
  if (photoPath && photoPath.startsWith('bike:')) {
    const [, body] = photoPath.split(':');
    if (
      body === 'sport' ||
      body === 'naked' ||
      body === 'adventure' ||
      body === 'cruiser' ||
      body === 'commuter'
    ) {
      return body;
    }
  }
  return 'sport';
}

/**
 * Maps a row from `public.models_admin` to the frontend `Model` type.
 * `default_price` is stored as an integer in minor units in both Supabase and frontend `Money`.
 */
export function mapModelAdminRowToModel(row: DbModelAdminRow): Model {
  return {
    id: row.id,
    brand: row.brand,
    name: row.name,
    engine_cc: row.engine_cc,
    body_type: inferBodyType(row.photo_path),
    default_price: row.default_price,
    warranty_months: row.warranty_months,
    photo: row.photo_path ?? '',
    is_active: row.is_active,
    ...(row.deactivation_reason ? { deactivation_reason: row.deactivation_reason } : {}),
    created_at: row.created_at,
  };
}

export function buildCreateModelRpcParams(input: {
  brand: string;
  name: string;
  engine_cc: number;
  default_price: number;
  warranty_months: number;
}): CreateModelRpcParams {
  return {
    p_brand: input.brand.trim(),
    p_name: input.name.trim(),
    p_engine_cc: Math.round(input.engine_cc),
    p_default_price: Math.round(input.default_price),
    p_warranty_months: Math.round(input.warranty_months),
  };
}

/**
 * Builds minimal-diff `p_changes` payload for `models_update`.
 * Only changed fields among `brand`, `name`, `engine_cc`, `default_price`, `warranty_months` are included.
 */
export function buildUpdateModelChanges(
  current: Pick<Model, 'brand' | 'name' | 'engine_cc' | 'default_price' | 'warranty_months'> | null,
  patch: Partial<{
    brand: string;
    name: string;
    engine_cc: number;
    default_price: number;
    warranty_months: number;
  }>,
): ModelUpdateChanges {
  const changes: ModelUpdateChanges = {};

  if (patch.brand !== undefined) {
    const nextBrand = patch.brand.trim();
    if (!current || nextBrand !== current.brand) {
      changes.brand = nextBrand;
    }
  }

  if (patch.name !== undefined) {
    const nextName = patch.name.trim();
    if (!current || nextName !== current.name) {
      changes.name = nextName;
    }
  }

  if (patch.engine_cc !== undefined) {
    const nextCc = Math.round(patch.engine_cc);
    if (!current || nextCc !== current.engine_cc) {
      changes.engine_cc = nextCc;
    }
  }

  if (patch.default_price !== undefined) {
    const nextPrice = Math.round(patch.default_price);
    if (!current || nextPrice !== current.default_price) {
      changes.default_price = nextPrice;
    }
  }

  if (patch.warranty_months !== undefined) {
    const nextWarranty = Math.round(patch.warranty_months);
    if (!current || nextWarranty !== current.warranty_months) {
      changes.warranty_months = nextWarranty;
    }
  }

  return changes;
}

export function mapSupabaseModelError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'models',
    recordLabel: 'Model',
    onSessionExpired,
    duplicateField: 'name',
    duplicateMessage: 'A model with this brand and model name already exists.',
    validationFallback: 'Validation failed. Check your model details and try again.',
  });
}

import { supabase } from '@/lib/supabase';
import {
  BIKE_PHOTOS_BUCKET,
  buildBikePhotoPath,
  buildModelPhotoPath,
  prepareImageForUpload,
} from '@/lib/imageUpload';
import { ServiceError } from '@/services/mock/store';
import { mapSupabaseError } from './errors';
import { handleSupabaseSessionExpired } from './session';

export interface InventoryPhotoDTO {
  id: string;
  motorcycle_id: string;
  bucket: string;
  file_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  is_cover: boolean;
  public_url: string;
}

interface DbInventoryPhotoRow {
  id: string;
  motorcycle_id: string;
  bucket: string;
  file_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  is_cover: boolean;
}

const INVENTORY_PHOTOS_COLUMNS =
  'id,motorcycle_id,bucket,file_path,file_name,mime_type,size_bytes,created_at,is_cover';

export function getBikePhotoPublicUrl(path: string): string {
  const { data } = supabase.storage.from(BIKE_PHOTOS_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export function mapPhotoError(err: unknown): ServiceError {
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    const status =
      typeof obj.statusCode === 'number'
        ? obj.statusCode
        : typeof obj.statusCode === 'string' && /^\d+$/.test(obj.statusCode)
          ? Number(obj.statusCode)
          : typeof obj.status === 'number'
            ? obj.status
            : undefined;
    const msg = typeof obj.message === 'string' ? obj.message : '';
    if (status === 403 || /row-level security|not authorized|permission/i.test(msg)) {
      return new ServiceError(
        'You do not have permission to upload photos.',
        403,
        '42501',
      );
    }
    if (status === 413 || /payload too large|maximum allowed size|exceeded the maximum/i.test(msg)) {
      return new ServiceError('Photo exceeds the 5 MB file size limit.', 413, '413');
    }
    if (/mime type|not supported/i.test(msg)) {
      return new ServiceError('Only JPG, PNG, and WebP images are supported.', 400, '23514');
    }
  }
  return mapSupabaseError(err, {
    domainLabel: 'photo',
    recordLabel: 'Photo',
    onSessionExpired: handleSupabaseSessionExpired,
    permissionDeniedMessage: 'You do not have permission to upload photos.',
    validationFallback: 'Photo could not be saved. Check file format and size (max 5 MB).',
  });
}

function mapRow(row: DbInventoryPhotoRow): InventoryPhotoDTO {
  return {
    ...row,
    public_url: getBikePhotoPublicUrl(row.file_path),
  };
}

/** Picks cover photo path (`is_cover` row) per motorcycle ID from a batch of rows. */
export function selectCoverPathsByBikeId(
  rows: Pick<DbInventoryPhotoRow, 'motorcycle_id' | 'file_path' | 'is_cover' | 'created_at'>[],
): Record<string, string> {
  const covers: Record<string, string> = {};
  const explicitCover = new Set<string>();
  const earliest: Record<string, string> = {};
  for (const row of rows) {
    if (row.is_cover) {
      covers[row.motorcycle_id] = row.file_path;
      explicitCover.add(row.motorcycle_id);
      continue;
    }
    if (!explicitCover.has(row.motorcycle_id)) {
      const prev = earliest[row.motorcycle_id];
      if (!prev || row.created_at < prev) {
        earliest[row.motorcycle_id] = row.created_at;
        covers[row.motorcycle_id] = row.file_path;
      }
    }
  }
  return covers;
}

export const supabasePhotosService = {
  async listBikePhotos(bikeId: string): Promise<InventoryPhotoDTO[]> {
    let data: DbInventoryPhotoRow[] | null = null;
    let error: unknown = null;

    try {
      const res = await supabase
        .from('inventory_photos')
        .select(INVENTORY_PHOTOS_COLUMNS)
        .eq('motorcycle_id', bikeId)
        .order('is_cover', { ascending: false })
        .order('created_at', { ascending: true });
      data = (res.data ?? null) as DbInventoryPhotoRow[] | null;
      error = res.error;
    } catch (err) {
      throw mapPhotoError(err);
    }

    if (error) throw mapPhotoError(error);
    return (data ?? []).map(mapRow);
  },

  /** Fetches cover photo storage paths for a single Inventory page in ONE query. */
  async listCoverPaths(bikeIds: string[]): Promise<Record<string, string>> {
    const cleanIds = Array.from(new Set(bikeIds.filter(Boolean)));
    if (cleanIds.length === 0) return {};

    let data: DbInventoryPhotoRow[] | null = null;
    let error: unknown = null;

    try {
      const res = await supabase
        .from('inventory_photos')
        .select('id,motorcycle_id,bucket,file_path,file_name,mime_type,size_bytes,created_at,is_cover')
        .in('motorcycle_id', cleanIds);
      data = (res.data ?? null) as DbInventoryPhotoRow[] | null;
      error = res.error;
    } catch (err) {
      throw mapPhotoError(err);
    }

    if (error) throw mapPhotoError(error);
    return selectCoverPathsByBikeId(data ?? []);
  },

  /** Prepares, uploads (`upsert: false`), and registers one photo on a motorcycle. */
  async uploadAndRegisterBikePhoto(bikeId: string, file: File): Promise<string> {
    const prepared = await prepareImageForUpload(file);
    const path = buildBikePhotoPath(bikeId, prepared.mimeType);

    try {
      const uploadRes = await supabase.storage
        .from(BIKE_PHOTOS_BUCKET)
        .upload(path, prepared.blob, {
          contentType: prepared.mimeType,
          upsert: false,
        });
      if (uploadRes.error) throw mapPhotoError(uploadRes.error);
    } catch (err) {
      throw mapPhotoError(err);
    }

    try {
      const rpcRes = await supabase.rpc('inventory_add_photo', {
        p_bike_id: bikeId,
        p_path: path,
        p_file_name: prepared.fileName,
        p_mime_type: prepared.mimeType,
        p_size_bytes: prepared.sizeBytes,
      });
      if (rpcRes.error) throw mapPhotoError(rpcRes.error);
      return typeof rpcRes.data === 'string' ? rpcRes.data : '';
    } catch (err) {
      throw mapPhotoError(err);
    }
  },

  async removeBikePhoto(attachmentId: string, reason?: string): Promise<void> {
    let error: unknown = null;
    try {
      const res = await supabase.rpc('inventory_remove_photo', {
        p_attachment_id: attachmentId,
        p_reason: reason?.trim() || null,
      });
      error = res.error;
    } catch (err) {
      throw mapPhotoError(err);
    }
    if (error) throw mapPhotoError(error);
  },

  /** Prepares, uploads (`upsert: false`), and assigns one photo to a model. */
  async uploadAndSetModelPhoto(modelId: string, file: File): Promise<string> {
    const prepared = await prepareImageForUpload(file);
    const path = buildModelPhotoPath(modelId, prepared.mimeType);

    try {
      const uploadRes = await supabase.storage
        .from(BIKE_PHOTOS_BUCKET)
        .upload(path, prepared.blob, {
          contentType: prepared.mimeType,
          upsert: false,
        });
      if (uploadRes.error) throw mapPhotoError(uploadRes.error);
    } catch (err) {
      throw mapPhotoError(err);
    }

    try {
      const rpcRes = await supabase.rpc('models_set_photo', {
        p_id: modelId,
        p_path: path,
        p_mime_type: prepared.mimeType,
        p_size_bytes: prepared.sizeBytes,
      });
      if (rpcRes.error) throw mapPhotoError(rpcRes.error);
      return path;
    } catch (err) {
      throw mapPhotoError(err);
    }
  },

  async clearModelPhoto(modelId: string): Promise<void> {
    let error: unknown = null;
    try {
      const res = await supabase.rpc('models_set_photo', {
        p_id: modelId,
        p_path: null,
        p_mime_type: null,
        p_size_bytes: null,
      });
      error = res.error;
    } catch (err) {
      throw mapPhotoError(err);
    }
    if (error) throw mapPhotoError(error);
  },
};

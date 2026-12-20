export const BIKE_PHOTOS_BUCKET = 'bike-photos';
export const MAX_BIKE_PHOTOS = 6;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 1600;
export const IMAGE_ENCODE_QUALITY = 0.82;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

const MIME_TO_EXT: Record<AllowedImageMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

export function getExtensionFromMime(mimeType: string): string {
  const normalized = mimeType.trim().toLowerCase() as AllowedImageMimeType;
  const ext = MIME_TO_EXT[normalized];
  if (!ext) {
    throw new Error('Only JPG, PNG, and WebP images are supported.');
  }
  return ext;
}

export function isStoragePhotoPath(src?: string | null): boolean {
  if (!src) return false;
  return src.startsWith('bikes/') || src.startsWith('models/');
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Builds a storage path using ONLY the validated MIME type for the file extension. */
export function buildBikePhotoPath(
  bikeId: string,
  mimeType: string,
  uuid = generateUuid(),
): string {
  const ext = getExtensionFromMime(mimeType);
  return `bikes/${bikeId}/${uuid}.${ext}`;
}

/** Builds a model storage path using ONLY the validated MIME type for the file extension. */
export function buildModelPhotoPath(
  modelId: string,
  mimeType: string,
  uuid = generateUuid(),
): string {
  const ext = getExtensionFromMime(mimeType);
  return `models/${modelId}/${uuid}.${ext}`;
}

/** Validates image MIME type, filename extension, and file size before processing. */
export function validateImageFile(
  file: Pick<File, 'name' | 'type' | 'size'>,
): { ok: true; mimeType: AllowedImageMimeType } | { ok: false; error: string } {
  const mime = (file.type || '').trim().toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(mime as AllowedImageMimeType)) {
    return {
      ok: false,
      error: `"${file.name}" is not a supported image type. Use JPG, PNG, or WebP.`,
    };
  }
  const dotIdx = file.name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx + 1).toLowerCase() : '';
  if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `"${file.name}" must have a .jpg, .jpeg, .png, or .webp extension.`,
    };
  }
  if (file.size <= 0) {
    return { ok: false, error: `"${file.name}" is empty.` };
  }
  return { ok: true, mimeType: mime as AllowedImageMimeType };
}

export interface PreparedImageUpload {
  blob: Blob;
  fileName: string;
  mimeType: AllowedImageMimeType;
  sizeBytes: number;
}

/**
 * Downscales images on a canvas so the longest side is at most 1600px and re-encodes
 * as WebP (or JPEG fallback) at quality ~0.82 (stripping EXIF/GPS metadata).
 * Falls back to the original file ONLY if canvas preparation fails AND size <= 5 MB.
 */
export async function prepareImageForUpload(file: File): Promise<PreparedImageUpload> {
  const check = validateImageFile(file);
  if (!check.ok) {
    throw new Error(check.error);
  }

  try {
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      throw new Error('Canvas unavailable');
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = objectUrl;
      });

      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      if (!srcW || !srcH) throw new Error('Invalid image dimensions');

      const longest = Math.max(srcW, srcH);
      const scale = longest > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / longest : 1;
      const targetW = Math.max(1, Math.round(srcW * scale));
      const targetH = Math.max(1, Math.round(srcH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas context unavailable');
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const encode = (mime: AllowedImageMimeType) =>
        new Promise<Blob | null>((resolve) =>
          canvas.toBlob((blob) => resolve(blob), mime, IMAGE_ENCODE_QUALITY),
        );

      let encoded = await encode('image/webp');
      let outMime: AllowedImageMimeType = 'image/webp';
      if (!encoded || encoded.type !== 'image/webp') {
        encoded = await encode('image/jpeg');
        outMime = 'image/jpeg';
      }
      if (!encoded) throw new Error('Image encode failed');
      if (encoded.size > MAX_IMAGE_BYTES) {
        throw new Error(`"${file.name}" exceeds the 5 MB limit even after resizing.`);
      }

      return {
        blob: encoded,
        fileName: file.name,
        mimeType: outMime,
        sizeBytes: encoded.size,
      };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('5 MB limit')) {
      throw err;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new Error(
        `"${file.name}" is larger than 5 MB and could not be resized automatically.`,
      );
    }
    return {
      blob: file,
      fileName: file.name,
      mimeType: check.mimeType,
      sizeBytes: file.size,
    };
  }
}

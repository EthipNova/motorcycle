import { useEffect, useId, useMemo, useState } from 'react';
import { Camera, ImagePlus, Loader2, X } from 'lucide-react';
import { validateImageFile } from '@/lib/imageUpload';
import { cn } from '@/lib/utils';

export interface SelectedPhotoItem {
  id: string;
  file: File;
  previewUrl: string;
}

interface PhotoPickerProps {
  items: SelectedPhotoItem[];
  onChange: (next: SelectedPhotoItem[]) => void;
  maxFiles?: number;
  disabled?: boolean;
  progressMap?: Record<string, 'uploading' | 'done' | 'error'>;
  label?: string;
  helperText?: string;
}

export function PhotoPicker({
  items,
  onChange,
  maxFiles = 6,
  disabled = false,
  progressMap,
  label = 'Photos (Optional)',
  helperText = 'JPG, PNG, or WebP. Max 5 MB each; automatically resized to 1600px max.',
}: PhotoPickerProps) {
  const inputId = useId();
  const [dragActive, setDragActive] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const remaining = Math.max(0, maxFiles - items.length);

  // Clean up object URLs on unmount only via parent or explicit remove
  const itemsKey = useMemo(() => items.map((i) => i.id).join(','), [items]);
  useEffect(() => {
    void itemsKey;
  }, [itemsKey]);

  const addFiles = (fileList: FileList | File[]) => {
    if (disabled) return;
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const nextErrors: string[] = [];
    const additions: SelectedPhotoItem[] = [];

    for (const file of incoming) {
      if (items.length + additions.length >= maxFiles) {
        nextErrors.push(`You can select at most ${maxFiles} photo${maxFiles === 1 ? '' : 's'}.`);
        break;
      }
      const check = validateImageFile(file);
      if (!check.ok) {
        nextErrors.push(check.error);
        continue;
      }
      additions.push({
        id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    setErrors(nextErrors);
    if (additions.length > 0) {
      if (maxFiles === 1) {
        items.forEach((old) => URL.revokeObjectURL(old.previewUrl));
        onChange(additions.slice(0, 1));
      } else {
        onChange([...items, ...additions]);
      }
    }
  };

  const removeItem = (id: string) => {
    const target = items.find((i) => i.id === id);
    if (target) URL.revokeObjectURL(target.previewUrl);
    onChange(items.filter((i) => i.id !== id));
    setErrors([]);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-sm font-medium text-foreground">
          {label}
        </label>
        <span className="text-xs text-muted-foreground">
          {items.length} / {maxFiles}
        </span>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (!disabled && e.dataTransfer.files) {
            addFiles(e.dataTransfer.files);
          }
        }}
        className={cn(
          'flex flex-col items-center justify-center gap-2 rounded-input border-2 border-dashed p-5 text-center transition-colors',
          dragActive ? 'border-ember bg-ember-tint/30' : 'border-border bg-slate-50/70',
          (disabled || (remaining === 0 && maxFiles > 1)) && 'opacity-60',
        )}
      >
        <div className="flex items-center gap-2 text-muted-foreground">
          <ImagePlus className="h-5 w-5" />
          <Camera className="h-4 w-4 sm:hidden" />
        </div>
        <p className="text-xs text-muted-foreground">{helperText}</p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <label
            htmlFor={inputId}
            className={cn(
              'inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-input border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-sm hover:bg-muted',
              (disabled || (remaining === 0 && maxFiles > 1)) && 'pointer-events-none opacity-50',
            )}
          >
            <ImagePlus className="h-3.5 w-3.5" />
            Choose {maxFiles === 1 ? 'Photo' : 'Photos'}
          </label>
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple={maxFiles > 1}
            capture="environment"
            disabled={disabled || (remaining === 0 && maxFiles > 1)}
            className="sr-only"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 text-xs font-medium text-danger">
          {errors.map((err, idx) => (
            <li key={idx}>{err}</li>
          ))}
        </ul>
      )}

      {items.length > 0 && (
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {items.map((item) => {
            const state = progressMap?.[item.id];
            return (
              <div
                key={item.id}
                className="group relative aspect-square overflow-hidden rounded-input border border-border bg-slate-100"
              >
                <img
                  src={item.previewUrl}
                  alt={item.file.name}
                  className="h-full w-full object-cover"
                />
                {state === 'uploading' && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/45 text-white">
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </div>
                )}
                {state === 'done' && (
                  <span className="absolute bottom-1 left-1 rounded bg-success px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    Uploaded
                  </span>
                )}
                {state === 'error' && (
                  <span className="absolute bottom-1 left-1 rounded bg-danger px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    Failed
                  </span>
                )}
                {!disabled && (
                  <button
                    type="button"
                    aria-label={`Remove ${item.file.name}`}
                    onClick={() => removeItem(item.id)}
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-graphite-900/80 text-white hover:bg-danger"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

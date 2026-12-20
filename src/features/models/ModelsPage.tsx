import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { Ban, Edit, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { appConfig } from '@/config/app';
import { majorToMinor, minorToMajor } from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import { buildUpdateModelChanges } from '@/services/supabase/modelsMapper';
import { supabasePhotosService } from '@/services/supabase/photosService';
import type { BikeBodyType, Model } from '@/types';
import { useModelMutations, useModels } from '@/features/inventory/hooks';
import { BikeIllustration } from '@/components/common/BikeIllustration';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { PhotoPicker, type SelectedPhotoItem } from '@/components/forms/PhotoPicker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const modelSchema = z.object({
  brand: z.string().trim().min(2, 'Brand is required'),
  name: z.string().trim().min(2, 'Model name is required'),
  engine_cc: z.coerce.number().int().min(50, 'Minimum 50cc').max(2500, 'Maximum 2500cc'),
  body_type: z.enum(['sport', 'naked', 'adventure', 'cruiser', 'commuter']),
  default_price_major: z.coerce.number().positive('Default price must be positive'),
  warranty_months: z.coerce.number().int().min(1, 'Minimum 1 month').max(120),
  color_preview: z.string().min(1),
});

type ModelFormValues = z.infer<typeof modelSchema>;

export default function ModelsPage() {
  const isSupabaseModels = appConfig.dataSources.models === 'supabase';
  const qc = useQueryClient();
  const { data: modelsData, isLoading, isError, error, refetch } = useModels();
  const { createModel, updateModel, deactivateModel, reactivateModel } = useModelMutations();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingModel, setEditingModel] = useState<Model | null>(null);
  const [formServerError, setFormServerError] = useState<string | null>(null);
  const [selectedPhotos, setSelectedPhotos] = useState<SelectedPhotoItem[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [toggleTarget, setToggleTarget] = useState<{
    model: Model;
    action: 'deactivate' | 'reactivate';
  } | null>(null);

  const models = (modelsData ?? []) as Model[];

  const filtered = useMemo(() => {
    return models.filter((m) => {
      if (statusFilter === 'active' && !m.is_active) return false;
      if (statusFilter === 'inactive' && m.is_active) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          m.brand.toLowerCase().includes(q) ||
          m.name.toLowerCase().includes(q) ||
          String(m.engine_cc).includes(q)
        );
      }
      return true;
    });
  }, [models, search, statusFilter]);

  const form = useForm<ModelFormValues>({
    resolver: zodResolver(modelSchema),
    defaultValues: {
      brand: '',
      name: '',
      engine_cc: 250,
      body_type: 'sport',
      default_price_major: 450000,
      warranty_months: 24,
      color_preview: 'Ember Orange',
    },
  });

  const openCreate = () => {
    setEditingModel(null);
    setFormServerError(null);
    selectedPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setSelectedPhotos([]);
    form.reset({
      brand: '',
      name: '',
      engine_cc: 250,
      body_type: 'sport',
      default_price_major: 450000,
      warranty_months: 24,
      color_preview: 'Ember Orange',
    });
    setFormOpen(true);
  };

  const openEdit = (m: Model) => {
    setEditingModel(m);
    setFormServerError(null);
    selectedPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setSelectedPhotos([]);
    const parts = m.photo.startsWith('bike:') ? m.photo.split(':') : [];
    form.reset({
      brand: m.brand,
      name: m.name,
      engine_cc: m.engine_cc,
      body_type: m.body_type,
      default_price_major: minorToMajor(m.default_price),
      warranty_months: m.warranty_months,
      color_preview: parts[2] || 'Ember Orange',
    });
    setFormOpen(true);
  };

  const handleSubmit = form.handleSubmit(async (values) => {
    setFormServerError(null);

    const basePayload = {
      brand: values.brand.trim(),
      name: values.name.trim(),
      engine_cc: values.engine_cc,
      default_price: majorToMinor(values.default_price_major),
      warranty_months: values.warranty_months,
    };

    try {
      if (editingModel) {
        if (isSupabaseModels) {
          const minimalChanges = buildUpdateModelChanges(editingModel, basePayload);
          const hasPhoto = selectedPhotos.length > 0;
          if (Object.keys(minimalChanges).length === 0 && !hasPhoto) {
            toast.info('No changes to save.');
            setFormOpen(false);
            return;
          }
          if (Object.keys(minimalChanges).length > 0) {
            await updateModel.mutateAsync({ id: editingModel.id, patch: minimalChanges });
          }
          if (hasPhoto) {
            setPhotoBusy(true);
            try {
              await supabasePhotosService.uploadAndSetModelPhoto(
                editingModel.id,
                selectedPhotos[0].file,
              );
              qc.invalidateQueries({ queryKey: ['models'] });
              qc.invalidateQueries({ queryKey: ['inventory-lookups'] });
              qc.invalidateQueries({ queryKey: ['motorcycles'] });
              qc.invalidateQueries({ queryKey: ['motorcycle'] });
              toast.success('Model photo updated.');
            } catch (photoErr) {
              toast.warning(
                `Model updated, but photo failed to upload: ${photoErr instanceof Error ? photoErr.message : 'upload failed'}. You can retry by editing.`,
              );
            } finally {
              setPhotoBusy(false);
            }
          }
        } else {
          await updateModel.mutateAsync({
            id: editingModel.id,
            patch: {
              ...basePayload,
              body_type: values.body_type as BikeBodyType,
              photo: `bike:${values.body_type}:${values.color_preview}:side`,
            },
          });
        }
      } else if (isSupabaseModels) {
        const created = await createModel.mutateAsync(basePayload);
        if (selectedPhotos.length > 0 && created?.id) {
          setPhotoBusy(true);
          try {
            await supabasePhotosService.uploadAndSetModelPhoto(
              created.id,
              selectedPhotos[0].file,
            );
            qc.invalidateQueries({ queryKey: ['models'] });
            qc.invalidateQueries({ queryKey: ['inventory-lookups'] });
            qc.invalidateQueries({ queryKey: ['motorcycles'] });
          } catch (photoErr) {
            toast.warning(
              `Model created, but photo failed to upload: ${photoErr instanceof Error ? photoErr.message : 'upload failed'}. You can add it by editing.`,
            );
          } finally {
            setPhotoBusy(false);
          }
        }
      } else {
        await createModel.mutateAsync({
          ...basePayload,
          body_type: values.body_type as BikeBodyType,
          photo: `bike:${values.body_type}:${values.color_preview}:side`,
        });
      }
      selectedPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setSelectedPhotos([]);
      setFormOpen(false);
    } catch (err) {
      if (err instanceof ServiceError && (err.code === '23505' || err.field === 'name')) {
        form.setError('name', { type: 'server', message: err.message });
        setFormServerError(err.message);
        return;
      }
      setFormServerError(
        err instanceof Error ? err.message : 'Unable to save model. Please try again.',
      );
    }
  });

  const formatModelSpecSubtitle = (m: Model) =>
    m.photo.startsWith('bike:') ? `${m.body_type} · ${m.engine_cc} cc` : `${m.engine_cc} cc`;

  const columns: ColumnDef<Model, unknown>[] = [
    {
      id: 'photo',
      header: 'Model',
      cell: ({ row }) => (
        <div className="flex items-center gap-3">
          <div className="h-12 w-20 shrink-0 overflow-hidden rounded-input border border-border">
            <BikeIllustration
              photo={row.original.photo}
              bodyType={row.original.body_type}
              alt={`${row.original.brand} ${row.original.name}`}
            />
          </div>
          <div>
            <p className="font-semibold text-foreground">
              {row.original.brand} {row.original.name}
            </p>
            <p className="text-xs capitalize text-muted-foreground">
              {formatModelSpecSubtitle(row.original)}
            </p>
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'default_price',
      header: 'Default Price',
      cell: ({ row }) => <Money amount={row.original.default_price} className="font-medium" />,
    },
    {
      accessorKey: 'warranty_months',
      header: 'Warranty',
      cell: ({ row }) => <span>{row.original.warranty_months} months</span>,
    },
    {
      accessorKey: 'is_active',
      header: 'Status',
      cell: ({ row }) => (
        <div className="space-y-1">
          <StatusBadge status={row.original.is_active ? 'Active' : 'Deactivated'} />
          {!row.original.is_active && row.original.deactivation_reason && (
            <p
              className="max-w-[220px] truncate text-[11px] text-muted-foreground"
              title={row.original.deactivation_reason}
            >
              {row.original.deactivation_reason}
            </p>
          )}
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => openEdit(row.original)}>
            <Edit className="h-3.5 w-3.5" />
            Edit
          </Button>
          {row.original.is_active ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-danger hover:text-danger"
              onClick={() => setToggleTarget({ model: row.original, action: 'deactivate' })}
            >
              <Ban className="h-3.5 w-3.5" />
              Deactivate
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setToggleTarget({ model: row.original, action: 'reactivate' })}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reactivate
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Motorcycle Models"
        description="Manage catalog models, default pricing, and warranty durations. Models are deactivated with a reason rather than deleted."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Model
          </Button>
        }
      />

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search brand, model, or cc..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2">
            {(['all', 'active', 'inactive'] as const).map((st) => (
              <Button
                key={st}
                size="sm"
                variant={statusFilter === st ? 'secondary' : 'outline'}
                onClick={() => setStatusFilter(st)}
                className="capitalize"
              >
                {st}
              </Button>
            ))}
          </div>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={filtered}
        isLoading={isLoading}
        isError={isError}
        errorMessage={error instanceof Error ? error.message : undefined}
        onRetry={() => refetch()}
        emptyTitle="No models match your filter"
        renderMobileCard={(m) => (
          <Card className="p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-14 w-24 overflow-hidden rounded-input border border-border">
                <BikeIllustration photo={m.photo} bodyType={m.body_type} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold truncate">{m.brand} {m.name}</p>
                  <StatusBadge status={m.is_active ? 'Active' : 'Deactivated'} />
                </div>
                <p className="text-xs text-muted-foreground capitalize">
                  {formatModelSpecSubtitle(m)} · {m.warranty_months}m warranty
                </p>
                {!m.is_active && m.deactivation_reason && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Reason: {m.deactivation_reason}
                  </p>
                )}
                <p className="mt-1 text-sm font-semibold">
                  <Money amount={m.default_price} />
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border pt-2">
              <Button variant="outline" size="sm" onClick={() => openEdit(m)}>
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className={m.is_active ? 'text-danger' : ''}
                onClick={() =>
                  setToggleTarget({
                    model: m,
                    action: m.is_active ? 'deactivate' : 'reactivate',
                  })
                }
              >
                {m.is_active ? 'Deactivate' : 'Reactivate'}
              </Button>
            </div>
          </Card>
        )}
      />

      {/* Create / Edit Dialog */}
      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          if (!open) setFormServerError(null);
          setFormOpen(open);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingModel ? 'Edit Model' : 'New Motorcycle Model'}</DialogTitle>
            <DialogDescription>
              Configure model specifications, default list price, and warranty duration.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            {formServerError && (
              <div
                role="alert"
                className="rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs font-medium text-danger"
              >
                {formServerError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="m-brand">Brand</Label>
                <Input
                  id="m-brand"
                  aria-invalid={Boolean(form.formState.errors.brand)}
                  {...form.register('brand')}
                  placeholder="Veloce"
                />
                {form.formState.errors.brand && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.brand.message}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="m-name">Model Name</Label>
                <Input
                  id="m-name"
                  aria-invalid={Boolean(form.formState.errors.name)}
                  {...form.register('name')}
                  placeholder="Apex 250R"
                />
                {form.formState.errors.name && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.name.message}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="m-cc">Engine (cc)</Label>
                <Input
                  id="m-cc"
                  type="number"
                  aria-invalid={Boolean(form.formState.errors.engine_cc)}
                  {...form.register('engine_cc')}
                />
                {form.formState.errors.engine_cc && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.engine_cc.message}
                  </p>
                )}
              </div>
              {!isSupabaseModels && (
                <div className="space-y-1.5">
                  <Label htmlFor="m-body">Body Type</Label>
                  <Select
                    value={form.watch('body_type')}
                    onValueChange={(val) => form.setValue('body_type', val as BikeBodyType)}
                  >
                    <SelectTrigger id="m-body">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(['sport', 'naked', 'adventure', 'cruiser', 'commuter'] as const).map(
                        (bt) => (
                          <SelectItem key={bt} value={bt} className="capitalize">
                            {bt}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="m-price">Default List Price (ETB)</Label>
                <Input
                  id="m-price"
                  type="number"
                  step="100"
                  aria-invalid={Boolean(form.formState.errors.default_price_major)}
                  {...form.register('default_price_major')}
                />
                {form.formState.errors.default_price_major && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.default_price_major.message}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="m-warranty">Warranty (Months)</Label>
                <Input
                  id="m-warranty"
                  type="number"
                  aria-invalid={Boolean(form.formState.errors.warranty_months)}
                  {...form.register('warranty_months')}
                />
                {form.formState.errors.warranty_months && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.warranty_months.message}
                  </p>
                )}
              </div>
            </div>

            {!isSupabaseModels && (
              <div className="space-y-1.5">
                <Label htmlFor="m-preview-color">Catalog Preview Color</Label>
                <Select
                  value={form.watch('color_preview')}
                  onValueChange={(val) => form.setValue('color_preview', val)}
                >
                  <SelectTrigger id="m-preview-color">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[
                      'Ember Orange',
                      'Matte Graphite',
                      'Crimson Red',
                      'Pearl White',
                      'Midnight Blue',
                      'Forest Green',
                      'Desert Sand',
                      'Silver Metallic',
                    ].map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>Model Photo (Optional)</Label>
                {isSupabaseModels && editingModel?.photo && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="text-danger hover:text-danger"
                    disabled={photoBusy}
                    onClick={async () => {
                      if (!editingModel) return;
                      setPhotoBusy(true);
                      try {
                        await supabasePhotosService.clearModelPhoto(editingModel.id);
                        setEditingModel({ ...editingModel, photo: '' });
                        qc.invalidateQueries({ queryKey: ['models'] });
                        qc.invalidateQueries({ queryKey: ['inventory-lookups'] });
                        qc.invalidateQueries({ queryKey: ['motorcycles'] });
                        qc.invalidateQueries({ queryKey: ['motorcycle'] });
                        toast.success('Model photo removed.');
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : 'Unable to remove photo.');
                      } finally {
                        setPhotoBusy(false);
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove Photo
                  </Button>
                )}
              </div>
              <div className="overflow-hidden rounded-input border border-border h-32">
                <BikeIllustration
                  photo={selectedPhotos[0]?.previewUrl ?? editingModel?.photo}
                  bodyType={form.watch('body_type')}
                  color={form.watch('color_preview')}
                />
              </div>
              {isSupabaseModels && (
                <PhotoPicker
                  items={selectedPhotos}
                  onChange={setSelectedPhotos}
                  maxFiles={1}
                  disabled={photoBusy || createModel.isPending || updateModel.isPending}
                  label={editingModel?.photo ? 'Replace Photo (Optional)' : 'Upload Photo (Optional)'}
                  helperText="Single JPG, PNG, or WebP (max 5 MB). Used as fallback photo for bikes of this model."
                />
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={photoBusy}
                onClick={() => setFormOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={photoBusy || createModel.isPending || updateModel.isPending}
              >
                {photoBusy ? 'Uploading Photo...' : editingModel ? 'Save Changes' : 'Create Model'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deactivate / Reactivate Reason Dialog */}
      <ReasonDialog
        open={Boolean(toggleTarget)}
        onOpenChange={(open) => !open && setToggleTarget(null)}
        title={
          toggleTarget?.action === 'deactivate'
            ? `Deactivate ${toggleTarget.model.brand} ${toggleTarget.model.name}`
            : `Reactivate ${toggleTarget?.model.brand ?? ''} ${toggleTarget?.model.name ?? ''}`
        }
        description={
          toggleTarget?.action === 'deactivate'
            ? 'Deactivated models remain on existing bikes and sales but cannot be selected for new purchases.'
            : 'Reactivating makes this model selectable for new inventory and purchase orders.'
        }
        confirmLabel={
          toggleTarget?.action === 'deactivate' ? 'Deactivate Model' : 'Reactivate Model'
        }
        confirmVariant={toggleTarget?.action === 'deactivate' ? 'destructive' : 'default'}
        reasonRequired={toggleTarget?.action === 'deactivate' || !isSupabaseModels}
        isLoading={deactivateModel.isPending || reactivateModel.isPending}
        onConfirm={async (reason) => {
          if (!toggleTarget) return;
          if (toggleTarget.action === 'deactivate') {
            await deactivateModel.mutateAsync({ id: toggleTarget.model.id, reason });
          } else {
            await reactivateModel.mutateAsync({
              id: toggleTarget.model.id,
              reason: reason || undefined,
            });
          }
          setToggleTarget(null);
        }}
      />
      <Badge variant="outline" className="hidden" />
    </div>
  );
}

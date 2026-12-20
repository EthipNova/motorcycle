import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Info, Save } from 'lucide-react';
import { toast } from 'sonner';
import { appConfig } from '@/config/app';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { MAX_BIKE_PHOTOS } from '@/lib/imageUpload';
import { majorToMinor, minorToMajor } from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import { supabasePhotosService } from '@/services/supabase/photosService';
import { useInventoryLookups, useMotorcycleMutations } from './hooks';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, PageSkeleton } from '@/components/common/StateViews';
import { PhotoPicker, type SelectedPhotoItem } from '@/components/forms/PhotoPicker';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const optionalMoneyField = z.preprocess((val) => {
  if (val === '' || val === null || val === undefined) return undefined;
  const num = Number(val);
  return Number.isNaN(num) ? val : num;
}, z.number().nonnegative('Amount must be zero or greater').optional());

const createBikeSchema = z.object({
  model_id: z.string().min(1, 'Select a model'),
  supplier_id: z.string().optional(),
  po_id: z.string().optional(),
  vin: z.string().min(6, 'Unique VIN must be at least 6 characters'),
  engine_no: z.string().min(4, 'Engine number is required'),
  color: z.string().min(2, 'Color is required'),
  year: z.coerce.number().int().min(2020).max(2030),
  cost_major: optionalMoneyField,
  list_price_major: optionalMoneyField,
  status: z.enum(['Ordered', 'In Transit', 'In Stock']),
  location: z.string().min(2, 'Location is required'),
  condition_note: z.string().optional(),
  show_on_website: z.boolean(),
});

type CreateBikeValues = z.infer<typeof createBikeSchema>;

export default function InventoryNewPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const isSupabaseInventory = appConfig.dataSources.inventory === 'supabase';
  const isStorekeeper = actor.role === 'storekeeper';
  const canSeePrices = permissions.canViewPrices(actor.role);
  const canSeeCost = permissions.canViewInventoryCost(actor.role);
  const canToggleWeb = permissions.canToggleWebsite(actor.role);

  const [selectedPhotos, setSelectedPhotos] = useState<SelectedPhotoItem[]>([]);
  const [uploadProgress, setUploadProgress] = useState<Record<string, 'uploading' | 'done' | 'error'>>({});
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);

  const {
    data: lookups,
    isLoading: lookupsLoading,
    isError: lookupsError,
    error: lookupsErrObj,
    refetch: refetchLookups,
  } = useInventoryLookups();

  const { createBike } = useMotorcycleMutations();

  const models = lookups?.models ?? [];
  const suppliers = lookups?.suppliers ?? [];
  const pos = lookups?.purchaseOrders ?? [];
  const poLines = lookups?.poLines ?? [];
  const activeModels = models.filter((m) => m.is_active);

  const form = useForm<CreateBikeValues>({
    resolver: zodResolver(createBikeSchema),
    defaultValues: {
      model_id: '',
      supplier_id: 'none',
      po_id: 'none',
      vin: '',
      engine_no: '',
      color: 'Ember Orange',
      year: new Date().getFullYear(),
      cost_major: undefined,
      list_price_major: undefined,
      status: 'In Stock',
      location: 'Main Showroom',
      condition_note: '',
      show_on_website: canToggleWeb,
    },
  });

  const selectedModelId = form.watch('model_id');
  const selectedPoId = form.watch('po_id');

  // Auto-fill supplier from PO & line cost / model default price for Owner/Manager only
  useEffect(() => {
    if (isStorekeeper) return;
    if (selectedPoId && selectedPoId !== 'none') {
      const po = pos.find((p) => p.id === selectedPoId);
      if (po?.supplier_id) {
        form.setValue('supplier_id', po.supplier_id);
      }
      if (selectedModelId && canSeeCost) {
        const matchedLine = poLines.find(
          (l) => l.po_id === selectedPoId && l.model_id === selectedModelId,
        );
        if (matchedLine?.unit_cost !== undefined) {
          form.setValue('cost_major', minorToMajor(matchedLine.unit_cost));
        }
      }
    }
  }, [selectedPoId, selectedModelId, pos, poLines, isStorekeeper, canSeeCost, form]);

  useEffect(() => {
    if (!selectedModelId || !canSeePrices) return;
    const found = activeModels.find((m) => m.id === selectedModelId);
    if (found && found.default_price !== undefined) {
      form.setValue('list_price_major', minorToMajor(found.default_price));
    }
  }, [selectedModelId, activeModels, canSeePrices, form]);

  const matchedPoLine =
    selectedPoId && selectedPoId !== 'none' && selectedModelId
      ? poLines.find((l) => l.po_id === selectedPoId && l.model_id === selectedModelId)
      : undefined;

  const onSubmit = form.handleSubmit(async (values) => {
    if (isStorekeeper && (!values.po_id || values.po_id === 'none')) {
      form.setError('po_id', {
        type: 'manual',
        message: 'Storekeeper must select a Purchase Order.',
      });
      return;
    }

    try {
      const created = await createBike.mutateAsync({
        model_id: values.model_id,
        supplier_id:
          isStorekeeper || !values.supplier_id || values.supplier_id === 'none'
            ? undefined
            : values.supplier_id,
        po_id: !values.po_id || values.po_id === 'none' ? undefined : values.po_id,
        vin: values.vin.trim().toUpperCase(),
        engine_no: values.engine_no.trim().toUpperCase(),
        color: values.color,
        year: values.year,
        // Storekeeper never sends cost or list_price
        cost:
          !isStorekeeper && canSeeCost && values.cost_major !== undefined
            ? majorToMinor(values.cost_major)
            : undefined,
        list_price:
          !isStorekeeper && canSeePrices && values.list_price_major !== undefined
            ? majorToMinor(values.list_price_major)
            : undefined,
        status: values.status,
        location: values.location,
        condition_note: values.condition_note,
        show_on_website: canToggleWeb ? values.show_on_website : false,
      });

      if (isSupabaseInventory && selectedPhotos.length > 0) {
        setIsUploadingPhotos(true);
        const failedNames: string[] = [];
        for (const item of selectedPhotos) {
          setUploadProgress((prev) => ({ ...prev, [item.id]: 'uploading' }));
          try {
            await supabasePhotosService.uploadAndRegisterBikePhoto(created.id, item.file);
            setUploadProgress((prev) => ({ ...prev, [item.id]: 'done' }));
          } catch (uploadErr) {
            setUploadProgress((prev) => ({ ...prev, [item.id]: 'error' }));
            failedNames.push(
              `${item.file.name} (${uploadErr instanceof Error ? uploadErr.message : 'failed'})`,
            );
          }
        }
        setIsUploadingPhotos(false);
        qc.invalidateQueries({ queryKey: ['inventory-photos', created.id] });
        qc.invalidateQueries({ queryKey: ['inventory-photo-covers'] });
        qc.invalidateQueries({ queryKey: ['motorcycles'] });
        if (failedNames.length > 0) {
          toast.warning(
            `Motorcycle saved, but ${failedNames.length} photo(s) failed to upload: ${failedNames.join('; ')}. You can add them on the bike detail page.`,
          );
        }
        selectedPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      }

      navigate(`/portal/inventory/${created.id}`);
    } catch (err) {
      if (err instanceof ServiceError && err.field === 'vin') {
        form.setError('vin', { type: 'server', message: err.message });
      }
    }
  });

  if (lookupsLoading) return <PageSkeleton rows={5} />;
  if (lookupsError) {
    return (
      <ErrorState
        message={
          lookupsErrObj instanceof Error
            ? lookupsErrObj.message
            : 'Failed to load inventory form options.'
        }
        onRetry={() => refetchLookups()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Add / Receive Motorcycle"
        description="Register an individual physical motorcycle by unique VIN."
        actions={
          <Button asChild variant="outline">
            <Link to="/portal/inventory">
              <ArrowLeft className="h-4 w-4" />
              Back to Inventory
            </Link>
          </Button>
        }
      />

      {isStorekeeper && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-input border border-info/30 bg-info/5 px-4 py-3 text-sm text-foreground"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
          <p>
            Storekeeper requirement: you must select a <strong>Purchase Order</strong>. Cost is
            automatically taken from the matching PO line and list price defaults from the selected
            model.
          </p>
        </div>
      )}

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={onSubmit} className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="inv-model">Model *</Label>
                <Select
                  value={form.watch('model_id')}
                  onValueChange={(v) => {
                    form.setValue('model_id', v);
                    form.clearErrors('model_id');
                  }}
                >
                  <SelectTrigger id="inv-model" aria-invalid={Boolean(form.formState.errors.model_id)}>
                    <SelectValue placeholder="Choose model..." />
                  </SelectTrigger>
                  <SelectContent>
                    {activeModels.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.brand} {m.name} ({m.engine_cc}cc)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {form.formState.errors.model_id && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.model_id.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="vin">Unique VIN *</Label>
                <Input
                  id="vin"
                  aria-invalid={Boolean(form.formState.errors.vin)}
                  {...form.register('vin')}
                  placeholder="ORNX26VLC250099"
                  className="font-mono uppercase"
                />
                {form.formState.errors.vin && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.vin.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="engine_no">Engine Number *</Label>
                <Input
                  id="engine_no"
                  aria-invalid={Boolean(form.formState.errors.engine_no)}
                  {...form.register('engine_no')}
                  placeholder="ENG-VLC-1099"
                  className="font-mono uppercase"
                />
                {form.formState.errors.engine_no && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.engine_no.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="inv-color">Color *</Label>
                <Select
                  value={form.watch('color')}
                  onValueChange={(v) => form.setValue('color', v)}
                >
                  <SelectTrigger id="inv-color">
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

              <div className="space-y-1.5">
                <Label htmlFor="year">Model Year *</Label>
                <Input id="year" type="number" {...form.register('year')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="inv-status">Initial Status *</Label>
                <Select
                  value={form.watch('status')}
                  onValueChange={(v) =>
                    form.setValue('status', v as 'Ordered' | 'In Transit' | 'In Stock')
                  }
                >
                  <SelectTrigger id="inv-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Ordered">Ordered</SelectItem>
                    <SelectItem value="In Transit">In Transit</SelectItem>
                    <SelectItem value="In Stock">In Stock</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="location">Location *</Label>
                <Input id="location" {...form.register('location')} placeholder="Main Showroom" />
                {form.formState.errors.location && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.location.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="inv-po">
                  {isStorekeeper ? 'Purchase Order *' : 'Purchase Order (Optional)'}
                </Label>
                <Select
                  value={form.watch('po_id') ?? 'none'}
                  onValueChange={(v) => {
                    form.setValue('po_id', v);
                    form.clearErrors('po_id');
                  }}
                >
                  <SelectTrigger id="inv-po" aria-invalid={Boolean(form.formState.errors.po_id)}>
                    <SelectValue placeholder="Select PO" />
                  </SelectTrigger>
                  <SelectContent>
                    {!isStorekeeper && <SelectItem value="none">Standalone Unit</SelectItem>}
                    {isStorekeeper && <SelectItem value="none">Select a Purchase Order...</SelectItem>}
                    {pos.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.po_number}
                        {p.supplier_name ? ` (${p.supplier_name})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {matchedPoLine && (
                  <p className="text-xs text-muted-foreground">
                    PO line progress: {matchedPoLine.registered} of {matchedPoLine.quantity} registered
                  </p>
                )}
                {form.formState.errors.po_id && (
                  <p role="alert" className="text-xs text-danger">
                    {form.formState.errors.po_id.message}
                  </p>
                )}
              </div>

              {canSeePrices && !isStorekeeper && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="inv-supplier">Supplier (Optional)</Label>
                    <Select
                      value={form.watch('supplier_id') ?? 'none'}
                      onValueChange={(v) => form.setValue('supplier_id', v)}
                    >
                      <SelectTrigger id="inv-supplier">
                        <SelectValue placeholder="Select supplier" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        {suppliers.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="list_price_major">List Price (ETB, Optional)</Label>
                    <Input
                      id="list_price_major"
                      type="number"
                      step="100"
                      placeholder="Defaults from model"
                      {...form.register('list_price_major')}
                    />
                  </div>
                </>
              )}

              {canSeeCost && !isStorekeeper && (
                <div className="space-y-1.5">
                  <Label htmlFor="cost_major">Unit Cost (ETB)</Label>
                  <Input
                    id="cost_major"
                    type="number"
                    step="100"
                    placeholder="Defaults from PO line"
                    {...form.register('cost_major')}
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="condition_note">Condition / Inspection Notes</Label>
              <Textarea
                id="condition_note"
                rows={3}
                {...form.register('condition_note')}
                placeholder="Crate inspection, mileage, accessories, battery status..."
              />
            </div>

            {canToggleWeb && (
              <div className="flex items-center justify-between rounded-input border border-border bg-slate-50 p-4">
                <div>
                  <p className="text-sm font-medium">Show on Public Website</p>
                  <p className="text-xs text-muted-foreground">
                    Visible on public showroom when status is In Stock or Reserved.
                  </p>
                </div>
                <Switch
                  checked={form.watch('show_on_website')}
                  onCheckedChange={(checked) => form.setValue('show_on_website', checked)}
                />
              </div>
            )}

            {isSupabaseInventory && (
              <PhotoPicker
                items={selectedPhotos}
                onChange={setSelectedPhotos}
                maxFiles={MAX_BIKE_PHOTOS}
                disabled={createBike.isPending || isUploadingPhotos}
                progressMap={uploadProgress}
                label="Motorcycle Photos (Optional)"
              />
            )}

            <div className="flex justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={createBike.isPending || isUploadingPhotos}
                onClick={() => navigate('/portal/inventory')}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createBike.isPending || isUploadingPhotos}>
                <Save className="h-4 w-4" />
                {isUploadingPhotos
                  ? 'Uploading Photos...'
                  : createBike.isPending
                    ? 'Saving...'
                    : 'Save Motorcycle'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Save } from 'lucide-react';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { majorToMinor, minorToMajor } from '@/lib/format';
import type { Model } from '@/types';
import { useModels, useMotorcycleMutations } from './hooks';
import { useQuery } from '@tanstack/react-query';
import { services } from '@/services';
import { PageHeader } from '@/components/common/PageHeader';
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

const createBikeSchema = z.object({
  model_id: z.string().min(1, 'Select a model'),
  supplier_id: z.string().optional(),
  po_id: z.string().optional(),
  vin: z.string().min(6, 'Unique VIN must be at least 6 characters'),
  engine_no: z.string().min(4, 'Engine number is required'),
  color: z.string().min(2, 'Color is required'),
  year: z.coerce.number().int().min(2020).max(2030),
  cost_major: z.coerce.number().nonnegative().optional(),
  list_price_major: z.coerce.number().positive().optional(),
  status: z.enum(['Ordered', 'In Transit', 'In Stock']),
  location: z.string().min(2, 'Location is required'),
  condition_note: z.string().optional(),
  show_on_website: z.boolean(),
});

type CreateBikeValues = z.infer<typeof createBikeSchema>;

export default function InventoryNewPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();

  const canSeePrices = permissions.canViewPrices(actor.role);
  const canSeeCost = permissions.canViewCost(actor.role);
  const canToggleWeb = permissions.canToggleWebsite(actor.role);

  const { data: models = [] } = useModels();
  const { createBike } = useMotorcycleMutations();

  const { data: suppliers = [] } = useQuery({
    queryKey: ['suppliers', actor.id],
    queryFn: () => services.purchasing.listSuppliers(actor),
    enabled: canSeePrices,
  });

  const { data: pos = [] } = useQuery({
    queryKey: ['purchase-orders', actor.id],
    queryFn: () => services.purchasing.listPOs(actor),
    enabled: canSeePrices,
  });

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
      cost_major: 350000,
      list_price_major: 450000,
      status: 'In Stock',
      location: 'Main Showroom',
      condition_note: '',
      show_on_website: true,
    },
  });

  const selectedModelId = form.watch('model_id');
  useEffect(() => {
    if (!selectedModelId || !canSeePrices) return;
    const found = activeModels.find((m) => m.id === selectedModelId) as Model | undefined;
    if (found && found.default_price) {
      form.setValue('list_price_major', minorToMajor(found.default_price));
      if (canSeeCost) {
        form.setValue('cost_major', Math.round(minorToMajor(found.default_price) * 0.78));
      }
    }
  }, [selectedModelId, activeModels, canSeePrices, canSeeCost, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    const created = await createBike.mutateAsync({
      model_id: values.model_id,
      supplier_id: values.supplier_id === 'none' ? undefined : values.supplier_id,
      po_id: values.po_id === 'none' ? undefined : values.po_id,
      vin: values.vin.trim().toUpperCase(),
      engine_no: values.engine_no.trim().toUpperCase(),
      color: values.color,
      year: values.year,
      cost: canSeeCost && values.cost_major !== undefined ? majorToMinor(values.cost_major) : undefined,
      list_price:
        canSeePrices && values.list_price_major !== undefined
          ? majorToMinor(values.list_price_major)
          : undefined,
      status: values.status,
      location: values.location,
      condition_note: values.condition_note,
      show_on_website: canToggleWeb ? values.show_on_website : false,
    });
    navigate(`/portal/inventory/${created.id}`);
  });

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

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={onSubmit} className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="inv-model">Model *</Label>
                <Select
                  value={form.watch('model_id')}
                  onValueChange={(v) => form.setValue('model_id', v)}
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
                  <p role="alert" className="text-xs text-danger">{form.formState.errors.model_id.message}</p>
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
                  <p role="alert" className="text-xs text-danger">{form.formState.errors.vin.message}</p>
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
                  <p role="alert" className="text-xs text-danger">{form.formState.errors.engine_no.message}</p>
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
              </div>

              {canSeePrices && (
                <>
                  <div className="space-y-1.5">
                    <Label>Supplier (Optional)</Label>
                    <Select
                      value={form.watch('supplier_id') ?? 'none'}
                      onValueChange={(v) => form.setValue('supplier_id', v)}
                    >
                      <SelectTrigger>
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
                    <Label>Purchase Order (Optional)</Label>
                    <Select
                      value={form.watch('po_id') ?? 'none'}
                      onValueChange={(v) => form.setValue('po_id', v)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select PO" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Standalone Unit</SelectItem>
                        {pos
                          .filter((p) => p.status !== 'Cancelled')
                          .map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.po_number} ({p.supplier_name})
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="list_price_major">List Price (ETB) *</Label>
                    <Input
                      id="list_price_major"
                      type="number"
                      step="100"
                      {...form.register('list_price_major')}
                    />
                  </div>
                </>
              )}

              {canSeeCost && (
                <div className="space-y-1.5">
                  <Label htmlFor="cost_major">Unit Cost (ETB) *</Label>
                  <Input
                    id="cost_major"
                    type="number"
                    step="100"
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

            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" onClick={() => navigate('/portal/inventory')}>
                Cancel
              </Button>
              <Button type="submit" disabled={createBike.isPending}>
                <Save className="h-4 w-4" />
                {createBike.isPending ? 'Saving...' : 'Save Motorcycle'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

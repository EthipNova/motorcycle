import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { appConfig } from '@/config/app';
import { MAX_BIKE_PHOTOS } from '@/lib/imageUpload';
import { ServiceError } from '@/services/mock/store';
import {
  supabasePhotosService,
  type InventoryPhotoDTO,
} from '@/services/supabase/photosService';
import ForbiddenPage from '@/features/auth/ForbiddenPage';
import {
  ArrowLeft,
  ArrowRightLeft,
  Edit,
  FileText,
  Globe,
  ImagePlus,
  MapPin,
  Paperclip,
  ShoppingBag,
  Trash2,
  Wrench,
} from 'lucide-react';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate, formatFileSize, minorToMajor, majorToMinor } from '@/lib/format';
import { getStatusTransitionOptions } from '@/services/mock/rules/lifecycle';
import type { Attachment, MotorcycleStatus } from '@/types';
import { useMotorcycleDetail, useMotorcycleMutations } from './hooks';
import { BikeIllustration } from '@/components/common/BikeIllustration';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { ErrorState, PageSkeleton } from '@/components/common/StateViews';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Timeline } from '@/components/data-display/Timeline';
import { PhotoPicker, type SelectedPhotoItem } from '@/components/forms/PhotoPicker';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export default function BikeDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const actor = usePortalUser();
  const qc = useQueryClient();
  const isSupabaseInventory = appConfig.dataSources.inventory === 'supabase';

  const { data, isLoading, isError, error, refetch } = useMotorcycleDetail(id);
  const { updateBike, changeStatus, addAttachment } = useMotorcycleMutations();
  const photosQuery = useQuery({
    queryKey: ['inventory-photos', id],
    queryFn: () => supabasePhotosService.listBikePhotos(id!),
    enabled: Boolean(id) && isSupabaseInventory,
  });

  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [addPhotosOpen, setAddPhotosOpen] = useState(false);
  const [pendingPhotos, setPendingPhotos] = useState<SelectedPhotoItem[]>([]);
  const [photoProgress, setPhotoProgress] = useState<Record<string, 'uploading' | 'done' | 'error'>>({});
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [removePhotoTarget, setRemovePhotoTarget] = useState<InventoryPhotoDTO | null>(null);
  const [removingPhoto, setRemovingPhoto] = useState(false);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [targetStatus, setTargetStatus] = useState<MotorcycleStatus | ''>('');
  const [statusNote, setStatusNote] = useState('');

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editVinError, setEditVinError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    vin: '',
    engine_no: '',
    color: '',
    year: 2026,
    location: '',
    arrived_on: '',
    condition_note: '',
    list_price_major: 0,
    cost_major: 0,
  });

  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [newLocation, setNewLocation] = useState('');

  const [inspectModalOpen, setInspectModalOpen] = useState(false);
  const [inspectNote, setInspectNote] = useState('');

  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docName, setDocName] = useState('');
  const [docCategory, setDocCategory] = useState<Attachment['category']>('inspection');

  if (isLoading) return <PageSkeleton rows={5} />;
  if (error instanceof ServiceError && error.status === 403) {
    return <ForbiddenPage />;
  }
  if (isError) {
    return (
      <ErrorState
        title="Unable to load motorcycle"
        message={
          error instanceof Error
            ? error.message
            : 'Unable to load this motorcycle record right now.'
        }
        onRetry={() => refetch()}
      />
    );
  }
  if (!data) {
    return (
      <ErrorState
        title="Motorcycle not found"
        message="Unable to load this motorcycle record or your role lacks access."
        onRetry={() => refetch()}
      />
    );
  }

  const { bike, events, model } = data;
  const isStorekeeper = actor.role === 'storekeeper';
  const canEdit = permissions.canEditInventory(actor.role);
  const canEditPrice = permissions.canEditBikePrice(actor.role);
  const canSeePrices = permissions.canViewPrices(actor.role);
  const canSeeCost = permissions.canViewInventoryCost(actor.role);
  const canToggleWeb = permissions.canToggleWebsite(actor.role);
  const canCreateSale = permissions.canCreateSale(actor.role);

  const supabasePhotos = photosQuery.data ?? [];
  const remainingPhotoSlots = Math.max(0, MAX_BIKE_PHOTOS - supabasePhotos.length);
  const safeSelectedIdx =
    isSupabaseInventory && supabasePhotos.length > 0
      ? Math.min(selectedPhotoIdx, supabasePhotos.length - 1)
      : selectedPhotoIdx;
  const activeSupabasePhoto =
    isSupabaseInventory && supabasePhotos.length > 0
      ? supabasePhotos[safeSelectedIdx]
      : null;
  const heroPhotoToken = activeSupabasePhoto
    ? activeSupabasePhoto.public_url
    : bike.photos[safeSelectedIdx] ?? (model.photo || bike.photos[0]);

  const handleUploadMorePhotos = async () => {
    if (!id || pendingPhotos.length === 0) return;
    setUploadingPhotos(true);
    let successCount = 0;
    const failed: string[] = [];
    for (const item of pendingPhotos) {
      setPhotoProgress((prev) => ({ ...prev, [item.id]: 'uploading' }));
      try {
        await supabasePhotosService.uploadAndRegisterBikePhoto(id, item.file);
        setPhotoProgress((prev) => ({ ...prev, [item.id]: 'done' }));
        successCount += 1;
      } catch (err) {
        setPhotoProgress((prev) => ({ ...prev, [item.id]: 'error' }));
        failed.push(`${item.file.name} (${err instanceof Error ? err.message : 'failed'})`);
      }
    }
    setUploadingPhotos(false);
    qc.invalidateQueries({ queryKey: ['inventory-photos', id] });
    qc.invalidateQueries({ queryKey: ['inventory-photo-covers'] });
    qc.invalidateQueries({ queryKey: ['motorcycle', id] });
    qc.invalidateQueries({ queryKey: ['motorcycles'] });

    if (failed.length > 0) {
      toast.warning(`Uploaded ${successCount}, failed ${failed.length}: ${failed.join('; ')}`);
    } else {
      toast.success(`${successCount} photo(s) uploaded.`);
      pendingPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setPendingPhotos([]);
      setPhotoProgress({});
      setAddPhotosOpen(false);
    }
  };

  const transitionOptions = getStatusTransitionOptions(
    bike.status,
    isSupabaseInventory ? 'supabase' : 'mock',
  );

  const openEditModal = () => {
    setEditVinError(null);
    setEditForm({
      vin: bike.vin,
      engine_no: bike.engine_no,
      color: bike.color,
      year: bike.year,
      location: bike.location,
      arrived_on: bike.arrived_on ?? '',
      condition_note: bike.condition_note ?? '',
      list_price_major:
        'list_price' in bike && bike.list_price !== undefined ? minorToMajor(bike.list_price) : 0,
      cost_major: 'cost' in bike && bike.cost !== undefined ? minorToMajor(bike.cost) : 0,
    });
    setEditModalOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditVinError(null);

    const patch: Parameters<typeof updateBike.mutateAsync>[0]['patch'] = {};
    const nextEngineNo = editForm.engine_no.trim().toUpperCase();
    const nextColor = editForm.color.trim();
    const nextLocation = editForm.location.trim();
    const nextCondition = editForm.condition_note.trim();

    if (nextEngineNo !== bike.engine_no) patch.engine_no = nextEngineNo;
    if (nextColor !== bike.color) patch.color = nextColor;
    if (editForm.year !== bike.year) patch.year = editForm.year;
    if (nextLocation !== bike.location) patch.location = nextLocation;
    if (nextCondition !== (bike.condition_note ?? '')) {
      patch.condition_note = nextCondition;
    }

    if (!isStorekeeper) {
      const nextVin = editForm.vin.trim().toUpperCase();
      if (nextVin !== bike.vin) patch.vin = nextVin;
      if (editForm.arrived_on !== (bike.arrived_on ?? '')) {
        patch.arrived_on = editForm.arrived_on;
      }
      if (canEditPrice) {
        const currentPrice =
          'list_price' in bike && bike.list_price !== undefined ? bike.list_price : undefined;
        const nextPriceMinor = majorToMinor(editForm.list_price_major);
        if (nextPriceMinor !== currentPrice) patch.list_price = nextPriceMinor;
      }
      if (canSeeCost) {
        const currentCost = 'cost' in bike && bike.cost !== undefined ? bike.cost : undefined;
        const nextCostMinor = majorToMinor(editForm.cost_major);
        if (nextCostMinor !== currentCost) patch.cost = nextCostMinor;
      }
    }

    if (Object.keys(patch).length === 0) {
      setEditModalOpen(false);
      return;
    }

    try {
      await updateBike.mutateAsync({ id: bike.id, patch });
      setEditModalOpen(false);
    } catch (err) {
      if (err instanceof ServiceError && err.field === 'vin') {
        setEditVinError(err.message);
      }
    }
  };

  const handleStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetStatus) return;
    await changeStatus.mutateAsync({
      id: bike.id,
      toStatus: targetStatus,
      note: statusNote,
    });
    setStatusModalOpen(false);
    setTargetStatus('');
    setStatusNote('');
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const result = String(reader.result);
      await updateBike.mutateAsync({
        id: bike.id,
        patch: { photos: [result, ...bike.photos] },
      });
    };
    reader.readAsDataURL(file);
  };

  const linkedSaleId = bike.completed_sale_id ?? bike.open_sale_id;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link to="/portal/inventory">
            <ArrowLeft className="h-4 w-4" />
            Inventory
          </Link>
        </Button>
      </div>

      <PageHeader
        title={`${bike.brand} ${bike.model_name}`}
        description={`VIN: ${bike.vin} · Engine: ${bike.engine_no}`}
        badge={<StatusBadge status={bike.status} pulseOnce />}
        actions={
          <>
            {linkedSaleId && permissions.canRecordPayment(actor.role) && (
              <Button asChild variant="outline">
                <Link to={`/portal/sales/${linkedSaleId}`}>View Linked Sale</Link>
              </Button>
            )}
            {canCreateSale && bike.status === 'In Stock' && !bike.open_sale_id && (
              appConfig.dataSources.inventory !== appConfig.dataSources.sales ? (
                <Tooltip delayDuration={120}>
                  <TooltipTrigger asChild>
                    <span tabIndex={0} className="inline-flex cursor-not-allowed">
                      <Button disabled>
                        <ShoppingBag className="h-4 w-4" />
                        Start Sale
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>Sales is not connected to the database yet</TooltipContent>
                </Tooltip>
              ) : (
                <Button onClick={() => navigate(`/portal/sales/new?bikeId=${bike.id}`)}>
                  <ShoppingBag className="h-4 w-4" />
                  Start Sale
                </Button>
              )
            )}
            {canEdit && (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setNewLocation(bike.location);
                    setLocationModalOpen(true);
                  }}
                >
                  <MapPin className="h-4 w-4" />
                  Location
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setInspectNote(bike.condition_note ?? '');
                    setInspectModalOpen(true);
                  }}
                >
                  <Wrench className="h-4 w-4" />
                  Inspect
                </Button>
                <Button variant="outline" onClick={openEditModal}>
                  <Edit className="h-4 w-4" />
                  Edit
                </Button>
                <Button variant="secondary" onClick={() => setStatusModalOpen(true)}>
                  <ArrowRightLeft className="h-4 w-4" />
                  Change Status
                </Button>
              </>
            )}
          </>
        }
      />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="history">History ({events.length})</TabsTrigger>
          <TabsTrigger value="documents">Documents ({bike.attachments.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Gallery */}
            <Card className="lg:col-span-5 overflow-hidden">
              <button
                type="button"
                className="relative block aspect-[16/10] w-full overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember"
                onClick={() => {
                  if (activeSupabasePhoto) {
                    setLightboxUrl(activeSupabasePhoto.public_url);
                  }
                }}
                aria-label={activeSupabasePhoto ? 'Open photo preview' : 'Motorcycle preview'}
              >
                <BikeIllustration
                  photo={heroPhotoToken}
                  bodyType={bike.body_type}
                  color={bike.color}
                  alt={`${bike.brand} ${bike.model_name}`}
                />
                {activeSupabasePhoto?.is_cover && (
                  <span className="absolute left-2 top-2 rounded bg-graphite-900/80 px-2 py-0.5 text-[10px] font-semibold uppercase text-white">
                    Cover
                  </span>
                )}
              </button>

              {isSupabaseInventory ? (
                <div className="space-y-3 border-t border-border p-3">
                  {supabasePhotos.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {supabasePhotos.map((p, idx) => (
                        <div key={p.id} className="group relative">
                          <button
                            type="button"
                            onClick={() => setSelectedPhotoIdx(idx)}
                            className={`h-14 w-20 overflow-hidden rounded-input border-2 transition ${
                              safeSelectedIdx === idx ? 'border-ember' : 'border-border'
                            }`}
                          >
                            <img
                              src={p.public_url}
                              alt={p.file_name}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              aria-label={`Remove ${p.file_name}`}
                              onClick={() => setRemovePhotoTarget(p)}
                              className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-graphite-900 text-white shadow hover:bg-danger"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      {model.photo
                        ? 'Showing model photo fallback. No bike-specific photos uploaded yet.'
                        : 'No photos uploaded for this motorcycle yet.'}
                    </p>
                  )}
                  {canEdit && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-muted-foreground">
                        {supabasePhotos.length} / {MAX_BIKE_PHOTOS} photos
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={remainingPhotoSlots === 0}
                        onClick={() => {
                          pendingPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
                          setPendingPhotos([]);
                          setPhotoProgress({});
                          setAddPhotosOpen(true);
                        }}
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        Add Photos
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 border-t border-border p-3">
                  {bike.photos.map((p, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedPhotoIdx(idx)}
                      className={`h-14 w-20 overflow-hidden rounded-input border-2 transition ${
                        safeSelectedIdx === idx ? 'border-ember' : 'border-border'
                      }`}
                    >
                      <BikeIllustration photo={p} bodyType={bike.body_type} color={bike.color} />
                    </button>
                  ))}
                </div>
              )}
            </Card>

            {/* Specs & Financials */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Unit Specifications & Valuation</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs font-semibold uppercase text-muted-foreground">VIN</dt>
                    <dd className="mt-0.5 font-mono font-semibold">{bike.vin}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase text-muted-foreground">Engine No.</dt>
                    <dd className="mt-0.5 font-mono">{bike.engine_no}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase text-muted-foreground">Engine</dt>
                    <dd className="mt-0.5">{bike.engine_cc} cc ({bike.body_type})</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase text-muted-foreground">Color / Year</dt>
                    <dd className="mt-0.5">{bike.color} · {bike.year}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase text-muted-foreground">Location</dt>
                    <dd className="mt-0.5 font-medium">{bike.location}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase text-muted-foreground">Arrived On</dt>
                    <dd className="mt-0.5">{formatDate(bike.arrived_on)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase text-muted-foreground">Warranty</dt>
                    <dd className="mt-0.5">{model.warranty_months} months</dd>
                  </div>

                  {canSeePrices && 'list_price' in bike && bike.list_price !== undefined && (
                    <div>
                      <dt className="text-xs font-semibold uppercase text-muted-foreground">List Price</dt>
                      <dd className="mt-0.5 text-base font-bold text-foreground">
                        <Money amount={bike.list_price} />
                      </dd>
                    </div>
                  )}

                  {canSeeCost && 'cost' in bike && bike.cost !== undefined && (
                    <div>
                      <dt className="text-xs font-semibold uppercase text-muted-foreground">Unit Cost</dt>
                      <dd className="mt-0.5 font-semibold text-muted-foreground">
                        <Money amount={bike.cost} />
                      </dd>
                    </div>
                  )}

                  {bike.supplier_name && canSeePrices && (
                    <div>
                      <dt className="text-xs font-semibold uppercase text-muted-foreground">Supplier</dt>
                      <dd className="mt-0.5">{bike.supplier_name}</dd>
                    </div>
                  )}

                  {bike.po_number && (
                    <div>
                      <dt className="text-xs font-semibold uppercase text-muted-foreground">Purchase Order</dt>
                      <dd className="mt-0.5">
                        {permissions.canViewPurchaseOrders(actor.role) && bike.po_id ? (
                          <Link
                            to={`/portal/purchase-orders/${bike.po_id}`}
                            className="font-mono font-medium text-ember hover:underline"
                          >
                            {bike.po_number}
                          </Link>
                        ) : (
                          <span className="font-mono">{bike.po_number}</span>
                        )}
                      </dd>
                    </div>
                  )}
                </dl>

                {bike.condition_note && (
                  <div className="rounded-input border border-border bg-slate-50 p-3 text-sm">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Condition Note</p>
                    <p className="mt-1 text-foreground">{bike.condition_note}</p>
                  </div>
                )}

                {canToggleWeb && (
                  <div className="flex items-center justify-between rounded-input border border-border p-3.5">
                    <div className="flex items-center gap-2.5">
                      <Globe className="h-4 w-4 text-ember" />
                      <div>
                        <p className="text-sm font-medium">Show on Public Website</p>
                        <p className="text-xs text-muted-foreground">
                          Only In Stock or Reserved units appear publicly when enabled.
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={bike.show_on_website}
                      disabled={updateBike.isPending}
                      onCheckedChange={(checked) =>
                        updateBike.mutate({
                          id: bike.id,
                          patch: { show_on_website: checked },
                        })
                      }
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="history">
          <Card>
            <CardHeader>
              <CardTitle>Motorcycle Lifecycle Timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <Timeline events={events} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="documents" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <div>
                <CardTitle>Documents</CardTitle>
                {isSupabaseInventory && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    File uploads are not connected yet
                  </p>
                )}
              </div>
              {canEdit && (
                <div className="flex items-center gap-2">
                  {isSupabaseInventory ? (
                    <Button size="sm" variant="outline" disabled>
                      <Paperclip className="h-3.5 w-3.5" />
                      Add Document
                    </Button>
                  ) : (
                    <>
                      <Label
                        htmlFor="upload-bike-photo"
                        className="cursor-pointer rounded-input border border-border bg-card px-3 py-2 text-xs font-medium normal-case text-foreground hover:bg-muted"
                      >
                        Upload Photo
                      </Label>
                      <input
                        id="upload-bike-photo"
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handlePhotoUpload}
                      />
                      <Button size="sm" variant="outline" onClick={() => setDocModalOpen(true)}>
                        <Paperclip className="h-3.5 w-3.5" />
                        Add Document
                      </Button>
                    </>
                  )}
                </div>
              )}
            </CardHeader>
            <CardContent>
              {bike.attachments.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No documents attached to this unit yet.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {bike.attachments.map((att) => (
                    <li key={att.id} className="flex items-center justify-between py-3 text-sm">
                      <div className="flex items-center gap-3">
                        <FileText className="h-4 w-4 text-ember" />
                        <div>
                          <p className="font-medium">{att.name}</p>
                          <p className="text-xs capitalize text-muted-foreground">
                            {att.category} · {formatFileSize(att.size_bytes)} · {formatDate(att.uploaded_at)}
                          </p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Controlled Status Change Dialog */}
      <Dialog open={statusModalOpen} onOpenChange={setStatusModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Change Motorcycle Status</DialogTitle>
            <DialogDescription>
              Current status: <strong>{bike.status}</strong>. Only valid lifecycle transitions are selectable.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleStatusSubmit} className="space-y-4">
            <div className="space-y-2">
              {transitionOptions.map((opt) => (
                <label
                  key={opt.status}
                  className={`flex items-start gap-3 rounded-input border p-3 text-sm ${
                    opt.allowed
                      ? 'cursor-pointer border-border hover:bg-muted/50'
                      : 'cursor-not-allowed border-border/60 bg-slate-50 opacity-65'
                  } ${targetStatus === opt.status ? 'border-ember bg-ember-tint/40' : ''}`}
                >
                  <input
                    type="radio"
                    name="target-status"
                    disabled={!opt.allowed}
                    checked={targetStatus === opt.status}
                    onChange={() => setTargetStatus(opt.status)}
                    className="mt-1 accent-ember"
                  />
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={opt.status} />
                      {opt.allowed && (
                        <span className="text-xs font-medium text-success">Valid transition</span>
                      )}
                    </div>
                    {!opt.allowed && opt.reason && (
                      <p className="mt-1 text-xs text-muted-foreground">{opt.reason}</p>
                    )}
                  </div>
                </label>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="status-note">Transition Note</Label>
              <Input
                id="status-note"
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="Optional note for history timeline..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStatusModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!targetStatus || changeStatus.isPending}>
                {changeStatus.isPending ? 'Updating...' : 'Apply Status'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Details Modal */}
      <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Motorcycle Details</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {!isStorekeeper && (
                <div className="space-y-1.5">
                  <Label htmlFor="edit-vin">VIN</Label>
                  <Input
                    id="edit-vin"
                    value={editForm.vin}
                    aria-invalid={Boolean(editVinError)}
                    onChange={(e) => {
                      setEditForm((p) => ({ ...p, vin: e.target.value }));
                      if (editVinError) setEditVinError(null);
                    }}
                    className="font-mono uppercase"
                    required
                  />
                  {editVinError && (
                    <p role="alert" className="text-xs text-danger">
                      {editVinError}
                    </p>
                  )}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="edit-engine-no">Engine No.</Label>
                <Input
                  id="edit-engine-no"
                  value={editForm.engine_no}
                  onChange={(e) => setEditForm((p) => ({ ...p, engine_no: e.target.value }))}
                  className="font-mono uppercase"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-color">Color</Label>
                <Input
                  id="edit-color"
                  value={editForm.color}
                  onChange={(e) => setEditForm((p) => ({ ...p, color: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-year">Year</Label>
                <Input
                  id="edit-year"
                  type="number"
                  value={editForm.year}
                  onChange={(e) => setEditForm((p) => ({ ...p, year: Number(e.target.value) }))}
                  required
                />
              </div>
              <div className={isStorekeeper ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5'}>
                <Label htmlFor="edit-location">Location</Label>
                <Input
                  id="edit-location"
                  value={editForm.location}
                  onChange={(e) => setEditForm((p) => ({ ...p, location: e.target.value }))}
                  required
                />
              </div>
              {!isStorekeeper && (
                <div className="space-y-1.5">
                  <Label htmlFor="edit-arrived">Arrived On</Label>
                  <Input
                    id="edit-arrived"
                    type="date"
                    value={editForm.arrived_on}
                    onChange={(e) => setEditForm((p) => ({ ...p, arrived_on: e.target.value }))}
                  />
                </div>
              )}
              {canEditPrice && (
                <div className="space-y-1.5">
                  <Label htmlFor="edit-list-price">List Price (ETB)</Label>
                  <Input
                    id="edit-list-price"
                    type="number"
                    value={editForm.list_price_major}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, list_price_major: Number(e.target.value) }))
                    }
                    required
                  />
                </div>
              )}
              {canSeeCost && (
                <div className="space-y-1.5">
                  <Label htmlFor="edit-cost">Unit Cost (ETB)</Label>
                  <Input
                    id="edit-cost"
                    type="number"
                    value={editForm.cost_major}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, cost_major: Number(e.target.value) }))
                    }
                    required
                  />
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Condition Note</Label>
              <Textarea
                rows={2}
                value={editForm.condition_note}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, condition_note: e.target.value }))
                }
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateBike.isPending}>
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Update Location Modal */}
      <Dialog open={locationModalOpen} onOpenChange={setLocationModalOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Update Location</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const trimmed = newLocation.trim();
              if (trimmed && trimmed !== bike.location) {
                await updateBike.mutateAsync({ id: bike.id, patch: { location: trimmed } });
              }
              setLocationModalOpen(false);
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label>New Location</Label>
              <Input
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                placeholder="Main Showroom / Bole Bay A"
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLocationModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateBike.isPending}>
                Update
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Inspect Condition Modal */}
      <Dialog open={inspectModalOpen} onOpenChange={setInspectModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Inspect Condition</DialogTitle>
            <DialogDescription>
              Log physical inspection condition notes for {bike.vin}.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const trimmed = inspectNote.trim();
              if (trimmed !== (bike.condition_note ?? '')) {
                await updateBike.mutateAsync({
                  id: bike.id,
                  patch: { condition_note: trimmed },
                });
              }
              setInspectModalOpen(false);
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label>Inspection Findings</Label>
              <Textarea
                rows={3}
                value={inspectNote}
                onChange={(e) => setInspectNote(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInspectModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateBike.isPending}>
                Save Inspection
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Document Modal */}
      <Dialog open={docModalOpen} onOpenChange={setDocModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Attach Document</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await addAttachment.mutateAsync({
                id: bike.id,
                attachment: {
                  name: docName.trim(),
                  category: docCategory,
                  mime_type: 'application/pdf',
                  size_bytes: 215000,
                  url: `doc:${docName.trim()}`,
                },
              });
              setDocName('');
              setDocModalOpen(false);
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label>Document Title</Label>
              <Input
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
                placeholder="Customs_Clearance_Sheet.pdf"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select
                value={docCategory}
                onValueChange={(v) => setDocCategory(v as Attachment['category'])}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="customs">Customs Papers</SelectItem>
                  <SelectItem value="invoice">Invoice</SelectItem>
                  <SelectItem value="inspection">Inspection Report</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDocModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={addAttachment.isPending}>
                Attach
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Photos Dialog (Supabase Storage) */}
      <Dialog
        open={addPhotosOpen}
        onOpenChange={(open) => {
          if (!uploadingPhotos) {
            setAddPhotosOpen(open);
            if (!open) {
              pendingPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
              setPendingPhotos([]);
              setPhotoProgress({});
            }
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Motorcycle Photos</DialogTitle>
            <DialogDescription>
              Up to {remainingPhotoSlots} more photo(s) can be added ({MAX_BIKE_PHOTOS} max per bike).
            </DialogDescription>
          </DialogHeader>
          <PhotoPicker
            items={pendingPhotos}
            onChange={setPendingPhotos}
            maxFiles={Math.max(1, remainingPhotoSlots)}
            disabled={uploadingPhotos}
            progressMap={photoProgress}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={uploadingPhotos}
              onClick={() => setAddPhotosOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={uploadingPhotos || pendingPhotos.length === 0}
              onClick={handleUploadMorePhotos}
            >
              {uploadingPhotos ? 'Uploading...' : `Upload ${pendingPhotos.length || ''} Photo(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Remove Photo Confirmation (optional reason) */}
      <ReasonDialog
        open={Boolean(removePhotoTarget)}
        onOpenChange={(o) => !o && setRemovePhotoTarget(null)}
        title="Remove Photo"
        description="Removes this photo from the gallery. The underlying file stays preserved in storage (no hard deletes)."
        confirmLabel="Remove Photo"
        reasonRequired={false}
        isLoading={removingPhoto}
        onConfirm={async (reason) => {
          if (!removePhotoTarget || !id) return;
          setRemovingPhoto(true);
          try {
            await supabasePhotosService.removeBikePhoto(removePhotoTarget.id, reason);
            qc.invalidateQueries({ queryKey: ['inventory-photos', id] });
            qc.invalidateQueries({ queryKey: ['inventory-photo-covers'] });
            qc.invalidateQueries({ queryKey: ['motorcycle', id] });
            qc.invalidateQueries({ queryKey: ['motorcycles'] });
            toast.success('Photo removed from gallery.');
            setRemovePhotoTarget(null);
            setSelectedPhotoIdx(0);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Unable to remove photo.');
          } finally {
            setRemovingPhoto(false);
          }
        }}
      />

      {/* Photo Lightbox */}
      <Dialog open={Boolean(lightboxUrl)} onOpenChange={(o) => !o && setLightboxUrl(null)}>
        <DialogContent className="max-w-3xl p-2 bg-graphite-900 border-graphite-700">
          <DialogHeader className="sr-only">
            <DialogTitle>Motorcycle Photo Preview</DialogTitle>
          </DialogHeader>
          {lightboxUrl && (
            <img
              src={lightboxUrl}
              alt={`${bike.brand} ${bike.model_name}`}
              className="max-h-[80vh] w-full rounded object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

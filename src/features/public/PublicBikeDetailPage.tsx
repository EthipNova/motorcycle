import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, MessageSquare, ShieldCheck } from 'lucide-react';
import { formatMoney } from '@/lib/format';
import { usePublicMotorcycleDetail } from './hooks';
import { InquiryDialog } from './InquiryDialog';
import { BikeIllustration } from '@/components/common/BikeIllustration';
import { ErrorState, PageSkeleton } from '@/components/common/StateViews';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export default function PublicBikeDetailPage() {
  const { id } = useParams();
  const { data: bike, isLoading, isError, refetch } = usePublicMotorcycleDetail(id);

  const [selectedPhoto, setSelectedPhoto] = useState(0);
  const [dialogMode, setDialogMode] = useState<'inquire' | 'visit' | null>(null);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <PageSkeleton rows={4} />
      </div>
    );
  }

  if (isError || !bike) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <ErrorState
          title="Motorcycle unavailable"
          message="This motorcycle may have just been sold or removed from public listing."
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  const displayName = `${bike.brand} ${bike.model_name}`;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <Button asChild variant="ghost" size="sm">
        <Link to="/motorcycles">
          <ArrowLeft className="h-4 w-4" />
          Back to Available Motorcycles
        </Link>
      </Button>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Gallery with Thumbnails */}
        <div className="space-y-3 lg:col-span-7">
          <Card className="overflow-hidden">
            <div className="aspect-[16/10] w-full">
              <BikeIllustration
                photo={bike.photos[selectedPhoto] ?? bike.photos[0]}
                bodyType={bike.body_type}
                color={bike.color}
                alt={displayName}
              />
            </div>
          </Card>

          <div className="flex flex-wrap gap-2.5">
            {bike.photos.map((photo, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setSelectedPhoto(idx)}
                aria-label={`View angle ${idx + 1}`}
                className={`h-16 w-24 overflow-hidden rounded-input border-2 transition ${
                  selectedPhoto === idx ? 'border-ember shadow-sm' : 'border-border'
                }`}
              >
                <BikeIllustration
                  photo={photo}
                  bodyType={bike.body_type}
                  color={bike.color}
                />
              </button>
            ))}
          </div>
        </div>

        {/* Specs & Actions (No VIN, No Cost, No Profit, No Customer Data) */}
        <div className="space-y-6 lg:col-span-5">
          <Card>
            <CardContent className="space-y-5 pt-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-ember">
                    {bike.brand}
                  </p>
                  <h1 className="font-heading text-2xl font-bold text-foreground sm:text-3xl">
                    {bike.model_name}
                  </h1>
                </div>
                <StatusBadge
                  status={bike.status === 'In Stock' ? 'Available' : 'Reserved'}
                />
              </div>

              <div>
                <p className="text-xs font-semibold uppercase text-muted-foreground">
                  Showroom Price
                </p>
                <p className="font-heading text-3xl font-bold tabular-nums text-foreground">
                  {formatMoney(bike.list_price)}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-4 rounded-input border border-border bg-slate-50 p-4 text-sm">
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">Brand</dt>
                  <dd className="font-semibold">{bike.brand}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">Model</dt>
                  <dd className="font-semibold">{bike.model_name}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">Engine</dt>
                  <dd className="font-semibold">{bike.engine_cc} cc</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">Color</dt>
                  <dd className="font-semibold">{bike.color}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">Year</dt>
                  <dd className="font-semibold">{bike.year}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">Warranty</dt>
                  <dd className="inline-flex items-center gap-1 font-semibold text-success">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {bike.warranty_months} months
                  </dd>
                </div>
              </dl>

              {bike.status === 'Reserved' && (
                <p className="rounded-input border border-warning/30 bg-warning-tint px-3.5 py-2.5 text-xs font-medium text-warning">
                  This unit is currently reserved for a customer. Submit an inquiry and our team
                  can notify you if it becomes available or match a similar unit.
                </p>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Button size="lg" onClick={() => setDialogMode('inquire')}>
                  <MessageSquare className="h-4 w-4" />
                  Inquire
                </Button>
                <Button size="lg" variant="secondary" onClick={() => setDialogMode('visit')}>
                  <Calendar className="h-4 w-4" />
                  Book a Visit
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <InquiryDialog
        open={Boolean(dialogMode)}
        onOpenChange={(open) => !open && setDialogMode(null)}
        mode={dialogMode ?? 'inquire'}
        motorcycleId={bike.id}
        bikeTitle={`${displayName} (${bike.color}, ${bike.year})`}
      />
    </div>
  );
}

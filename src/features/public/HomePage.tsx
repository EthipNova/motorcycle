import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import { ArrowRight, Calendar, Clock, MapPin, Phone, ShieldCheck, Sparkles } from 'lucide-react';
import { appConfig } from '@/config/app';
import { formatMoney } from '@/lib/format';
import { ORNIX_EASE, staggerItemDelay } from '@/lib/motion';
import { useFeaturedMotorcycles } from './hooks';
import { BikeIllustration } from '@/components/common/BikeIllustration';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

const InquiryDialog = lazy(() =>
  import('./InquiryDialog').then((mod) => ({ default: mod.InquiryDialog })),
);

export default function HomePage() {
  const { data: featured = [], isLoading } = useFeaturedMotorcycles(4);
  const [visitOpen, setVisitOpen] = useState(false);

  return (
    <div>
      {/* Dark Premium Hero */}
      <section className="relative overflow-hidden bg-graphite-900 text-white">
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at 78% 28%, rgba(242, 92, 42, 0.35), transparent 46%), linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px)',
            backgroundSize: '100% 100%, 40px 40px, 40px 40px',
          }}
        />
        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:py-24 lg:px-8">
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-graphite-700 bg-graphite-800/80 px-3.5 py-1.5 text-xs font-medium text-slate-200">
              <Sparkles className="h-3.5 w-3.5 text-ember" />
              Addis Ababa’s Modern Motorcycle Showroom
            </div>
            <h1 className="font-heading text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-[54px] lg:leading-[1.08]">
              Precision Motorcycles.{' '}
              <span className="text-ember">Transparent Ownership.</span>
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Every {appConfig.brand.name} motorcycle is pre-inspected, individually tracked from arrival to delivery,
              and backed by an official dealership warranty with clear upfront ETB pricing.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button asChild size="lg">
                <Link to="/motorcycles">
                  Browse Motorcycles
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                type="button"
                size="lg"
                variant="outline"
                onClick={() => setVisitOpen(true)}
                className="border-graphite-700 bg-graphite-800 text-white hover:bg-graphite-700 hover:text-white"
              >
                <Calendar className="h-4 w-4 text-ember" />
                Book a Visit
              </Button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-card border border-graphite-700 bg-graphite-800/70 p-4 shadow-elevated">
              <div className="aspect-[16/10] w-full overflow-hidden rounded-input">
                <BikeIllustration
                  bodyType="sport"
                  color="Ember Orange"
                  darkBg
                  alt={`${appConfig.brand.name} Flagship Motorcycle`}
                />
              </div>
              <div className="mt-4 flex items-center justify-between text-xs text-slate-300">
                <span>Live Showroom Inventory</span>
                <span className="font-semibold text-ember">Official Warranty Included</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Newest Available Bikes (D12) */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ember">
              Fresh Arrivals
            </p>
            <h2 className="mt-1 font-heading text-2xl font-bold text-foreground sm:text-3xl">
              Featured Available Motorcycles
            </h2>
          </div>
          <Button asChild variant="outline">
            <Link to="/motorcycles">
              View All Stock
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-72 w-full rounded-card" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((bike, idx) => (
              <m.div
                key={bike.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, delay: staggerItemDelay(idx), ease: ORNIX_EASE }}
              >
                <Link to={`/motorcycles/${bike.id}`} className="group block h-full">
                  <Card className="card-hover h-full overflow-hidden">
                  <div className="relative aspect-[16/11] w-full overflow-hidden">
                    <BikeIllustration
                      photo={bike.photos[0]}
                      bodyType={bike.body_type}
                      color={bike.color}
                      alt={`${bike.brand} ${bike.model_name}`}
                    />
                    <div className="absolute right-3 top-3">
                      <StatusBadge status="Available" />
                    </div>
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {bike.brand}
                        </p>
                        <h3 className="font-heading text-base font-bold text-foreground group-hover:text-ember transition-colors">
                          {bike.model_name}
                        </h3>
                      </div>
                      <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                        {bike.year}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {bike.engine_cc} cc · {bike.color}
                    </p>
                    <p className="pt-1 font-heading text-lg font-bold tabular-nums text-foreground">
                      {formatMoney(bike.list_price)}
                    </p>
                  </div>
                </Card>
              </Link>
              </m.div>
            ))}
          </div>
        )}
      </section>

      {/* Contact & Trust Section */}
      <section className="border-t border-border bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-14 sm:px-6 lg:grid-cols-3 lg:px-8">
          <Card className="p-6 space-y-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-input bg-ember-tint text-ember">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="font-heading text-base font-bold">Automatic Warranty</h3>
            <p className="text-sm text-muted-foreground">
              Every completed purchase activates digital warranty coverage. Verify status online anytime.
            </p>
            {appConfig.enableWarrantyCheck && (
              <Link
                to="/warranty-check"
                className="inline-flex items-center gap-1 pt-1 text-sm font-medium text-ember hover:underline"
              >
                Check Warranty <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </Card>

          <Card className="p-6 space-y-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-input bg-ember-tint text-ember">
              <MapPin className="h-5 w-5" />
            </div>
            <h3 className="font-heading text-base font-bold">Showroom Location</h3>
            <p className="text-sm text-muted-foreground">{appConfig.dealershipAddress}</p>
            <p className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
              <Phone className="h-3.5 w-3.5 text-ember" />
              {appConfig.dealershipPhone}
            </p>
          </Card>

          <Card className="p-6 space-y-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-input bg-ember-tint text-ember">
              <Clock className="h-5 w-5" />
            </div>
            <h3 className="font-heading text-base font-bold">Opening Hours</h3>
            <ul className="space-y-1 text-sm text-muted-foreground">
              {appConfig.openingHours.map((h) => (
                <li key={h.days} className="flex justify-between">
                  <span>{h.days}</span>
                  <span className="font-medium text-foreground">{h.hours}</span>
                </li>
              ))}
            </ul>
            <Link
              to="/contact"
              className="inline-flex items-center gap-1 pt-1 text-sm font-medium text-ember hover:underline"
            >
              Contact & Directions <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Card>
        </div>
      </section>

      {visitOpen && (
        <Suspense fallback={null}>
          <InquiryDialog open={visitOpen} onOpenChange={setVisitOpen} mode="visit" />
        </Suspense>
      )}
    </div>
  );
}

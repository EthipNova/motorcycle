import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import { Bike, SlidersHorizontal } from 'lucide-react';
import { formatMoney, majorToMinor } from '@/lib/format';
import { ORNIX_EASE, staggerItemDelay } from '@/lib/motion';
import { usePublicMotorcycles } from './hooks';
import { BikeIllustration } from '@/components/common/BikeIllustration';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';

export default function AvailableMotorcyclesPage() {
  const [brand, setBrand] = useState<string>('all');
  const [year, setYear] = useState<string>('all');
  const [status, setStatus] = useState<string>('all');
  const [minPrice, setMinPrice] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [sort, setSort] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');

  const { data: allBikes = [], isLoading, isError, refetch } = usePublicMotorcycles({
    sort,
  });

  const brands = useMemo(
    () => Array.from(new Set(allBikes.map((b) => b.brand))).sort(),
    [allBikes],
  );
  const years = useMemo(
    () => Array.from(new Set(allBikes.map((b) => b.year))).sort((a, b) => b - a),
    [allBikes],
  );

  const filtered = useMemo(() => {
    const minMinor = minPrice ? majorToMinor(Number(minPrice)) : undefined;
    const maxMinor = maxPrice ? majorToMinor(Number(maxPrice)) : undefined;

    return allBikes.filter((b) => {
      if (brand !== 'all' && b.brand !== brand) return false;
      if (year !== 'all' && String(b.year) !== year) return false;
      if (status !== 'all' && b.status !== status) return false;
      if (minMinor !== undefined && !Number.isNaN(minMinor) && b.list_price < minMinor) return false;
      if (maxMinor !== undefined && !Number.isNaN(maxMinor) && b.list_price > maxMinor) return false;
      return true;
    });
  }, [allBikes, brand, year, status, minPrice, maxPrice]);

  const clearFilters = () => {
    setBrand('all');
    setYear('all');
    setStatus('all');
    setMinPrice('');
    setMaxPrice('');
    setSort('newest');
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="space-y-1">
        <h1 className="font-heading text-3xl font-bold tracking-tight">
          Available Motorcycles
        </h1>
        <p className="text-sm text-muted-foreground">
          Live showroom availability updated in real time as units are reserved or sold.
        </p>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <SlidersHorizontal className="h-3.5 w-3.5 text-ember" />
          Filter & Sort
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="space-y-1">
            <Label htmlFor="filter-brand">Brand</Label>
            <Select value={brand} onValueChange={setBrand}>
              <SelectTrigger id="filter-brand">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Brands</SelectItem>
                {brands.map((b) => (
                  <SelectItem key={b} value={b}>
                    {b}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-year">Year</Label>
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger id="filter-year">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Years</SelectItem>
                {years.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-status">Availability</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="filter-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Available & Reserved</SelectItem>
                <SelectItem value="In Stock">Available Now</SelectItem>
                <SelectItem value="Reserved">Reserved</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="min-price">Min Price (ETB)</Label>
            <Input
              id="min-price"
              type="number"
              placeholder="150000"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="max-price">Max Price (ETB)</Label>
            <Input
              id="max-price"
              type="number"
              placeholder="1000000"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-sort">Sort By</Label>
            <Select
              value={sort}
              onValueChange={(v) => setSort(v as 'newest' | 'price_asc' | 'price_desc')}
            >
              <SelectTrigger id="filter-sort">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Newest Arrivals</SelectItem>
                <SelectItem value="price_asc">Price: Low to High</SelectItem>
                <SelectItem value="price_desc">Price: High to Low</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-72 w-full rounded-card" />
          ))}
        </div>
      ) : isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Bike className="h-6 w-6" />}
          title="No motorcycles match your filters"
          description="Try broadening your price range or clearing your selected brand/year filters."
          action={
            <Button variant="outline" onClick={clearFilters}>
              Reset Filters
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((bike, idx) => (
            <m.div
              key={bike.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, delay: staggerItemDelay(idx), ease: ORNIX_EASE }}
            >
              <Link to={`/motorcycles/${bike.id}`} className="group block h-full">
                <Card className="card-hover h-full overflow-hidden">
                <div className="relative aspect-[16/10] w-full overflow-hidden">
                  <BikeIllustration
                    photo={bike.photos[0]}
                    bodyType={bike.body_type}
                    color={bike.color}
                    alt={`${bike.brand} ${bike.model_name}`}
                  />
                  <div className="absolute right-3 top-3">
                    <StatusBadge
                      status={bike.status === 'In Stock' ? 'Available' : 'Reserved'}
                    />
                  </div>
                </div>
                <div className="p-5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {bike.brand}
                      </p>
                      <h2 className="font-heading text-lg font-bold text-foreground group-hover:text-ember transition-colors">
                        {bike.model_name}
                      </h2>
                    </div>
                    <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium">
                      {bike.year}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {bike.engine_cc} cc · {bike.color} · {bike.warranty_months} mo warranty
                  </p>
                  <div className="flex items-center justify-between border-t border-border pt-3">
                    <span className="font-heading text-lg font-bold tabular-nums text-foreground">
                      {formatMoney(bike.list_price)}
                    </span>
                    <span className="text-xs font-semibold text-ember">View Details →</span>
                  </div>
                </div>
              </Card>
            </Link>
            </m.div>
          ))}
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { Eye, Globe, Plus, Search, ShoppingBag } from 'lucide-react';
import { appConfig } from '@/config/app';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate } from '@/lib/format';
import { supabasePhotosService } from '@/services/supabase/photosService';
import type { InventorySortField, MotorcycleDTO, MotorcycleStatus } from '@/types';
import { useInventoryFilterOptions, useInventoryList } from './hooks';
import { BikeIllustration } from '@/components/common/BikeIllustration';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { PermissionGate } from '@/components/common/PermissionGate';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const ALL_STATUSES: MotorcycleStatus[] = [
  'Ordered',
  'In Transit',
  'In Stock',
  'Reserved',
  'Sold',
  'Returned',
  'Workshop',
];

const SORT_COLUMN_MAP: Record<string, InventorySortField> = {
  bike: 'brand',
  color_year: 'year',
  status: 'status',
  location: 'location',
  list_price: 'list_price',
  arrived_on: 'arrived_on',
};

const PAGE_SIZE = 15;

export default function InventoryListPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [pageIndex, setPageIndex] = useState(0);
  const [sorting, setSorting] = useState<SortingState>([]);

  const isSupabaseInventory = appConfig.dataSources.inventory === 'supabase';
  const isStartSaleDisabled = appConfig.dataSources.inventory !== appConfig.dataSources.sales;
  const canSeePrices = permissions.canViewPrices(actor.role);
  const canSeeCost = permissions.canViewInventoryCost(actor.role);
  const canSeeAllStatuses = permissions.canViewAllBikeStatuses(actor.role);
  const canStartSale = permissions.canCreateSale(actor.role);
  const canViewPOs = permissions.canViewPurchaseOrders(actor.role);

  const activeSort = sorting[0];
  const sortBy = activeSort ? SORT_COLUMN_MAP[activeSort.id] ?? 'created_at' : 'created_at';
  const sortDir: 'asc' | 'desc' = activeSort ? (activeSort.desc ? 'desc' : 'asc') : 'desc';

  const {
    data: pagedResult,
    isLoading,
    isError,
    error,
    refetch,
  } = useInventoryList({
    status: statusFilter === 'all' ? undefined : (statusFilter as MotorcycleStatus),
    brand: brandFilter === 'all' ? undefined : brandFilter,
    location: locationFilter === 'all' ? undefined : locationFilter,
    year: yearFilter === 'all' ? undefined : Number(yearFilter),
    search: search.trim() || undefined,
    sortBy,
    sortDir,
    page: pageIndex,
    pageSize: PAGE_SIZE,
  });

  const { data: filterOptions } = useInventoryFilterOptions();

  const bikes = pagedResult?.items ?? [];
  const totalCount = pagedResult?.totalCount ?? 0;

  const pageBikeIds = useMemo(() => bikes.map((b) => b.id), [bikes]);
  const { data: coverPaths = {} } = useQuery({
    queryKey: ['inventory-photo-covers', pageBikeIds],
    queryFn: () => supabasePhotosService.listCoverPaths(pageBikeIds),
    enabled: isSupabaseInventory && pageBikeIds.length > 0,
  });

  const brands = useMemo(() => filterOptions?.brands ?? [], [filterOptions]);
  const locations = useMemo(() => filterOptions?.locations ?? [], [filterOptions]);
  const years = useMemo(() => filterOptions?.years ?? [], [filterOptions]);

  const statusOptions = canSeeAllStatuses
    ? ALL_STATUSES
    : (['In Stock', 'Reserved'] as MotorcycleStatus[]);

  const renderStartSaleAction = (bikeId: string) => {
    if (isStartSaleDisabled) {
      return (
        <Tooltip delayDuration={120}>
          <TooltipTrigger asChild>
            <span tabIndex={0} className="inline-flex cursor-not-allowed">
              <Button size="sm" disabled>
                <ShoppingBag className="h-3.5 w-3.5" />
                Start Sale
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>
            {isSupabaseInventory
              ? 'Sales is not connected to the database yet'
              : 'Inventory and Sales use different data sources'}
          </TooltipContent>
        </Tooltip>
      );
    }

    return (
      <Button
        size="sm"
        onClick={() => navigate(`/portal/sales/new?bikeId=${bikeId}`)}
      >
        <ShoppingBag className="h-3.5 w-3.5" />
        Start Sale
      </Button>
    );
  };

  const columns: ColumnDef<MotorcycleDTO, unknown>[] = [
    {
      id: 'bike',
      header: 'Motorcycle',
      cell: ({ row }) => (
        <div className="flex items-center gap-3">
          <div className="h-11 w-16 shrink-0 overflow-hidden rounded-input border border-border">
            <BikeIllustration
              photo={coverPaths[row.original.id] ?? row.original.photos[0]}
              bodyType={row.original.body_type}
              color={row.original.color}
            />
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-foreground truncate">
              {row.original.brand} {row.original.model_name}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-muted-foreground">
              <span>{row.original.vin}</span>
              {row.original.po_number && (
                <>
                  <span>·</span>
                  {canViewPOs && row.original.po_id ? (
                    <Link
                      to={`/portal/purchase-orders/${row.original.po_id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="font-medium text-ember hover:underline"
                    >
                      {row.original.po_number}
                    </Link>
                  ) : (
                    <span>{row.original.po_number}</span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'color_year',
      header: 'Color / Year',
      cell: ({ row }) => (
        <div>
          <p className="text-sm">{row.original.color}</p>
          <p className="text-xs text-muted-foreground">{row.original.year}</p>
        </div>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      accessorKey: 'location',
      header: 'Location',
      cell: ({ row }) => <span className="text-sm">{row.original.location}</span>,
    },
    ...(canSeePrices
      ? [
          {
            id: 'list_price',
            header: 'List Price',
            cell: ({ row }: { row: { original: MotorcycleDTO } }) =>
              'list_price' in row.original && row.original.list_price !== undefined ? (
                <Money amount={row.original.list_price} className="font-medium" />
              ) : (
                '—'
              ),
          } satisfies ColumnDef<MotorcycleDTO, unknown>,
        ]
      : []),
    ...(canSeeCost
      ? [
          {
            id: 'cost',
            header: 'Cost',
            enableSorting: false,
            cell: ({ row }: { row: { original: MotorcycleDTO } }) =>
              'cost' in row.original && row.original.cost !== undefined ? (
                <Money amount={row.original.cost} className="text-muted-foreground" />
              ) : (
                '—'
              ),
          } satisfies ColumnDef<MotorcycleDTO, unknown>,
        ]
      : []),
    {
      accessorKey: 'arrived_on',
      header: 'Arrived On',
      cell: ({ row }) => <span className="text-xs">{formatDate(row.original.arrived_on)}</span>,
    },
    {
      id: 'website',
      header: 'Website',
      enableSorting: false,
      cell: ({ row }) => (
        <span
          className={`inline-flex items-center gap-1 text-xs font-medium ${
            row.original.show_on_website ? 'text-success' : 'text-muted-foreground'
          }`}
        >
          <Globe className="h-3.5 w-3.5" />
          {row.original.show_on_website ? 'Listed' : 'Hidden'}
        </span>
      ),
    },
    {
      id: 'actions',
      header: 'Action',
      enableSorting: false,
      cell: ({ row }) => (
        <div
          className="flex items-center gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/portal/inventory/${row.original.id}`)}
          >
            <Eye className="h-3.5 w-3.5" />
            View
          </Button>
          {canStartSale &&
            row.original.status === 'In Stock' &&
            !row.original.open_sale_id &&
            renderStartSaleAction(row.original.id)}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Motorcycle Inventory"
        description={
          canSeeAllStatuses
            ? 'Every physical motorcycle is tracked individually by unique VIN.'
            : 'Showing In Stock and Reserved units available for sales.'
        }
        actions={
          <PermissionGate allowed={permissions.canEditInventory(actor.role)}>
            <Button asChild>
              <Link to="/portal/inventory/new">
                <Plus className="h-4 w-4" />
                Add / Receive Bike
              </Link>
            </Button>
          </PermissionGate>
        }
      />

      {/* Filter Bar */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by VIN or engine number..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPageIndex(0);
              }}
              className="pl-9"
            />
          </div>

          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v);
              setPageIndex(0);
            }}
          >
            <SelectTrigger aria-label="Filter by status">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {statusOptions.map((st) => (
                <SelectItem key={st} value={st}>
                  {st}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={brandFilter}
            onValueChange={(v) => {
              setBrandFilter(v);
              setPageIndex(0);
            }}
          >
            <SelectTrigger aria-label="Filter by brand">
              <SelectValue placeholder="All brands" />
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

          <div className="flex gap-2">
            <Select
              value={locationFilter}
              onValueChange={(v) => {
                setLocationFilter(v);
                setPageIndex(0);
              }}
            >
              <SelectTrigger aria-label="Filter by location">
                <SelectValue placeholder="Location" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Locations</SelectItem>
                {locations.map((loc) => (
                  <SelectItem key={loc} value={loc}>
                    {loc}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={yearFilter}
              onValueChange={(v) => {
                setYearFilter(v);
                setPageIndex(0);
              }}
            >
              <SelectTrigger aria-label="Filter by year" className="w-[100px]">
                <SelectValue placeholder="Year" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Year</SelectItem>
                {years.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={bikes}
        isLoading={isLoading}
        isError={isError}
        errorMessage={error instanceof Error ? error.message : undefined}
        onRetry={() => refetch()}
        onRowClick={(row) => navigate(`/portal/inventory/${row.id}`)}
        pageSize={PAGE_SIZE}
        serverPagination={{
          pageIndex,
          totalCount,
          onPageChange: setPageIndex,
        }}
        serverSorting={{
          sorting,
          onSortingChange: (nextSorting) => {
            setSorting(nextSorting);
            setPageIndex(0);
          },
        }}
        emptyTitle="No motorcycles match your filters"
        emptyAction={
          <Button
            variant="outline"
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
              setBrandFilter('all');
              setLocationFilter('all');
              setYearFilter('all');
              setSorting([]);
              setPageIndex(0);
            }}
          >
            Clear Filters
          </Button>
        }
        renderMobileCard={(b) => (
          <Card className="p-4 space-y-3">
            <div className="flex items-start gap-3">
              <div className="h-14 w-22 shrink-0 overflow-hidden rounded-input border border-border">
                <BikeIllustration
                  photo={coverPaths[b.id] ?? b.photos[0]}
                  bodyType={b.body_type}
                  color={b.color}
                />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold truncate">
                    {b.brand} {b.model_name}
                  </p>
                  <StatusBadge status={b.status} />
                </div>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-muted-foreground">
                  <span>{b.vin}</span>
                  {b.po_number && (
                    <>
                      <span>·</span>
                      {canViewPOs && b.po_id ? (
                        <Link
                          to={`/portal/purchase-orders/${b.po_id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-medium text-ember hover:underline"
                        >
                          {b.po_number}
                        </Link>
                      ) : (
                        <span>{b.po_number}</span>
                      )}
                    </>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {b.color} · {b.year} · {b.location}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-border pt-2">
              {canSeePrices && 'list_price' in b && b.list_price !== undefined ? (
                <Money amount={b.list_price} className="font-semibold text-sm" />
              ) : (
                <span className="text-xs text-muted-foreground">
                  Arrived: {formatDate(b.arrived_on)}
                </span>
              )}
              <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                {canStartSale &&
                  b.status === 'In Stock' &&
                  !b.open_sale_id &&
                  renderStartSaleAction(b.id)}
              </div>
            </div>
          </Card>
        )}
      />
    </div>
  );
}

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Search, ShieldCheck } from 'lucide-react';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate } from '@/lib/format';
import { services } from '@/services';
import type { WarrantyEnrichedDTO, WarrantyStatus } from '@/types';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export default function WarrantiesListPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | WarrantyStatus>('all');

  const { data: warranties = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['warranties', actor.id, search],
    queryFn: () => services.warranties.list(actor, search),
  });

  const filtered = useMemo(
    () =>
      warranties.filter((w) =>
        statusFilter === 'all' ? true : w.status === statusFilter,
      ),
    [warranties, statusFilter],
  );

  const columns: ColumnDef<WarrantyEnrichedDTO, unknown>[] = [
    {
      id: 'bike',
      header: 'Motorcycle',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold">{row.original.bike_label}</p>
          <p className="font-mono text-xs text-muted-foreground">{row.original.bike_vin}</p>
        </div>
      ),
    },
    {
      id: 'customer',
      header: 'Customer',
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.customer_name}</p>
          <p className="text-xs text-muted-foreground">{row.original.customer_phone}</p>
        </div>
      ),
    },
    {
      accessorKey: 'sale_no',
      header: 'Sale',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.sale_no}</span>,
    },
    {
      id: 'period',
      header: 'Coverage Period',
      cell: ({ row }) => (
        <div className="text-xs">
          <p>
            {formatDate(row.original.start_date)} → {formatDate(row.original.end_date)}
          </p>
          <p className="text-muted-foreground">
            {row.original.status === 'Active'
              ? `${row.original.days_remaining} days remaining`
              : row.original.status}
          </p>
        </div>
      ),
    },
    {
      id: 'claims',
      header: 'Claims',
      cell: ({ row }) => <span className="font-medium">{row.original.claims.length}</span>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Warranty Registry"
        description="Warranties are activated automatically when a sale is fully paid and voided automatically upon approved returns."
        badge={
          <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
            <ShieldCheck className="h-4 w-4" />
            Auto-managed
          </span>
        }
      />

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by VIN, customer name, phone, or sale no..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as 'all' | WarrantyStatus)}
          >
            <SelectTrigger className="w-full sm:w-[220px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="Active">Active</SelectItem>
              <SelectItem value="Expired">Expired</SelectItem>
              <SelectItem value="Voided">Voided</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={filtered}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        onRowClick={(w) => navigate(`/portal/warranty/${w.id}`)}
        emptyTitle="No warranties match your filters"
      />
    </div>
  );
}

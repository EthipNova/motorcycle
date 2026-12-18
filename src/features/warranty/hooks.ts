import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { services } from '@/services';
import { invalidateReturnsAndWarrantyQueries } from '@/features/returns/hooks';
import type { WarrantyClaimStatus, WarrantySortField, WarrantyStatus } from '@/types';

export function useWarrantiesList(params?: {
  status?: WarrantyStatus;
  search?: string;
  sortBy?: WarrantySortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['warranties', 'paged', actor.id, actor.role, params],
    queryFn: () => services.warranties.listPaged(actor, params),
    enabled: permissions.canManageWarranty(actor.role),
  });
}

export function useWarrantyDetail(id?: string) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['warranty', id, actor.id, actor.role],
    queryFn: () => services.warranties.getById(actor, id!),
    enabled: Boolean(id) && permissions.canManageWarranty(actor.role),
  });
}

export function useWarrantyBySaleId(saleId?: string, enabled = true) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['warranty', 'by-sale', saleId, actor.id, actor.role],
    queryFn: () => services.warranties.getBySaleId(actor, saleId!),
    enabled: Boolean(saleId) && enabled && permissions.canManageWarranty(actor.role),
  });
}

export function useWarrantyMutations(warrantyId?: string) {
  const actor = usePortalUser();
  const qc = useQueryClient();

  const addClaim = useMutation({
    mutationFn: (input: {
      warrantyId: string;
      date?: string;
      issue: string;
      status?: WarrantyClaimStatus;
      resolution_note?: string;
    }) =>
      services.warranties.addClaim(actor, input.warrantyId, {
        date: input.date,
        issue: input.issue,
        status: input.status,
        resolution_note: input.resolution_note,
      }),
    onSuccess: (updated) => {
      invalidateReturnsAndWarrantyQueries(qc, { warrantyId: updated.id });
      toast.success('Warranty claim logged.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Unable to log warranty claim.');
    },
  });

  const updateClaim = useMutation({
    mutationFn: (input: {
      warrantyId: string;
      claimId: string;
      status: WarrantyClaimStatus;
      resolution_note?: string;
    }) =>
      services.warranties.updateClaim(actor, input.warrantyId, input.claimId, {
        status: input.status,
        resolution_note: input.resolution_note,
      }),
    onSuccess: (updated) => {
      invalidateReturnsAndWarrantyQueries(qc, {
        warrantyId: updated.id ?? warrantyId,
      });
      toast.success('Warranty claim updated.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Unable to update warranty claim.');
    },
  });

  return { addClaim, updateClaim };
}

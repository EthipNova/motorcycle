import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { services } from '@/services';
import type {
  PaymentMethod,
  ReturnFullDTO,
  ReturnSortField,
  ReturnStatus,
} from '@/types';

export function invalidateReturnsAndWarrantyQueries(
  qc: QueryClient,
  ids?: { returnId?: string; saleId?: string; warrantyId?: string },
) {
  qc.invalidateQueries({ queryKey: ['returns'] });
  qc.invalidateQueries({ queryKey: ['return'] });
  if (ids?.returnId) {
    qc.invalidateQueries({ queryKey: ['return', ids.returnId] });
  }
  qc.invalidateQueries({ queryKey: ['approvals'] });
  qc.invalidateQueries({ queryKey: ['sales'] });
  qc.invalidateQueries({ queryKey: ['sale'] });
  if (ids?.saleId) {
    qc.invalidateQueries({ queryKey: ['sale', ids.saleId] });
  }
  qc.invalidateQueries({ queryKey: ['sale-eligible-bikes'] });
  qc.invalidateQueries({ queryKey: ['payments'] });
  qc.invalidateQueries({ queryKey: ['payment-summary'] });
  qc.invalidateQueries({ queryKey: ['motorcycles'] });
  qc.invalidateQueries({ queryKey: ['motorcycle'] });
  qc.invalidateQueries({ queryKey: ['motorcycle-events'] });
  qc.invalidateQueries({ queryKey: ['customers'] });
  qc.invalidateQueries({ queryKey: ['customer'] });
  qc.invalidateQueries({ queryKey: ['warranties'] });
  qc.invalidateQueries({ queryKey: ['warranty'] });
  if (ids?.warrantyId) {
    qc.invalidateQueries({ queryKey: ['warranty', ids.warrantyId] });
  }
  qc.invalidateQueries({ queryKey: ['dashboard'] });
  qc.invalidateQueries({ queryKey: ['reports'] });
  qc.invalidateQueries({ queryKey: ['audit-logs'] });
  qc.invalidateQueries({ queryKey: ['public-motorcycles'] });
}

export function useReturnsList(params?: {
  status?: ReturnStatus;
  startDate?: string;
  endDate?: string;
  search?: string;
  saleId?: string;
  sortBy?: ReturnSortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['returns', 'paged', actor.id, actor.role, params],
    queryFn: () => services.returns.listPaged(actor, params),
  });
}

export function useSaleReturns(saleId?: string) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['returns', 'by-sale', saleId, actor.id, actor.role],
    queryFn: async () => {
      const res = await services.returns.listPaged(actor, {
        saleId,
        sortBy: 'created_at',
        sortDir: 'desc',
        page: 0,
        pageSize: 10,
      });
      return res.items as ReturnFullDTO[];
    },
    enabled: Boolean(saleId) && permissions.canRequestReturn(actor.role),
  });
}

export function useEligibleReturnSales(search?: string, enabled = true) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['returns', 'eligible-sales', actor.id, actor.role, search],
    queryFn: () => services.returns.findEligibleSales(actor, search),
    enabled,
  });
}

export function useReturnDetail(id?: string) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['return', id, actor.id, actor.role],
    queryFn: () => services.returns.getById(actor, id!),
    enabled: Boolean(id),
  });
}

export function useReturnRefundPayment(returnId?: string, enabled = true) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['payments', 'by-return', returnId, actor.id, actor.role],
    queryFn: () => services.returns.getRefundPayment(actor, returnId!),
    enabled: Boolean(returnId) && enabled && actor.role !== 'storekeeper' && actor.role !== 'sales',
  });
}

export function usePendingReturnApprovals(enabled = true) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['approvals', 'returns', actor.id, actor.role],
    queryFn: async () => {
      const res = await services.returns.listPaged(actor, {
        status: 'Pending',
        sortBy: 'created_at',
        sortDir: 'asc',
        page: 0,
        pageSize: 100,
      });
      return res.items as ReturnFullDTO[];
    },
    enabled,
  });
}

export function useReturnMutations(ids?: { returnId?: string; saleId?: string }) {
  const actor = usePortalUser();
  const qc = useQueryClient();

  const requestReturn = useMutation({
    mutationFn: (input: {
      sale_id: string;
      reason: string;
      condition?: string;
      refund_amount: number;
      refund_method?: PaymentMethod;
      is_exchange: boolean;
    }) => services.returns.requestReturn(actor, input),
    onSuccess: (created) => {
      invalidateReturnsAndWarrantyQueries(qc, {
        returnId: created.id,
        saleId: created.sale_id,
      });
      toast.success(`Return ${created.return_no} submitted for approval.`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Unable to submit return request.');
    },
  });

  const approveReturn = useMutation({
    mutationFn: ({
      returnId,
      note,
      refund_reference_no,
    }: {
      returnId: string;
      note?: string;
      refund_reference_no?: string;
    }) => services.returns.approveReturn(actor, returnId, { note, refund_reference_no }),
    onSuccess: (effects) => {
      invalidateReturnsAndWarrantyQueries(qc, {
        returnId: effects.return_record.id,
        saleId: effects.return_record.sale_id,
        warrantyId: effects.voided_warranty?.id,
      });
      toast.success(
        effects.awaiting_inspection === false || effects.return_record.status === 'Completed'
          ? `Return ${effects.return_record.return_no} approved & completed — bike returned to In Stock.`
          : `Return ${effects.return_record.return_no} approved — awaiting inspection.`,
      );
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Return approval failed.');
    },
  });

  const rejectReturn = useMutation({
    mutationFn: ({ returnId, reason }: { returnId: string; reason: string }) =>
      services.returns.rejectReturn(actor, returnId, reason),
    onSuccess: (updated) => {
      invalidateReturnsAndWarrantyQueries(qc, {
        returnId: updated.id,
        saleId: updated.sale_id,
      });
      toast.info(`Return ${updated.return_no} rejected.`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Return rejection failed.');
    },
  });

  const completeInspection = useMutation({
    mutationFn: ({
      returnId,
      outcome,
      note,
    }: {
      returnId: string;
      outcome: 'In Stock' | 'Workshop';
      note?: string;
    }) => services.returns.completeInspection(actor, returnId, outcome, note),
    onSuccess: (_updated, vars) => {
      invalidateReturnsAndWarrantyQueries(qc, {
        returnId: vars.returnId ?? ids?.returnId,
        saleId: ids?.saleId,
      });
      toast.success(`Inspection completed — motorcycle moved to ${vars.outcome}.`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Inspection failed.');
    },
  });

  const linkExchangeSale = useMutation({
    mutationFn: ({ returnId, saleId }: { returnId: string; saleId: string }) =>
      services.returns.linkExchangeSale(actor, returnId, saleId),
    onSuccess: (updated) => {
      invalidateReturnsAndWarrantyQueries(qc, {
        returnId: updated.id,
        saleId: updated.exchange_sale_id ?? ids?.saleId,
      });
      toast.success('Exchange replacement sale linked to return.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Unable to link exchange sale.');
    },
  });

  return {
    requestReturn,
    approveReturn,
    rejectReturn,
    completeInspection,
    linkExchangeSale,
  };
}

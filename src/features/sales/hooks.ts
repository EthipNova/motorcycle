import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import { services } from '@/services';
import type {
  DiscountApprovalStatus,
  InstallmentInterval,
  PaymentMethod,
  SalePlanType,
  SaleSortField,
  SaleStatus,
} from '@/types';

export function invalidateSalesAndRelatedQueries(qc: QueryClient, saleId?: string) {
  qc.invalidateQueries({ queryKey: ['sales'] });
  qc.invalidateQueries({ queryKey: ['sale'] });
  if (saleId) {
    qc.invalidateQueries({ queryKey: ['sale', saleId] });
  }
  qc.invalidateQueries({ queryKey: ['sale-reps'] });
  qc.invalidateQueries({ queryKey: ['sale-eligible-bikes'] });
  qc.invalidateQueries({ queryKey: ['payments'] });
  qc.invalidateQueries({ queryKey: ['payment-summary'] });
  qc.invalidateQueries({ queryKey: ['approvals'] });
  qc.invalidateQueries({ queryKey: ['motorcycles'] });
  qc.invalidateQueries({ queryKey: ['motorcycle'] });
  qc.invalidateQueries({ queryKey: ['motorcycle-events'] });
  qc.invalidateQueries({ queryKey: ['customers'] });
  qc.invalidateQueries({ queryKey: ['customer'] });
  qc.invalidateQueries({ queryKey: ['warranties'] });
  qc.invalidateQueries({ queryKey: ['dashboard'] });
  qc.invalidateQueries({ queryKey: ['reports'] });
  qc.invalidateQueries({ queryKey: ['audit-logs'] });
}

export function useSalesList(
  params: {
    status?: SaleStatus;
    soldBy?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    onlyMine?: boolean;
    discountApproval?: DiscountApprovalStatus;
    sortBy?: SaleSortField;
    sortDir?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  },
  enabled = true,
) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['sales', 'paged', actor.id, actor.role, params],
    queryFn: () => services.sales.listPaged(actor, params),
    enabled,
  });
}

export function useSalesReps(enabled = true) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['sale-reps', actor.id, actor.role],
    queryFn: () => services.sales.listSalesReps(actor),
    enabled,
  });
}

export function useEligibleSalesBikes(enabled = true) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['sale-eligible-bikes', actor.id, actor.role],
    queryFn: () => services.sales.getEligibleBikes(actor),
    enabled,
  });
}

export function useSaleDetail(id?: string) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['sale', id, actor.id, actor.role],
    queryFn: () => services.sales.getById(actor, id!),
    enabled: Boolean(id),
  });
}

export function usePendingDiscountApprovals(enabled = true) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['approvals', 'discounts', actor.id, actor.role],
    queryFn: async () => {
      const result = await services.sales.listPaged(actor, {
        discountApproval: 'Pending',
        sortBy: 'created_at',
        sortDir: 'asc',
        page: 0,
        pageSize: 100,
      });
      return result.items;
    },
    enabled,
  });
}

export interface CreateSaleInput {
  customer_id: string;
  motorcycle_id: string;
  discount: number;
  discount_reason?: string;
  plan_type?: SalePlanType;
  installment_config?: {
    installment_count: number;
    interval: InstallmentInterval;
    first_due_date: string;
    downpayment: number;
  };
  initial_payment?: {
    amount: number;
    method: PaymentMethod;
    reference_no?: string;
    paid_at?: string;
    note?: string;
  };
  exchange_return_id?: string;
}

export function useSaleMutations(saleId?: string) {
  const actor = usePortalUser();
  const qc = useQueryClient();

  const createSale = useMutation({
    mutationFn: (input: CreateSaleInput) => services.sales.create(actor, input),
    onSuccess: (res) => {
      invalidateSalesAndRelatedQueries(qc, res.sale.id);
      if (res.sale.discount_approval_status === 'Pending') {
        toast.info(`Sale ${res.sale.sale_no} saved — awaiting discount approval.`);
      } else if (res.sale.status === 'Completed') {
        toast.success(`Sale ${res.sale.sale_no} completed.`);
      } else {
        toast.success(`Sale ${res.sale.sale_no} created.`);
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to create sale.');
    },
  });

  const approveDiscount = useMutation({
    mutationFn: ({ targetSaleId, note }: { targetSaleId: string; note?: string }) =>
      services.sales.approveDiscount(actor, targetSaleId, note),
    onSuccess: (updated) => {
      invalidateSalesAndRelatedQueries(qc, updated.id ?? saleId);
      toast.success(`Discount approved for ${updated.sale_no}.`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to approve discount.');
    },
  });

  const rejectDiscount = useMutation({
    mutationFn: ({ targetSaleId, reason }: { targetSaleId: string; reason: string }) =>
      services.sales.rejectDiscount(actor, targetSaleId, reason),
    onSuccess: (updated) => {
      invalidateSalesAndRelatedQueries(qc, updated.id ?? saleId);
      toast.info(`Discount rejected for ${updated.sale_no}. Sale reset to list price.`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to reject discount.');
    },
  });

  const cancelSale = useMutation({
    mutationFn: ({
      targetSaleId,
      reason,
      refundMethod,
    }: {
      targetSaleId: string;
      reason: string;
      refundMethod?: PaymentMethod;
    }) => services.sales.cancelSale(actor, targetSaleId, reason, refundMethod),
    onSuccess: (updated) => {
      invalidateSalesAndRelatedQueries(qc, updated.id ?? saleId);
      toast.success(`Sale ${updated.sale_no} cancelled.`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to cancel sale.');
    },
  });

  return {
    createSale,
    approveDiscount,
    rejectDiscount,
    cancelSale,
  };
}

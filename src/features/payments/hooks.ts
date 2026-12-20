import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import { services } from '@/services';
import { invalidateSalesAndRelatedQueries } from '@/features/sales/hooks';
import type {
  InstallmentInterval,
  PaymentMethod,
  PaymentSortField,
  SalePlanType,
} from '@/types';

export function usePaymentsList(
  params: {
    method?: PaymentMethod;
    startDate?: string;
    endDate?: string;
    search?: string;
    saleId?: string;
    sortBy?: PaymentSortField;
    sortDir?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  },
  enabled = true,
) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['payments', 'paged', actor.id, actor.role, params],
    queryFn: () => services.payments.listPaged(actor, params),
    enabled,
  });
}

export function usePaymentSummary(
  period?: { startDate?: string; endDate?: string },
  enabled = true,
) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['payment-summary', actor.id, actor.role, period],
    queryFn: () => services.payments.getSummary(actor, period),
    enabled,
  });
}

export function usePayableSales(search?: string, enabled = true) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['sales', 'payable', actor.id, actor.role, search],
    queryFn: async () => {
      const result = await services.sales.listPaged(actor, {
        search: search?.trim() || undefined,
        sortBy: 'created_at',
        sortDir: 'desc',
        page: 0,
        pageSize: 50,
      });
      return result.items.filter(
        (sale) =>
          (sale.status === 'Reserved' || sale.status === 'Active') &&
          sale.balance_due > 0 &&
          sale.discount_approval_status !== 'Pending',
      );
    },
    enabled,
  });
}

export interface RecordPaymentInput {
  sale_id: string;
  amount: number;
  method: PaymentMethod;
  reference_no?: string;
  paid_at?: string;
  note?: string;
  plan_type?: SalePlanType;
  installment_count?: number;
  interval?: InstallmentInterval;
  first_due_date?: string;
}

export function usePaymentMutations() {
  const actor = usePortalUser();
  const qc = useQueryClient();

  const recordPayment = useMutation({
    mutationFn: (input: RecordPaymentInput) => services.payments.recordPayment(actor, input),
    onSuccess: (res) => {
      invalidateSalesAndRelatedQueries(qc, res.sale.id);
      if (res.warranty_created) {
        toast.success(`Payment recorded (${res.payment.receipt_no}). Sale completed & warranty created.`);
      } else {
        toast.success(`Payment recorded (${res.payment.receipt_no}).`);
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to record payment.');
    },
  });

  return { recordPayment };
}

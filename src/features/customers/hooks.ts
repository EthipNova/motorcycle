import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import { services } from '@/services';
import type { Customer, CustomerSortField } from '@/types';

export function useCustomersList(params: {
  search?: string;
  sortBy?: CustomerSortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['customers', 'paged', actor.id, actor.role, params],
    queryFn: () => services.customers.listPaged(actor, params),
  });
}

export function useCustomerDetail(id?: string) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['customer', id, actor.id, actor.role],
    queryFn: () => services.customers.getById(actor, id!),
    enabled: Boolean(id),
  });
}

export function useCustomerMutations(customerId?: string) {
  const actor = usePortalUser();
  const qc = useQueryClient();

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['customers'] });
    qc.invalidateQueries({ queryKey: ['customer'] });
    if (customerId) {
      qc.invalidateQueries({ queryKey: ['customer', customerId] });
    }
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const createCustomer = useMutation({
    mutationFn: (input: Omit<Customer, 'id' | 'created_at' | 'follow_up_history'>) =>
      services.customers.create(actor, input),
    onSuccess: (created) => {
      invalidate();
      toast.success(`Customer ${created.full_name} created.`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to create customer.'),
  });

  const updateCustomer = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: Partial<Omit<Customer, 'id' | 'created_at' | 'follow_up_history'>>;
    }) => services.customers.update(actor, id, patch),
    onSuccess: () => {
      invalidate();
      toast.success('Customer updated.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Update failed.'),
  });

  const addFollowUp = useMutation({
    mutationFn: ({
      id,
      note,
      due_date,
    }: {
      id: string;
      note: string;
      due_date?: string;
    }) => services.customers.addFollowUp(actor, id, { note, due_date }),
    onSuccess: () => {
      invalidate();
      toast.success('Follow-up added.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to add follow-up.'),
  });

  const completeFollowUp = useMutation({
    mutationFn: ({ id, entryId }: { id: string; entryId: string }) =>
      services.customers.completeFollowUp(actor, id, entryId),
    onSuccess: () => {
      invalidate();
      toast.success('Follow-up marked done.');
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : 'Failed to complete follow-up.'),
  });

  const toggleFollowUpDone = useMutation({
    mutationFn: ({ id, entryId }: { id: string; entryId: string }) =>
      services.customers.toggleFollowUpDone(actor, id, entryId),
    onSuccess: () => invalidate(),
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : 'Failed to update follow-up.'),
  });

  return {
    createCustomer,
    updateCustomer,
    addFollowUp,
    completeFollowUp,
    toggleFollowUpDone,
  };
}

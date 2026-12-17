import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import { services } from '@/services';
import type { LeadSortField, LeadStatus } from '@/types';

export function useLeadsList(params: {
  status?: LeadStatus;
  search?: string;
  sortBy?: LeadSortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['leads', 'paged', actor.id, actor.role, params],
    queryFn: () => services.leads.listPaged(actor, params),
  });
}

export function useLeadStatusCounts() {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['lead-status-counts', actor.id, actor.role],
    queryFn: () => services.leads.getStatusCounts(actor),
  });
}

export function useFollowUpsDue(localToday: string) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['leads-followups-due', actor.id, actor.role, localToday],
    queryFn: () => services.leads.getFollowUpsDue(actor, localToday),
  });
}

export function useLeadDetail(id?: string | null) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['lead-detail', actor.id, actor.role, id],
    queryFn: () => services.leads.getById(actor, id!),
    enabled: Boolean(id),
  });
}

export function useLeadMutations() {
  const actor = usePortalUser();
  const qc = useQueryClient();

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['leads'] });
    qc.invalidateQueries({ queryKey: ['lead-detail'] });
    qc.invalidateQueries({ queryKey: ['lead-status-counts'] });
    qc.invalidateQueries({ queryKey: ['leads-followups-due'] });
    qc.invalidateQueries({ queryKey: ['customers'] });
    qc.invalidateQueries({ queryKey: ['customer'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const updateLead = useMutation({
    mutationFn: (vars: { id: string; patch: { status?: 'New' | 'Contacted'; notes?: string } }) =>
      services.leads.update(actor, vars.id, vars.patch),
    onSuccess: () => {
      invalidate();
      toast.success('Lead updated.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update lead.'),
  });

  const closeLead = useMutation({
    mutationFn: (vars: { id: string; reason: string }) =>
      services.leads.close(actor, vars.id, vars.reason),
    onSuccess: () => {
      invalidate();
      toast.success('Lead closed.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to close lead.'),
  });

  const addFollowUp = useMutation({
    mutationFn: (vars: { leadId: string; note: string; due_date: string }) =>
      services.leads.addFollowUp(actor, vars.leadId, {
        note: vars.note,
        due_date: vars.due_date,
      }),
    onSuccess: () => {
      invalidate();
      toast.success('Follow-up scheduled.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to add follow-up.'),
  });

  const completeFollowUp = useMutation({
    mutationFn: (followUpId: string) => services.leads.completeFollowUp(actor, followUpId),
    onSuccess: () => {
      invalidate();
      toast.success('Follow-up marked done.');
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : 'Failed to complete follow-up.'),
  });

  const convertLead = useMutation({
    mutationFn: (vars: {
      leadId: string;
      customerInput: {
        full_name: string;
        phone: string;
        email?: string;
        address: string;
        national_id_number: string;
      };
    }) => services.leads.convertToCustomer(actor, vars.leadId, vars.customerInput),
    onSuccess: () => {
      invalidate();
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : 'Failed to convert lead.'),
  });

  return {
    updateLead,
    closeLead,
    addFollowUp,
    completeFollowUp,
    convertLead,
  };
}

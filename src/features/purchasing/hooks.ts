import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import { services } from '@/services';
import type {
  Attachment,
  PaymentMethod,
  POStatus,
  PurchaseOrderSortField,
  ReceivingSortField,
  Supplier,
  SupplierSortField,
} from '@/types';

export function useSuppliersList(params: {
  search?: string;
  status?: 'all' | 'active' | 'deactivated';
  sortBy?: SupplierSortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['suppliers', 'paged', actor.id, actor.role, params],
    queryFn: () => services.purchasing.listSuppliersPaged(actor, params),
  });
}

export function useAllSuppliers(enabled = true) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['suppliers', 'all', actor.id, actor.role],
    queryFn: () => services.purchasing.listSuppliers(actor),
    enabled,
  });
}

export function useSupplierDetail(id?: string) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['supplier', id, actor.id, actor.role],
    queryFn: () => services.purchasing.getSupplierById(actor, id!),
    enabled: Boolean(id),
  });
}

export function usePurchasingLookups(enabled = true) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['purchasing-lookups', actor.id, actor.role],
    queryFn: () => services.purchasing.getPurchasingLookups(actor),
    enabled,
  });
}

export function usePurchaseOrdersList(params: {
  status?: POStatus;
  supplierId?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  sortBy?: PurchaseOrderSortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['purchase-orders', 'paged', actor.id, actor.role, params],
    queryFn: () => services.purchasing.listPOsPaged(actor, params),
  });
}

export function usePurchaseOrderDetail(id?: string) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['purchase-order', id, actor.id, actor.role],
    queryFn: () => services.purchasing.getPOById(actor, id!),
    enabled: Boolean(id),
  });
}

export function useReceivingQueue(params: {
  status?: 'Ordered' | 'In Transit';
  supplierId?: string;
  search?: string;
  sortBy?: ReceivingSortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['receiving', 'paged', actor.id, actor.role, params],
    queryFn: () => services.purchasing.listReceivingQueuePaged(actor, params),
  });
}

export function useReceivingFilterOptions() {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['receiving', 'filter-options', actor.id, actor.role],
    queryFn: () => services.purchasing.getReceivingFilterOptions(actor),
  });
}

export function usePurchasingMutations() {
  const actor = usePortalUser();
  const qc = useQueryClient();

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['suppliers'] });
    qc.invalidateQueries({ queryKey: ['supplier'] });
    qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    qc.invalidateQueries({ queryKey: ['purchase-order'] });
    qc.invalidateQueries({ queryKey: ['receiving'] });
    qc.invalidateQueries({ queryKey: ['motorcycles'] });
    qc.invalidateQueries({ queryKey: ['motorcycle'] });
    qc.invalidateQueries({ queryKey: ['motorcycle-events'] });
    qc.invalidateQueries({ queryKey: ['inventory-lookups'] });
    qc.invalidateQueries({ queryKey: ['purchasing-lookups'] });
    qc.invalidateQueries({ queryKey: ['public-motorcycles'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['reports'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const createSupplier = useMutation({
    mutationFn: (input: Omit<Supplier, 'id' | 'created_at' | 'is_active' | 'attachments'>) =>
      services.purchasing.createSupplier(actor, input),
    onSuccess: () => {
      invalidateAll();
      toast.success('Supplier created.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to create supplier.'),
  });

  const updateSupplier = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: Partial<Omit<Supplier, 'id' | 'created_at' | 'attachments'>>;
    }) => services.purchasing.updateSupplier(actor, id, patch),
    onSuccess: () => {
      invalidateAll();
      toast.success('Supplier updated.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update supplier.'),
  });

  const deactivateSupplier = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      services.purchasing.deactivateSupplier(actor, id, reason),
    onSuccess: () => {
      invalidateAll();
      toast.success('Supplier deactivated.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to deactivate supplier.'),
  });

  const reactivateSupplier = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      services.purchasing.reactivateSupplier(actor, id, reason),
    onSuccess: () => {
      invalidateAll();
      toast.success('Supplier reactivated.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to reactivate supplier.'),
  });

  const addSupplierAttachment = useMutation({
    mutationFn: ({
      id,
      attachment,
    }: {
      id: string;
      attachment: Omit<Attachment, 'id' | 'uploaded_by' | 'uploaded_at'>;
    }) => services.purchasing.addSupplierAttachment(actor, id, attachment),
    onSuccess: () => {
      invalidateAll();
      toast.success('Document attached.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Attachment failed.'),
  });

  const createPO = useMutation({
    mutationFn: (input: Parameters<typeof services.purchasing.createPO>[1]) =>
      services.purchasing.createPO(actor, input),
    onSuccess: (created) => {
      invalidateAll();
      toast.success(`PO ${created.po_number} created (${created.total_units} unit(s) ordered).`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to create purchase order.'),
  });

  const updatePO = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: Parameters<typeof services.purchasing.updatePO>[2];
    }) => services.purchasing.updatePO(actor, id, patch),
    onSuccess: () => {
      invalidateAll();
      toast.success('Purchase order updated.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update purchase order.'),
  });

  const markPOInTransit = useMutation({
    mutationFn: (id: string) => services.purchasing.markPOInTransit(actor, id),
    onSuccess: () => {
      invalidateAll();
      toast.success('Purchase order and ordered units marked In Transit.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update status.'),
  });

  const cancelPO = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      services.purchasing.cancelPO(actor, id, reason),
    onSuccess: () => {
      invalidateAll();
      toast.success('Purchase order cancelled.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Cannot cancel purchase order.'),
  });

  const addPOAttachment = useMutation({
    mutationFn: ({
      poId,
      attachment,
    }: {
      poId: string;
      attachment: Omit<Attachment, 'id' | 'uploaded_by' | 'uploaded_at'>;
    }) => services.purchasing.addPOAttachment(actor, poId, attachment),
    onSuccess: () => {
      invalidateAll();
      toast.success('Document attached.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Attachment failed.'),
  });

  const recordSupplierPayment = useMutation({
    mutationFn: (input: {
      supplier_id: string;
      po_id: string;
      amount: number;
      method: PaymentMethod;
      reference_no?: string;
      paid_at?: string;
      note?: string;
    }) => services.purchasing.recordSupplierPayment(actor, input),
    onSuccess: () => {
      invalidateAll();
      toast.success('Supplier payment recorded.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Payment failed.'),
  });

  const markBikeInTransit = useMutation({
    mutationFn: ({ bikeId, note }: { bikeId: string; note?: string }) =>
      services.purchasing.markBikeInTransit(actor, bikeId, note),
    onSuccess: () => {
      invalidateAll();
      toast.success('Motorcycle marked In Transit.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Action failed.'),
  });

  const receiveBike = useMutation({
    mutationFn: ({
      bikeId,
      input,
    }: {
      bikeId: string;
      input: Parameters<typeof services.purchasing.receiveBike>[2];
    }) => services.purchasing.receiveBike(actor, bikeId, input),
    onSuccess: (bike) => {
      invalidateAll();
      toast.success(`Received ${bike.vin} into In Stock.`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Receiving failed.'),
  });

  return {
    createSupplier,
    updateSupplier,
    deactivateSupplier,
    reactivateSupplier,
    addSupplierAttachment,
    createPO,
    updatePO,
    markPOInTransit,
    cancelPO,
    addPOAttachment,
    recordSupplierPayment,
    markBikeInTransit,
    receiveBike,
  };
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import { services } from '@/services';
import type {
  Attachment,
  BikeBodyType,
  InventorySortField,
  MotorcycleStatus,
} from '@/types';

export function useModels() {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['models', actor.id, actor.role],
    queryFn: () => services.models.list(actor),
  });
}

export function useModelMutations() {
  const actor = usePortalUser();
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['models'] });
    qc.invalidateQueries({ queryKey: ['inventory-lookups'] });
    qc.invalidateQueries({ queryKey: ['motorcycles'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const createModel = useMutation({
    mutationFn: (input: {
      brand: string;
      name: string;
      engine_cc: number;
      default_price: number;
      warranty_months: number;
      body_type?: BikeBodyType;
      photo?: string;
    }) => services.models.create(actor, input),
    onSuccess: () => {
      invalidate();
      toast.success('Motorcycle model created.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to create model.'),
  });

  const updateModel = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: Partial<{
        brand: string;
        name: string;
        engine_cc: number;
        body_type: BikeBodyType;
        default_price: number;
        warranty_months: number;
        photo: string;
      }>;
    }) => services.models.update(actor, id, patch),
    onSuccess: () => {
      invalidate();
      toast.success('Model updated.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update model.'),
  });

  const deactivateModel = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      services.models.deactivate(actor, id, reason),
    onSuccess: () => {
      invalidate();
      toast.success('Model deactivated.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to deactivate model.'),
  });

  const reactivateModel = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      services.models.reactivate(actor, id, reason),
    onSuccess: () => {
      invalidate();
      toast.success('Model reactivated.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to reactivate model.'),
  });

  return { createModel, updateModel, deactivateModel, reactivateModel };
}

export function useMotorcycles(filters?: {
  status?: MotorcycleStatus;
  brand?: string;
  modelId?: string;
  location?: string;
  year?: number;
  search?: string;
}) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['motorcycles', actor.id, actor.role, filters],
    queryFn: () => services.motorcycles.list(actor, filters),
  });
}

export function useInventoryList(params: {
  status?: MotorcycleStatus;
  brand?: string;
  modelId?: string;
  location?: string;
  year?: number;
  search?: string;
  sortBy?: InventorySortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['motorcycles', 'paged', actor.id, actor.role, params],
    queryFn: () => services.motorcycles.listPaged(actor, params),
  });
}

export function useInventoryFilterOptions() {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['motorcycles', 'filter-options', actor.id, actor.role],
    queryFn: () => services.motorcycles.getFilterOptions(actor),
  });
}

export function useInventoryLookups() {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['inventory-lookups', actor.id, actor.role],
    queryFn: () => services.motorcycles.getFormLookups(actor),
  });
}

export function useMotorcycleDetail(id?: string) {
  const actor = usePortalUser();
  return useQuery({
    queryKey: ['motorcycle', id, actor.id, actor.role],
    queryFn: () => services.motorcycles.getById(actor, id!),
    enabled: Boolean(id),
  });
}

export function useMotorcycleMutations() {
  const actor = usePortalUser();
  const qc = useQueryClient();

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['motorcycles'] });
    qc.invalidateQueries({ queryKey: ['motorcycle'] });
    qc.invalidateQueries({ queryKey: ['motorcycle-events'] });
    qc.invalidateQueries({ queryKey: ['inventory-lookups'] });
    qc.invalidateQueries({ queryKey: ['public-motorcycles'] });
    qc.invalidateQueries({ queryKey: ['receiving'] });
    qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    qc.invalidateQueries({ queryKey: ['purchase-order'] });
    qc.invalidateQueries({ queryKey: ['suppliers'] });
    qc.invalidateQueries({ queryKey: ['supplier'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['reports'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const createBike = useMutation({
    mutationFn: (input: Parameters<typeof services.motorcycles.create>[1]) =>
      services.motorcycles.create(actor, input),
    onSuccess: () => {
      invalidate();
      toast.success('Motorcycle added to inventory.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to create motorcycle.'),
  });

  const updateBike = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: Parameters<typeof services.motorcycles.update>[2];
    }) => services.motorcycles.update(actor, id, patch),
    onSuccess: () => {
      invalidate();
      toast.success('Motorcycle updated.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update motorcycle.'),
  });

  const changeStatus = useMutation({
    mutationFn: ({
      id,
      toStatus,
      note,
    }: {
      id: string;
      toStatus: MotorcycleStatus;
      note?: string;
    }) => services.motorcycles.changeStatus(actor, id, toStatus, note),
    onSuccess: () => {
      invalidate();
      toast.success('Lifecycle status updated.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Status transition blocked.'),
  });

  const addAttachment = useMutation({
    mutationFn: ({
      id,
      attachment,
    }: {
      id: string;
      attachment: Omit<Attachment, 'id' | 'uploaded_by' | 'uploaded_at'>;
    }) => services.motorcycles.addAttachment(actor, id, attachment),
    onSuccess: () => {
      invalidate();
      toast.success('Document attached.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to attach document.'),
  });

  return { createBike, updateBike, changeStatus, addAttachment };
}

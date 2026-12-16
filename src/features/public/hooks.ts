import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { services } from '@/services';
import type { LeadSource } from '@/types';

export function useFeaturedMotorcycles(limit = 4) {
  return useQuery({
    queryKey: ['public-motorcycles', 'featured', limit],
    queryFn: () => services.public.getFeaturedMotorcycles(limit),
  });
}

export function usePublicMotorcycles(filters?: {
  brand?: string;
  year?: number;
  minPrice?: number;
  maxPrice?: number;
  status?: 'In Stock' | 'Reserved';
  sort?: 'newest' | 'price_asc' | 'price_desc';
}) {
  return useQuery({
    queryKey: ['public-motorcycles', 'list', filters],
    queryFn: () => services.public.getAvailableMotorcycles(filters),
  });
}

export function usePublicMotorcycleDetail(id?: string) {
  return useQuery({
    queryKey: ['public-motorcycles', 'detail', id],
    queryFn: () => services.public.getMotorcycleById(id!),
    enabled: Boolean(id),
  });
}

export function useSubmitPublicLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      name: string;
      phone: string;
      email?: string;
      source: LeadSource;
      motorcycle_id?: string;
      preferred_date?: string;
      message: string;
    }) => services.public.submitLead(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['leads'] });
      toast.success('Inquiry submitted! Our showroom team will contact you shortly.');
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : 'Unable to submit request.'),
  });
}

import { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LazyMotion, MotionConfig } from 'motion/react';
import { Toaster } from 'sonner';
import { ServiceError } from '@/services/mock/store';
import { useAuthStore } from '@/store/authStore';

const loadMotionFeatures = () =>
  import('@/lib/motionFeatures').then((mod) => mod.default);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 30,
      retry: (failureCount, error) => {
        if (error instanceof ServiceError && error.status >= 400 && error.status < 500) {
          return false;
        }
        return failureCount < 1;
      },
      refetchOnWindowFocus: false,
    },
  },
});

export function AppProviders({ children }: { children: React.ReactNode }) {
  const initialize = useAuthStore((s) => s.initialize);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <LazyMotion features={loadMotionFeatures} strict>
          {children}
          <Toaster
            position="top-right"
            richColors
            toastOptions={{
              className: 'font-sans text-sm',
            }}
          />
        </LazyMotion>
      </MotionConfig>
    </QueryClientProvider>
  );
}

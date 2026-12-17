import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';

/**
 * Clears local and Supabase auth state when a query/RPC returns PGRST301 or 401
 * so PortalRouteGuard routes the user cleanly back to `/portal/login`.
 */
export function handleSupabaseSessionExpired(): void {
  void supabase.auth.signOut().catch(() => undefined);
  useAuthStore
    .getState()
    .markSessionExpired('Your session has expired. Please sign in again.');
}

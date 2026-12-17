import { useAuthStore } from '@/store/authStore';
import { permissions, ROLE_LANDING_ROUTES, ROLE_LABELS } from '@/config/permissions';
import type { SafeUser } from '@/types';

export function useAuth() {
  const user = useAuthStore((s) => s.user);
  const initialized = useAuthStore((s) => s.initialized);
  const sessionExpiredMessage = useAuthStore((s) => s.sessionExpiredMessage);
  const setUser = useAuthStore((s) => s.setUser);
  const clearSessionExpiredMessage = useAuthStore((s) => s.clearSessionExpiredMessage);
  const logout = useAuthStore((s) => s.logout);

  return {
    user,
    initialized,
    sessionExpiredMessage,
    isAuthenticated: Boolean(user),
    role: user?.role,
    roleLabel: user ? ROLE_LABELS[user.role] : undefined,
    landingRoute: user ? ROLE_LANDING_ROUTES[user.role] : '/portal/login',
    setUser,
    clearSessionExpiredMessage,
    logout,
    permissions,
  };
}

/** Asserts authenticated user inside portal-protected routes */
export function usePortalUser(): SafeUser {
  const user = useAuthStore((s) => s.user);
  if (!user) {
    throw new Error('usePortalUser must be used inside an authenticated portal route.');
  }
  return user;
}

import { create } from 'zustand';
import { services } from '@/services';
import type { SafeUser } from '@/types';

interface AuthState {
  user: SafeUser | null;
  initialized: boolean;
  sessionExpiredMessage: string | null;
  setUser: (user: SafeUser | null) => void;
  markSessionExpired: (message?: string) => void;
  clearSessionExpiredMessage: () => void;
  initialize: () => Promise<void>;
  logout: () => Promise<void>;
}

let inFlightInitialize: Promise<void> | null = null;
let unsubscribeAuthChanges: (() => void) | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  initialized: false,
  sessionExpiredMessage: null,

  setUser: (user) =>
    set({
      user,
      initialized: true,
      sessionExpiredMessage: user ? null : get().sessionExpiredMessage,
    }),

  markSessionExpired: (message = 'Your session has expired. Please sign in again.') =>
    set({
      user: null,
      initialized: true,
      sessionExpiredMessage: message,
    }),

  clearSessionExpiredMessage: () => set({ sessionExpiredMessage: null }),

  initialize: async () => {
    if (get().initialized) return;
    if (inFlightInitialize) {
      await inFlightInitialize;
      return;
    }

    inFlightInitialize = (async () => {
      try {
        unsubscribeAuthChanges?.();
        unsubscribeAuthChanges = services.auth.onAuthStateChange((payload) => {
          if (payload.reason === 'SESSION_EXPIRED' || payload.reason === 'PROFILE_INVALID') {
            set({
              user: null,
              initialized: true,
              sessionExpiredMessage:
                payload.errorMessage ?? 'Your session has expired. Please sign in again.',
            });
            return;
          }
          if (payload.reason === 'SIGNED_OUT') {
            set({
              user: null,
              initialized: true,
            });
            return;
          }
          if (payload.user) {
            set({
              user: payload.user,
              initialized: true,
              sessionExpiredMessage: null,
            });
          }
        });

        const result = await services.auth.restoreSession();
        set({
          user: result.user,
          initialized: true,
          sessionExpiredMessage: result.errorMessage ?? null,
        });
      } catch {
        set({
          user: null,
          initialized: true,
        });
      } finally {
        inFlightInitialize = null;
      }
    })();

    await inFlightInitialize;
  },

  logout: async () => {
    try {
      await services.auth.logout();
    } finally {
      set({
        user: null,
        initialized: true,
        sessionExpiredMessage: null,
      });
    }
  },
}));

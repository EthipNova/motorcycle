import { create } from 'zustand';
import { services } from '@/services';
import type { SafeUser } from '@/types';

interface AuthState {
  user: SafeUser | null;
  initialized: boolean;
  setUser: (user: SafeUser | null) => void;
  initialize: () => Promise<void>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  initialized: false,

  setUser: (user) => set({ user, initialized: true }),

  initialize: async () => {
    if (get().initialized) return;
    try {
      const user = await services.auth.getCurrentUser();
      set({ user, initialized: true });
    } catch {
      set({ user: null, initialized: true });
    }
  },

  logout: async () => {
    await services.auth.logout();
    set({ user: null });
  },
}));

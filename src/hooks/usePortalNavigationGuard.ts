import { createContext, useContext } from 'react';

export interface PortalNavigationGuardValue {
  /** Updates whether the active page currently has unsaved changes */
  setHasUnsavedChanges: (dirty: boolean) => void;
  /** Requests navigation to `to`, opening a confirmation prompt if dirty */
  requestGuardedNavigate: (to: string) => void;
}

export const PortalNavigationGuardContext =
  createContext<PortalNavigationGuardValue | null>(null);

export function usePortalNavigationGuard(): PortalNavigationGuardValue | null {
  return useContext(PortalNavigationGuardContext);
}

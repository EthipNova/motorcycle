import type { SafeUser, UserRole } from '@/types';
import { getDb } from './store';

/**
 * TEMPORARY AUTH -> MOCK BRIDGE
 *
 * Keep until individual dealership modules migrate from local mock storage to Supabase.
 * Real Supabase Auth provides a Supabase UUID `id` and profile `full_name` + `role`, while
 * remaining mock services filter (`sold_by === actor.id`) and look up display names against
 * seed IDs (`usr-owner`, `usr-sales`, etc.). This bridge maps unknown Auth UUIDs to the
 * mock seed user ID of the same role while preserving the authenticated user's live
 * `role` and display `name`.
 */
const MOCK_SEED_ID_BY_ROLE: Record<UserRole, string> = {
  owner: 'usr-owner',
  manager: 'usr-manager',
  sales: 'usr-sales',
  cashier: 'usr-cashier',
  storekeeper: 'usr-store',
};

export function bridgeActorForMock(actor: SafeUser): SafeUser {
  const db = getDb();
  const isExistingMockUser = db.users.some((u) => u.id === actor.id);
  if (isExistingMockUser) {
    return actor;
  }

  return {
    ...actor,
    id: MOCK_SEED_ID_BY_ROLE[actor.role],
  };
}

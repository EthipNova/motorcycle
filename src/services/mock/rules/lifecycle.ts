import type { MotorcycleStatus } from '@/types';

export interface StatusTransitionOption {
  status: MotorcycleStatus;
  allowed: boolean;
  reason?: string;
}

const ALL_STATUSES: MotorcycleStatus[] = [
  'Ordered',
  'In Transit',
  'In Stock',
  'Reserved',
  'Sold',
  'Returned',
  'Workshop',
];

const MANUAL_ALLOWED_MAP: Record<MotorcycleStatus, Partial<Record<MotorcycleStatus, boolean>>> = {
  Ordered: { 'In Transit': true, 'In Stock': true },
  'In Transit': { 'In Stock': true },
  'In Stock': { Workshop: true },
  Reserved: {},
  Sold: {},
  Returned: { 'In Stock': true, Workshop: true },
  Workshop: { 'In Stock': true },
};

const DISABLED_EXPLANATIONS: Record<MotorcycleStatus, Partial<Record<MotorcycleStatus, string>>> = {
  Ordered: {
    Ordered: 'Already in Ordered status.',
    Reserved: 'Cannot reserve before bike is received In Stock.',
    Sold: 'Cannot sell before bike is received In Stock.',
    Returned: 'Bike has not been sold yet.',
    Workshop: 'Receive bike into stock before routing to Workshop.',
  },
  'In Transit': {
    Ordered: 'Cannot revert an In Transit shipment back to Ordered.',
    'In Transit': 'Already In Transit.',
    Reserved: 'Receive bike In Stock before reserving for a customer.',
    Sold: 'Receive bike In Stock before selling.',
    Returned: 'Bike has not been sold yet.',
    Workshop: 'Receive bike In Stock before routing to Workshop.',
  },
  'In Stock': {
    Ordered: 'Cannot revert stock back to Ordered.',
    'In Transit': 'Bike has already arrived In Stock.',
    'In Stock': 'Already In Stock.',
    Reserved: 'Reservations are created automatically through the New Sale flow.',
    Sold: 'Sales are completed automatically once full payment is recorded.',
    Returned: 'Only Sold bikes can enter Returned via the Returns module.',
  },
  Reserved: {
    Ordered: 'Cannot revert a Reserved unit.',
    'In Transit': 'Bike is already In Stock and reserved.',
    'In Stock': 'Cancel the active reservation on the Sale page to return to In Stock.',
    Reserved: 'Already Reserved.',
    Sold: 'Record remaining balance on the linked Sale to mark as Sold.',
    Returned: 'Bike must be Sold before a Return can be requested.',
    Workshop: 'Cancel reservation before moving unit to Workshop.',
  },
  Sold: {
    Ordered: 'Sold records cannot revert.',
    'In Transit': 'Sold records cannot revert.',
    'In Stock': 'Use the Returns workflow to process a customer return.',
    Reserved: 'Bike is already Sold.',
    Sold: 'Already Sold.',
    Returned: 'Managed automatically when a Return is approved.',
    Workshop: 'Process an approved Return first, then inspect into Workshop.',
  },
  Returned: {
    Ordered: 'Invalid transition from Returned.',
    'In Transit': 'Invalid transition from Returned.',
    Reserved: 'Inspect bike back to In Stock before creating a new sale.',
    Sold: 'Inspect bike back to In Stock before selling again.',
    Returned: 'Already in Returned queue.',
  },
  Workshop: {
    Ordered: 'Invalid transition from Workshop.',
    'In Transit': 'Invalid transition from Workshop.',
    Reserved: 'Move unit back to In Stock after prep/repair before reserving.',
    Sold: 'Move unit back to In Stock after prep/repair before selling.',
    Returned: 'Bike already left Returned inspection.',
    Workshop: 'Already in Workshop.',
  },
};

const SUPABASE_MANUAL_ALLOWED_MAP: Record<MotorcycleStatus, Partial<Record<MotorcycleStatus, boolean>>> = {
  Ordered: { 'In Transit': true, 'In Stock': true },
  'In Transit': { 'In Stock': true },
  'In Stock': {},
  Reserved: {},
  Sold: {},
  Returned: {},
  Workshop: { 'In Stock': true },
};

const SUPABASE_DISABLED_EXPLANATIONS: Record<
  MotorcycleStatus,
  Partial<Record<MotorcycleStatus, string>>
> = {
  Ordered: {
    Ordered: 'Already in Ordered status.',
    Reserved: 'Handled through Sales and Returns workflows.',
    Sold: 'Handled through Sales and Returns workflows.',
    Returned: 'Handled through Sales and Returns workflows.',
    Workshop: 'Receive bike into stock first; only Ordered -> In Transit / In Stock is manual.',
  },
  'In Transit': {
    Ordered: 'Cannot revert an In Transit shipment back to Ordered.',
    'In Transit': 'Already In Transit.',
    Reserved: 'Handled through Sales and Returns workflows.',
    Sold: 'Handled through Sales and Returns workflows.',
    Returned: 'Handled through Sales and Returns workflows.',
    Workshop: 'Only In Transit -> In Stock is permitted from Inventory.',
  },
  'In Stock': {
    Ordered: 'Cannot revert stock back to Ordered.',
    'In Transit': 'Bike has already arrived In Stock.',
    'In Stock': 'Already In Stock.',
    Reserved: 'Handled through Sales and Returns workflows.',
    Sold: 'Handled through Sales and Returns workflows.',
    Returned: 'Handled through Sales and Returns workflows.',
    Workshop: 'Handled through Sales and Returns workflows (Inventory supports Workshop -> In Stock only).',
  },
  Reserved: {
    Ordered: 'Cannot revert a Reserved unit.',
    'In Transit': 'Bike is already In Stock and reserved.',
    'In Stock': 'Handled through Sales and Returns workflows (cancel reservation in Sales).',
    Reserved: 'Already Reserved.',
    Sold: 'Handled through Sales and Returns workflows.',
    Returned: 'Handled through Sales and Returns workflows.',
    Workshop: 'Handled through Sales and Returns workflows.',
  },
  Sold: {
    Ordered: 'Sold records cannot revert.',
    'In Transit': 'Sold records cannot revert.',
    'In Stock': 'Handled through Sales and Returns workflows.',
    Reserved: 'Handled through Sales and Returns workflows.',
    Sold: 'Already Sold.',
    Returned: 'Handled through Sales and Returns workflows.',
    Workshop: 'Handled through Sales and Returns workflows.',
  },
  Returned: {
    Ordered: 'Handled through Sales and Returns workflows.',
    'In Transit': 'Handled through Sales and Returns workflows.',
    'In Stock': 'Return inspections are handled through Sales and Returns workflows.',
    Reserved: 'Handled through Sales and Returns workflows.',
    Sold: 'Handled through Sales and Returns workflows.',
    Returned: 'Already in Returned status.',
    Workshop: 'Return inspections are handled through Sales and Returns workflows.',
  },
  Workshop: {
    Ordered: 'Invalid transition from Workshop.',
    'In Transit': 'Invalid transition from Workshop.',
    Reserved: 'Handled through Sales and Returns workflows.',
    Sold: 'Handled through Sales and Returns workflows.',
    Returned: 'Handled through Sales and Returns workflows.',
    Workshop: 'Already in Workshop.',
  },
};

export function getStatusTransitionOptions(
  current: MotorcycleStatus,
  mode: 'mock' | 'supabase' = 'mock',
): StatusTransitionOption[] {
  const allowedMap = mode === 'supabase' ? SUPABASE_MANUAL_ALLOWED_MAP : MANUAL_ALLOWED_MAP;
  const explanations = mode === 'supabase' ? SUPABASE_DISABLED_EXPLANATIONS : DISABLED_EXPLANATIONS;
  return ALL_STATUSES.map((target) => {
    const allowed = Boolean(allowedMap[current]?.[target]);
    return {
      status: target,
      allowed,
      reason: allowed
        ? undefined
        : explanations[current]?.[target] ?? 'Transition not permitted by lifecycle rules.',
    };
  });
}

export function isManualTransitionAllowed(
  from: MotorcycleStatus,
  to: MotorcycleStatus,
  mode: 'mock' | 'supabase' = 'mock',
): { allowed: boolean; reason?: string } {
  const opt = getStatusTransitionOptions(from, mode).find((o) => o.status === to);
  return { allowed: Boolean(opt?.allowed), reason: opt?.reason };
}

import { ServiceError } from '@/services/mock/store';
import type { LeadEnrichedDTO, LeadFollowUpDTO, LeadSource, LeadStatus } from '@/types';
import { mapSupabaseError } from './errors';

export type DbLeadSource = 'website_inquiry' | 'book_visit' | 'contact_form';
export type DbLeadStatus = 'new' | 'contacted' | 'converted' | 'closed';

export interface DbLeadAdminRow {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  message: string;
  source: string;
  status: string;
  motorcycle_id: string | null;
  bike_brand: string | null;
  bike_model: string | null;
  bike_color: string | null;
  bike_year: number | null;
  bike_vin: string | null;
  preferred_visit_date: string | null;
  notes: string | null;
  converted_customer_id: string | null;
  closed_reason: string | null;
  next_follow_up_date: string | null;
  next_follow_up_note: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface DbLeadFollowUpRow {
  id: string;
  lead_id: string;
  note: string;
  due_date: string;
  done_at: string | null;
  done_by_name: string | null;
  created_at: string;
}

export type LeadUpdateChanges = Partial<{
  status: 'new' | 'contacted';
  notes: string;
}>;

const DB_TO_UI_SOURCE: Record<string, LeadSource> = {
  website_inquiry: 'Website inquiry',
  book_visit: 'Book a Visit',
  contact_form: 'Contact form',
};

const DB_TO_UI_STATUS: Record<string, LeadStatus> = {
  new: 'New',
  contacted: 'Contacted',
  converted: 'Converted',
  closed: 'Closed',
};

const UI_TO_DB_STATUS: Record<LeadStatus, DbLeadStatus> = {
  New: 'new',
  Contacted: 'contacted',
  Converted: 'converted',
  Closed: 'closed',
};

export function fromDbLeadSource(raw: string): LeadSource {
  return DB_TO_UI_SOURCE[raw.trim().toLowerCase()] ?? 'Website inquiry';
}

export function fromDbLeadStatus(raw: string): LeadStatus {
  return DB_TO_UI_STATUS[raw.trim().toLowerCase()] ?? 'New';
}

export function toDbLeadStatus(status: LeadStatus): DbLeadStatus {
  return UI_TO_DB_STATUS[status];
}

export function formatLeadBikeLabel(
  row: Pick<DbLeadAdminRow, 'bike_brand' | 'bike_model' | 'bike_color' | 'bike_year'>,
): string | undefined {
  const parts = [row.bike_brand, row.bike_model, row.bike_year ? String(row.bike_year) : null].filter(
    Boolean,
  );
  if (parts.length === 0) return undefined;
  return row.bike_color ? `${parts.join(' ')} (${row.bike_color})` : parts.join(' ');
}

export function mapLeadAdminRowToDTO(row: DbLeadAdminRow): LeadEnrichedDTO {
  const notesText = row.notes ?? '';
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    ...(row.email ? { email: row.email } : {}),
    source: fromDbLeadSource(row.source),
    ...(row.motorcycle_id ? { motorcycle_id: row.motorcycle_id } : {}),
    ...(row.preferred_visit_date ? { preferred_date: row.preferred_visit_date } : {}),
    message: row.message,
    status: fromDbLeadStatus(row.status),
    notes: [],
    notes_text: notesText,
    ...(row.next_follow_up_date ? { follow_up_date: row.next_follow_up_date } : {}),
    ...(row.next_follow_up_note ? { next_follow_up_note: row.next_follow_up_note } : {}),
    ...(row.closed_reason ? { close_reason: row.closed_reason } : {}),
    ...(row.converted_customer_id ? { converted_customer_id: row.converted_customer_id } : {}),
    ...(formatLeadBikeLabel(row) ? { bike_label: formatLeadBikeLabel(row) } : {}),
    ...(row.bike_vin ? { bike_vin: row.bike_vin } : {}),
    created_at: row.created_at,
    ...(row.updated_at ? { updated_at: row.updated_at } : {}),
  };
}

export function mapLeadFollowUpRowToDTO(row: DbLeadFollowUpRow): LeadFollowUpDTO {
  return {
    id: row.id,
    lead_id: row.lead_id,
    note: row.note,
    due_date: row.due_date,
    ...(row.done_at ? { done_at: row.done_at } : {}),
    ...(row.done_by_name ? { done_by_name: row.done_by_name } : {}),
    created_at: row.created_at,
  };
}

/**
 * Builds minimal `p_changes` payload for `leads_update`.
 * Only `status` (`new` | `contacted`) and `notes` are supported.
 */
export function buildUpdateLeadChanges(patch: {
  status?: 'New' | 'Contacted';
  notes?: string;
}): LeadUpdateChanges {
  const changes: LeadUpdateChanges = {};

  if (patch.status !== undefined) {
    if (patch.status !== 'New' && patch.status !== 'Contacted') {
      throw new ServiceError(
        'Lead status can only be changed between New and Contacted here.',
        400,
        '23514',
      );
    }
    changes.status = toDbLeadStatus(patch.status) as 'new' | 'contacted';
  }

  if (patch.notes !== undefined) {
    changes.notes = patch.notes.trim();
  }

  return changes;
}

/** Returns YYYY-MM-DD in the user's local timezone (never UTC-shifted ISO). */
export function formatLocalDateISO(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function mapSupabaseLeadError(
  err: unknown,
  onSessionExpired?: () => void,
): ServiceError {
  return mapSupabaseError(err, {
    domainLabel: 'leads',
    recordLabel: 'Lead',
    onSessionExpired,
    validationFallback: 'Validation failed. Check your lead details and try again.',
  });
}

import { Column } from '../types';

// Column ids double as job statuses, so a few are referenced elsewhere (card icons, analytics,
// notifications). 'Offers' keeps its old id so existing offer logic keeps working.
export const DEFAULT_COLUMNS: Column[] = [
  { id: 'Referral Requested', title: 'Referral Requested' },
  { id: 'Applied', title: 'Applied' },
  { id: 'Screening Call', title: 'Screening Call' },
  { id: 'Home Assignment', title: 'Home Assignment' },
  { id: 'Technical Interview', title: 'Technical Interview' },
  { id: 'HR Interview', title: 'HR Interview' },
  { id: 'Offers', title: 'Offer' },
];

export const INTERVIEW_STATUSES = ['Screening Call', 'Home Assignment', 'Technical Interview', 'HR Interview'];

// Stages from the original board that no longer exist, and where their jobs move to.
export const LEGACY_STATUS_MAP: Record<string, string> = {
  'Bookmarked': 'Referral Requested',
  'Technical Assessment': 'Home Assignment',
  'Onsite': 'Technical Interview',
};

export function hasLegacyColumns(columns: Column[]) {
  return columns.some(col => col.id in LEGACY_STATUS_MAP);
}

// New default stages, followed by any custom columns the user added (e.g. Rejected).
export function migrateColumns(columns: Column[]): Column[] {
  const defaultIds = new Set(DEFAULT_COLUMNS.map(col => col.id));
  const custom = columns.filter(col => !(col.id in LEGACY_STATUS_MAP) && !defaultIds.has(col.id));
  return [...DEFAULT_COLUMNS, ...custom];
}

export function isOfferStatus(status: string, title = ''): boolean {
  const s = `${status} ${title}`.toLowerCase();
  return s.includes('offer');
}

export function isClosedStatus(status: string, title = ''): boolean {
  const s = `${status} ${title}`.toLowerCase();
  return (
    s.includes('reject') ||
    s.includes('archive') ||
    s.includes('decline') ||
    s.includes('withdrawn') ||
    s.includes('ghosted') ||
    s.includes('not selected') ||
    s.includes('no reply') ||
    s.includes('no response') ||
    s.includes('closed') ||
    s.includes('failed') ||
    s.includes('dropped')
  );
}

export function isInterviewStatus(status: string, title = ''): boolean {
  if (INTERVIEW_STATUSES.includes(status) || INTERVIEW_STATUSES.includes(title)) return true;
  const s = `${status} ${title}`.toLowerCase();
  return (
    s.includes('interview') ||
    s.includes('screening') ||
    s.includes('assessment') ||
    s.includes('assignment') ||
    s.includes('challenge') ||
    s.includes('test') ||
    s.includes('round') ||
    s.includes('onsite') ||
    s.includes('call') ||
    s.includes('chat')
  );
}

export function isReferralOrLeadStatus(status: string, title = ''): boolean {
  const s = `${status} ${title}`.toLowerCase();
  return s.includes('referral') || s.includes('bookmark') || s.includes('wishlist') || s.includes('lead');
}

export function getActivePipelineColumns(columns?: Column[]): Column[] {
  const list = columns && columns.length > 0 ? columns : DEFAULT_COLUMNS;
  return list.filter(col => !isClosedStatus(col.id, col.title));
}

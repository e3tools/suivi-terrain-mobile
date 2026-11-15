/**
 * Supervision in the app (SC): the same data and decisions as the web dashboard,
 * read live from the same API. Online only: nothing here is queued or cached, so a decision is
 * never taken on old data.
 */
import { formatDate, formatTime, t } from '@/i18n';
import { apiFetch, ApiError, type ReasonCode, type Role, type Visit } from '@/lib/api';

// RdP and admin do not use the app: `(app)/_layout.tsx` sends them to the web dashboard.
export const SUPERVISOR_ROLES: Role[] = ['sc'];
export const canSupervise = (role: Role | undefined | null) => !!role && SUPERVISOR_ROLES.includes(role);
/** Positions are confirmed by the SC of the commune or an admin (same rule as the dashboard). */
export const canConfirmPositions = (role: Role | undefined | null) => role === 'sc' || role === 'admin';

export type TeamStatus = 'on_track' | 'over_threshold' | 'unverified' | 'paused';

export type TeamRow = {
  user_id: string;
  full_name: string;
  role: Role;
  days_since: number;
  last_verified_on: string | null;
  threshold_days: number | null;
  flagged: boolean;
  paused: boolean;
  paused_until: string | null;
  verified_last_4_weeks: number;
  worksites_visited: number;
  worksites_assigned: number;
  median_time_on_site_s: number | null;
  short_visits_4w: number;
  awaiting_review: number;
  status: TeamStatus;
};

export type TeamPresence = {
  today: string;
  thresholds: Partial<Record<Role, number>>;
  review_sla_hours: number;
  stats: {
    over_threshold: number;
    awaiting_review: number;
    oldest_review_at: string | null;
    worksites_visited_7d: number;
    active_worksites: number;
    paused: number;
    next_resume_on: string | null;
    pending_positions?: number;
  };
  rows: TeamRow[];
};

export type VisitEvent = {
  event: string;
  from_state: string | null;
  to_state: string | null;
  reason: string | null;
  actor: string | null;
  at: string;
  note: string | null;
};

/** A visit as a supervisor sees it: whose it is, plus the evidence the dashboard shows. */
export type SupervisedVisit = Omit<Visit, 'flags'> & {
  user: { id: string; full_name: string; role: Role; device_class: 'issued' | 'personal' };
  short_visit?: boolean;
  forms?: { kind: 'record' | 'response'; name: string; label?: string }[];
  flags: { kind: string; detail: Record<string, unknown>; raised_at?: string }[];
  field_reason_code: ReasonCode | null;
  client_captured_at?: string | null;
  queued_submission?: boolean;
  events?: VisitEvent[];
};

export type Resolution = 'verified' | 'missed';

export type CoordinateCapture = {
  id: string;
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
  captured_by: string;
  captured_at: string;
  visit_id: string | null;
  has_photo: boolean;
  status: string;
};

export type PendingCoordinates = {
  count: number;
  worksites_without_coordinate: number;
  without_capture?: { id: string; name: string; village: string }[];
  results: {
    worksite: { id: string; name: string; village: { id: string; name: string }; tolerance_m: number };
    captures: CoordinateCapture[];
    spread_m: number;
  }[];
};

const post = <T>(path: string, body?: unknown) =>
  apiFetch<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

export const supervision = {
  team: () => apiFetch<TeamPresence>('/team/presence/'),
  reviewQueue: () => apiFetch<SupervisedVisit[]>('/review/queue/'),
  visit: (id: string) => apiFetch<SupervisedVisit>(`/visits/${id}/`),
  /** BR-10: a human decides whether an unverified visit counts. */
  resolve: (id: string, resolution: Resolution, note = '') =>
    post<SupervisedVisit>(`/review/${id}/`, { resolution, note }),
  pendingPositions: () => apiFetch<PendingCoordinates>('/coordinates/pending/'),
  decidePosition: (captureId: string, decision: 'confirm' | 'reject') =>
    post<unknown>(`/coordinates/${captureId}/${decision}/`),
};

export const formatDateTime = (iso: string) => `${formatDate(iso)} · ${formatTime(iso)}`;
export const formatMetres = (value: number | null | undefined) =>
  value == null ? '—' : t('common.metres', { count: Math.round(value) });

export const isMock = (v: SupervisedVisit) => v.unverified_reason === 'mock_location';

/** What failed, in words (same wording as the dashboard). */
export function failureText(v: SupervisedVisit): string {
  switch (v.unverified_reason) {
    case 'location_failed':
      if (v.checkin.lat == null) return t('supervision.failure.location_failed_nofix');
      if (v.checkin.distance_m != null)
        return t('supervision.failure.location_failed_distance', {
          distance: formatMetres(v.checkin.distance_m),
          accuracy: formatMetres(v.checkin.accuracy_m),
        });
      return t('supervision.failure.location_failed');
    case null:
      return '';
    default:
      return t(`supervision.failure.${v.unverified_reason}`);
  }
}

/** The reason the agent gave, or a note that none was given yet. */
export function reasonText(v: SupervisedVisit): string {
  if (!v.field_reason_code) return t('supervision.review.noReasonYet');
  const reason = t(`exception.reasons.${v.field_reason_code}`);
  return v.field_reason
    ? t('supervision.review.reasonGivenNote', { reason, note: v.field_reason })
    : t('supervision.review.reasonGiven', { reason });
}

/** Supporting evidence a reviewer weighs (photo, time on site). */
export function evidenceText(v: SupervisedVisit): string | null {
  const hasTime = v.time_on_site_s != null && v.time_on_site_s > 0;
  if (v.has_photo && hasTime) return t('supervision.review.photoAndTime');
  if (v.has_photo) return t('supervision.review.photoOnly');
  if (hasTime) return t('supervision.review.timeOnly');
  return null;
}

/** A message for a failed decision; the server's own reasons first. */
export function decisionError(error: unknown): string {
  if (error instanceof ApiError) {
    const body = error.body as Record<string, unknown> | null;
    const code = body && typeof body === 'object' ? body.code : undefined;
    if (code === 'not_awaiting_review' || (Array.isArray(code) && code[0] === 'not_awaiting_review'))
      return t('supervision.review.errorNotAwaiting');
    if (body && typeof body === 'object' && 'note' in body) return t('supervision.review.errorNoteRequired');
    if (error.status === 403) return t('supervision.errorForbidden');
    return t('common.unknownError');
  }
  return t('common.networkError');
}

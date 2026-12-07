import { fetch as expoFetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

import { API_BASE, API_URL } from '@/lib/config';
import type { PushItem, PushResult, SyncPayload } from '@/lib/forms/types';
import * as storage from '@/lib/secure-storage';

const ACCESS_KEY = 'auth.access';
const REFRESH_KEY = 'auth.refresh';

export type Role =
  | 'ft'
  | 'fc'
  | 'sc'
  | 'regional_specialist'
  | 'national_specialist'
  | 'rdp'
  | 'admin';

export type User = {
  id: string;
  username: string;
  full_name: string;
  email: string;
  role: Role;
  commune: string | null;
  region: string | null;
  supervisor: string | null;
  device_class: 'issued' | 'personal';
  onboarded_on: string;
  preferred_language: string;
};

export type Village = { id: string; name: string };

/** "Village · Arrondissement": tells apart sites that share a short name (Brice, 4 Dec 2026). */
export function placeLabel(site: { village: { name: string }; arrondissement?: string | null }): string {
  return site.arrondissement ? `${site.village.name} · ${site.arrondissement}` : site.village.name;
}

export type Worksite = {
  id: string;
  name: string;
  code: string;
  village: Village;
  /** The unit between the village and its commune, when there is one; absent on older servers. */
  arrondissement?: string | null;
  commune: string;
  latitude: number | null;
  longitude: number | null;
  tolerance_m: number;
  is_high_risk: boolean;
  is_provisional: boolean;
  has_coordinate: boolean;
  last_verified_on: string | null;
  days_since_last_visit: number | null;
  /** The signed-in user's own latest visit here, in any state. */
  my_last_visit_at: string | null;
  my_last_visit_state: VisitState | null;
  my_visits_today: number;
  /** The sub-project record (form 1) describing this site; absent on older servers. */
  record_id?: number | null;
  record_client_uuid?: string | null;
};

export type NearbyWorksite = Worksite & {
  distance_m: number | null;
  my_recent_visit_on: string | null;
  rotation_repeat: boolean;
};

export type VisitState = 'in_progress' | 'verified' | 'unverified' | 'missed' | 'cancelled';
export type UnverifiedReason =
  | 'location_failed'
  | 'no_checkout'
  | 'mock_location'
  | 'no_coordinate'
  | 'no_photo'
  | 'time_unproven'
  | 'form_missing';
export type ReasonCode =
  | 'battery_died'
  | 'no_network'
  | 'forgot'
  | 'app_closed'
  | 'no_location_fix'
  | 'other';
export type WorksProgress = 'on_schedule' | 'minor_delay' | 'stopped';

export type Visit = {
  id: string;
  worksite: { id: string; name: string; code: string; village: Village; is_high_risk: boolean; has_coordinate: boolean };
  state: VisitState;
  unverified_reason: UnverifiedReason | null;
  checked_in_at: string;
  checked_out_at: string | null;
  time_on_site_s: number | null;
  checkin: { lat: number | null; lng: number | null; accuracy_m: number | null; distance_m: number | null };
  is_mock_location: boolean;
  has_photo: boolean;
  /** The agent's selfie on the site; absent on servers and visits from before it existed. */
  has_selfie?: boolean;
  auto_closed: boolean;
  status: {
    works_progress: WorksProgress;
    issue_reported: boolean;
    issue_description?: string | null;
    note: string | null;
  } | null;
  checkout: { lat: number; lng: number } | null;
  flags: { kind: string; detail: Record<string, unknown> }[];
  field_reason_code: ReasonCode | null;
  field_reason: string | null;
  awaiting_review: boolean;
  needs_reason: boolean;
  resolved_by: string | null;
  resolved_at: string | null;
  resolution_note: string | null;
  cancelled_at?: string | null;
  cancel_note?: string | null;
};

export type VisitPage = { count: number; limit: number; offset: number; results: Visit[] };

export type Presence = {
  days_since: number;
  last_verified_on: string | null;
  threshold_days: number | null;
  flagged: boolean;
  paused: boolean;
  paused_until: string | null;
  verified_last_4_weeks: number;
};

export type QuotaStatus = 'met' | 'ok' | 'at_risk' | 'failing';

export type Quota =
  | {
      kind: 'regional';
      status: QuotaStatus;
      window_start: string;
      window_end: string;
      visits_in_window: number;
      last_verified_on: string | null;
      due_by: string;
      days_left: number;
      history_met: number;
      history_missed: number;
    }
  | {
      kind: 'national';
      status: QuotaStatus;
      year: number;
      month: number;
      longest_mission_days: number;
      field_days_in_month: number;
      remaining_working_days: number;
    };

export type Health = { status: string; server_time: string; clock_anchor?: string };

/** Trusted-clock evidence sent with a check-in or check-out (src/lib/trusted-clock.ts). No wall-clock time. */
export type ClockEvidence = {
  anchor: string;
  anchor_elapsed_ms: number;
  anchor_boot_id: string;
  elapsed_ms: number;
  boot_id: string;
};

export type CheckOutBody = {
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  idempotency_key: string;
  clock?: ClockEvidence;
  /** When the phone queued it: a signal for the server, never used as the time. */
  client_captured_at?: string;
  /** Why no form was saved during the visit; the visit then goes to review. */
  form_missing_note?: string;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    public body: unknown,
  ) {
    super(`API request failed with status ${status}`);
  }

  get code(): string | undefined {
    return (this.body as { code?: string } | null)?.code;
  }
}

/** The request never reached the server (or no response came back). Safe to retry. */
export class NetworkError extends Error {}

export async function saveTokens(access: string, refresh?: string) {
  await storage.setItem(ACCESS_KEY, access);
  if (refresh) await storage.setItem(REFRESH_KEY, refresh);
}

export async function clearTokens() {
  await Promise.all([storage.deleteItem(ACCESS_KEY), storage.deleteItem(REFRESH_KEY)]);
}

/** For images served behind auth (visit photos): the current access token. */
export async function accessToken() {
  return storage.getItem(ACCESS_KEY);
}

export function photoUrl(visitId: string, kind: 'photo' | 'selfie' = 'photo') {
  return `${API_BASE}/visits/${visitId}/${kind}/`;
}

/** Absolute URL of a form attachment (the API returns site-relative paths). */
export function attachmentUrl(path: string) {
  return `${API_URL}${path}`;
}

export async function hasSession() {
  return (await storage.getItem(REFRESH_KEY)) !== null;
}

type FetchImpl = (url: string, init: RequestInit) => Promise<Response>;

async function request<T>(
  path: string,
  init: RequestInit = {},
  token?: string | null,
  fetchImpl: FetchImpl = fetch,
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (!init.method || init.method === 'GET') {
    // Ask proxies for a fresh answer: one in front of the production server kept GET answers for
    // minutes, so a site just created was missing from the lists (field test, 10 Nov).
    headers.set('Cache-Control', 'no-cache');
    headers.set('Pragma', 'no-cache');
  }

  let response: Response;
  try {
    response = await fetchImpl(`${API_BASE}${path}`, { ...init, headers });
  } catch (error) {
    // Keep the platform's reason: it is shown in the sync details to diagnose field problems.
    throw new NetworkError(error instanceof Error ? error.message : 'network');
  }
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, body);
  return body as T;
}

let refreshing: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refresh = await storage.getItem(REFRESH_KEY);
  if (!refresh) return null;
  try {
    const tokens = await request<{ access: string; refresh?: string }>('/auth/token/refresh/', {
      method: 'POST',
      body: JSON.stringify({ refresh }),
    });
    await saveTokens(tokens.access, tokens.refresh);
    return tokens.access;
  } catch (error) {
    if (error instanceof ApiError) await clearTokens();
    throw error;
  }
}

/** Authenticated request; refreshes the access token once on 401. */
export async function apiFetch<T>(path: string, init: RequestInit = {}, fetchImpl?: FetchImpl): Promise<T> {
  const access = await storage.getItem(ACCESS_KEY);
  try {
    return await request<T>(path, init, access, fetchImpl);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    refreshing ??= refreshAccessToken().finally(() => (refreshing = null));
    const newAccess = await refreshing;
    if (!newAccess) throw error;
    return request<T>(path, init, newAccess, fetchImpl);
  }
}

const post = <T>(path: string, body?: unknown) =>
  apiFetch<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

export type CheckInPayload = {
  /** Omitted for a site just identified with form 1 (maybe offline): the record stands for it. */
  worksite_id?: string;
  record_client_uuid?: string;
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  capture_token: string;
  selfie_capture_token?: string;
  is_mock_location: boolean;
  idempotency_key: string;
  client_captured_at?: string;
  clock?: ClockEvidence;
};

export const api = {
  health: () => request<Health>('/health/'),

  async login(username: string, password: string) {
    const tokens = await request<{ access: string; refresh: string }>('/auth/token/', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    await saveTokens(tokens.access, tokens.refresh);
  },

  async logout() {
    const refresh = await storage.getItem(REFRESH_KEY);
    await clearTokens();
    if (refresh) {
      await request('/auth/logout/', { method: 'POST', body: JSON.stringify({ refresh }) }).catch(
        () => undefined,
      );
    }
  },

  me: () => apiFetch<User>('/auth/me/'),
  presence: () => apiFetch<Presence>('/me/presence/'),
  quota: () => apiFetch<Quota>('/me/quota/'),
  myWorksites: () => apiFetch<Worksite[]>('/me/worksites/'),
  myVisits: () => apiFetch<Visit[]>('/me/visits/'),
  openVisit: () => apiFetch<Visit | null>('/me/visits/open/'),
  history: (offset = 0, worksiteId?: string, limit = 20) => {
    const params = new URLSearchParams({ offset: String(offset), limit: String(limit) });
    if (worksiteId) params.set('worksite', worksiteId);
    return apiFetch<VisitPage>(`/me/visits/history/?${params}`);
  },
  visit: (id: string) => apiFetch<Visit>(`/visits/${id}/`),
  nearby: (lat: number, lng: number, radius?: number, exclude?: string) => {
    const params = new URLSearchParams({ lat: String(lat), lng: String(lng) });
    if (radius) params.set('radius_m', String(radius));
    if (exclude) params.set('exclude', exclude);
    return apiFetch<NearbyWorksite[]>(`/worksites/nearby/?${params}`);
  },
  villages: () => apiFetch<Village[]>('/villages/'),
  createProvisionalWorksite: (name: string, village_id: string) =>
    post<Worksite>('/worksites/provisional/', { name, village_id }),
  captureToken: () => post<{ token: string; expires_at: string }>('/photos/capture-token/'),
  async uploadPhoto(captureToken: string, uri: string) {
    const form = new FormData();
    form.append('capture_token', captureToken);
    if (Platform.OS === 'web') {
      form.append('file', await (await fetch(uri)).blob(), 'arrival.jpg');
      return apiFetch<{ photo_id: string }>('/photos/', { method: 'POST', body: form });
    }
    // Expo's upload path for SDK 57: an expo-file-system File (a Blob) sent with expo/fetch.
    // React Native's legacy `{ uri, name, type }` object failed silently on device.
    form.append('file', new File(uri) as unknown as Blob, 'arrival.jpg');
    return apiFetch<{ photo_id: string }>(
      '/photos/',
      { method: 'POST', body: form },
      expoFetch as unknown as FetchImpl,
    );
  },
  checkIn: (payload: CheckInPayload) => post<Visit>('/visits/check-in/', payload),

  // MIS forms (offline-first; see src/lib/forms).
  formsSync: (since?: string | null) =>
    apiFetch<SyncPayload>(`/forms/sync/${since ? `?since=${encodeURIComponent(since)}` : ''}`),
  formsPush: (items: PushItem[]) =>
    post<{ server_time: string; results: PushResult[] }>('/forms/push/', { items }),
  async uploadFormFile(file: {
    client_uuid: string;
    kind: 'record' | 'response';
    owner_id: number;
    field_name: string;
    uri: string;
  }) {
    const form = new FormData();
    form.append('client_uuid', file.client_uuid);
    form.append('kind', file.kind);
    form.append('owner_id', String(file.owner_id));
    form.append('field_name', file.field_name);
    if (Platform.OS === 'web') {
      form.append('file', await (await fetch(file.uri)).blob(), 'photo.jpg');
      return apiFetch<{ status: string; id: number }>('/forms/attachments/', { method: 'POST', body: form });
    }
    form.append('file', new File(file.uri) as unknown as Blob, 'photo.jpg');
    return apiFetch<{ status: string; id: number }>(
      '/forms/attachments/',
      { method: 'POST', body: form },
      expoFetch as unknown as FetchImpl,
    );
  },
  submitStatus: (visitId: string, body: StatusBody) =>
    post(`/visits/${visitId}/status/`, body),
  checkOut: (visitId: string, body: CheckOutBody) => post<Visit>(`/visits/${visitId}/check-out/`, body),
  submitReason: (visitId: string, reason_code: ReasonCode, note?: string) =>
    post<Visit>(`/visits/${visitId}/reason/`, { reason_code, note }),
  cancelVisit: (visitId: string, note: string) => post<Visit>(`/visits/${visitId}/cancel/`, { note }),
};

/** The worksite status sent during a visit (Story 2.5). `issue_description` is required by the app when an issue is reported. */
export type StatusBody = {
  works_progress: WorksProgress;
  issue_reported: boolean;
  issue_description?: string;
  note?: string;
};

export type ProgrammeConfig = { max_accuracy_m: number; review_sla_hours: number; nearby_radius_m: number };

let configCache: ProgrammeConfig | null = null;

/** Programme settings the app displays (tolerances, SLA). Cached for the session. */
export async function programmeConfig(): Promise<ProgrammeConfig> {
  // Kept on the phone too, so the nearby radius and accuracy limit are right offline.
  const { cached } = await import('@/lib/offline-cache');
  configCache ??= (await cached('programme-config', () => apiFetch<ProgrammeConfig>('/config/programme/'))).data;
  return configCache;
}

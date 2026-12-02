import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';

import { api, ApiError, NetworkError, type Visit } from '@/lib/api';
import { setCapturedPhoto, setCapturedSelfie, setCurrentVisit, type CurrentVisit } from '@/lib/current-visit';
import type { Fix } from '@/lib/location';
import { isVisit, setCaptureToken, submit } from '@/lib/queue';
import { clockEvidence } from '@/lib/trusted-clock';

export type WorksiteRef = CurrentVisit['worksite'];

export function newLocalId() {
  return Crypto.randomUUID();
}

/**
 * Request the capture token before the camera opens (BR-11), then open the in-app camera.
 * If the phone is offline the camera still opens; the queue fetches a token when it can.
 */
export async function openCamera(localId: string, slot: 'site' | 'selfie' = 'site') {
  try {
    const { token } = await api.captureToken();
    await setCaptureToken(localId, token, slot);
  } catch (error) {
    if (!(error instanceof NetworkError)) throw error;
  }
  if (slot === 'selfie') {
    setCapturedSelfie(null);
    router.push({ pathname: '/camera', params: { purpose: 'selfie' } });
  } else {
    setCapturedPhoto(null);
    router.push('/camera');
  }
}

export class CheckInRejected extends Error {
  constructor(public cause: ApiError) {
    super(cause.code ?? 'rejected');
  }
}

/**
 * Record the arrival. A failed location check never blocks it: the server stores the
 * visit as unverified and the flow continues. Returns the server's visit, or null if queued.
 * Two arrival photos travel with it: the agent's selfie on the site and the site itself.
 */
export async function performCheckIn({
  localId,
  worksite,
  fix,
  photoUri,
  selfieUri,
}: {
  localId: string;
  worksite: WorksiteRef;
  fix: Fix | null;
  photoUri: string;
  selfieUri: string;
}): Promise<Visit | null> {
  const checkinKey = Crypto.randomUUID();
  // A site just identified with form 1 may not be on the server yet: its record stands for it.
  const recordKey = worksite.id.startsWith('record:') ? worksite.id.slice('record:'.length) : null;
  const outcome = await submit<Visit | ApiError>({
    kind: 'check_in',
    localId,
    selfie: true,
    payload: {
      ...(recordKey ? { record_client_uuid: recordKey } : { worksite_id: worksite.id }),
      lat: fix?.lat ?? null,
      lng: fix?.lng ?? null,
      accuracy_m: fix?.accuracy_m ?? null,
      is_mock_location: fix?.mocked ?? false,
      idempotency_key: checkinKey,
      // When the agent tapped, provable by the server if this reaches it late (trusted clock).
      clock: await clockEvidence(),
    },
  });
  if (!outcome.queued && outcome.result instanceof ApiError) throw new CheckInRejected(outcome.result);
  await submit({ kind: 'photo', localId, uri: photoUri });
  await submit({ kind: 'photo', localId, uri: selfieUri, slot: 'selfie' });
  setCapturedPhoto(null);
  setCapturedSelfie(null);

  const visit = !outcome.queued && isVisit(outcome.result) ? outcome.result : null;
  await setCurrentVisit({
    localId,
    worksite,
    checkinKey,
    arrivedAt: new Date().toISOString(),
    serverArrivedAt: visit?.checked_in_at,
    state: visit?.state,
    unverifiedReason: visit?.unverified_reason ?? null,
    queued: visit === null,
  });
  return visit;
}

/** Route params for the arrival screen. Every screen that starts a visit goes through here. */
export function arrivalParams(worksite: {
  id: string;
  name: string;
  village: { name: string };
  has_coordinate: boolean;
  is_high_risk: boolean;
  latitude: number | null;
  longitude: number | null;
  tolerance_m: number;
  my_visits_today?: number;
  my_last_visit_at?: string | null;
  my_last_visit_state?: string | null;
  record_id?: number | null;
  record_client_uuid?: string | null;
}) {
  return {
    worksiteId: worksite.id,
    name: worksite.name,
    village: worksite.village.name,
    hasCoordinate: worksite.has_coordinate ? '1' : '0',
    highRisk: worksite.is_high_risk ? '1' : '0',
    lat: worksite.latitude != null ? String(worksite.latitude) : '',
    lng: worksite.longitude != null ? String(worksite.longitude) : '',
    tolerance: String(worksite.tolerance_m),
    todayAt: worksite.my_visits_today && worksite.my_last_visit_at ? worksite.my_last_visit_at : '',
    todayState: worksite.my_visits_today ? (worksite.my_last_visit_state ?? '') : '',
    recordId: worksite.record_id != null ? String(worksite.record_id) : '',
    recordUuid: worksite.record_client_uuid ?? '',
  };
}

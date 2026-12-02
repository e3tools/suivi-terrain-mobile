/** The visit the user is on right now, so the flow survives an app restart. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type { StatusBody, UnverifiedReason, Visit } from '@/lib/api';

const KEY = 'current-visit.v1';

export type CurrentVisit = {
  localId: string;
  worksite: {
    id: string;
    name: string;
    village: string;
    has_coordinate: boolean;
    is_high_risk: boolean;
    /** Sub-project record describing the site (server id / client uuid), if any. */
    record_id?: number | null;
    record_client_uuid?: string | null;
  };
  /** The check-in's idempotency key: forms saved during the visit carry it (server links them). */
  checkinKey?: string;
  /** Device time, for display only. The server records its own time. */
  arrivedAt: string;
  serverArrivedAt?: string;
  state?: Visit['state'];
  unverifiedReason?: UnverifiedReason | null;
  queued: boolean;
  status?: StatusBody;
};

let current: CurrentVisit | null = null;
let loaded = false;
const listeners = new Set<() => void>();

export async function loadCurrentVisit() {
  if (!loaded) {
    const raw = await AsyncStorage.getItem(KEY);
    current = raw ? JSON.parse(raw) : null;
    loaded = true;
    listeners.forEach((l) => l());
  }
  return current;
}

export async function setCurrentVisit(next: CurrentVisit | null) {
  current = next;
  loaded = true;
  if (next) await AsyncStorage.setItem(KEY, JSON.stringify(next));
  else await AsyncStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

export async function updateCurrentVisit(patch: Partial<CurrentVisit>) {
  if (current) await setCurrentVisit({ ...current, ...patch });
}

export function useCurrentVisit() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}

/** Photo captured on the camera screen, handed back to the screen that opened it. */
let pendingPhoto: string | null = null;
const photoListeners = new Set<() => void>();

export function setCapturedPhoto(uri: string | null) {
  pendingPhoto = uri;
  photoListeners.forEach((l) => l());
}

/** The agent's selfie on the site, the second arrival photo (front camera). */
let pendingSelfie: string | null = null;

export function setCapturedSelfie(uri: string | null) {
  pendingSelfie = uri;
  photoListeners.forEach((l) => l());
}

export function useCapturedSelfie() {
  return useSyncExternalStore(
    (listener) => {
      photoListeners.add(listener);
      return () => photoListeners.delete(listener);
    },
    () => pendingSelfie,
  );
}

export function useCapturedPhoto() {
  return useSyncExternalStore(
    (listener) => {
      photoListeners.add(listener);
      return () => photoListeners.delete(listener);
    },
    () => pendingPhoto,
  );
}

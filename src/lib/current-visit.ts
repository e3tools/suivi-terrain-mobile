/** The visit the user is on right now, so the flow survives an app restart. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type { UnverifiedReason, Visit, WorksProgress } from '@/lib/api';

const KEY = 'current-visit.v1';

export type CurrentVisit = {
  localId: string;
  worksite: { id: string; name: string; village: string; has_coordinate: boolean; is_high_risk: boolean };
  /** Device time, for display only. The server records its own time. */
  arrivedAt: string;
  serverArrivedAt?: string;
  state?: Visit['state'];
  unverifiedReason?: UnverifiedReason | null;
  queued: boolean;
  status?: { works_progress: WorksProgress; grievance_raised: boolean; note?: string };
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

export function useCapturedPhoto() {
  return useSyncExternalStore(
    (listener) => {
      photoListeners.add(listener);
      return () => photoListeners.delete(listener);
    },
    () => pendingPhoto,
  );
}

/**
 * Last good server copies of small lists (my worksites, villages, presence, programme settings), so
 * the app still shows them with no signal (field test, Cotonou). AsyncStorage, one key per list,
 * wiped on sign-out. Not a sync engine: reads fall back to the copy only when the network fails;
 * everything the user does still goes through the retry queue, and the server decides.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { api, NetworkError, type NearbyWorksite, type Worksite } from '@/lib/api';

const PREFIX = 'cache.';
const keyFor = (name: string) => `${PREFIX}${name}.v1`;

export type Cached<T> = { data: T; offline: boolean };

/** Fetch and remember; on a network failure, return the last copy (and say so). */
export async function cached<T>(name: string, fetcher: () => Promise<T>): Promise<Cached<T>> {
  try {
    const data = await fetcher();
    AsyncStorage.setItem(keyFor(name), JSON.stringify(data)).catch(() => undefined);
    return { data, offline: false };
  } catch (error) {
    if (!(error instanceof NetworkError)) throw error;
    const raw = await AsyncStorage.getItem(keyFor(name));
    if (raw === null) throw error;
    return { data: JSON.parse(raw) as T, offline: true };
  }
}

export async function readCached<T>(name: string): Promise<T | null> {
  const raw = await AsyncStorage.getItem(keyFor(name)).catch(() => null);
  return raw === null ? null : (JSON.parse(raw) as T);
}

export async function clearOfflineCache() {
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(PREFIX)));
}

export const myWorksitesCached = () => cached('my-worksites', api.myWorksites);

/** For `.catch`: a network failure means "offline" (false); anything else is a real error. */
export function offlineOnly(error: unknown): false {
  if (error instanceof NetworkError) return false;
  throw error;
}

/** Great-circle distance in metres. Only for the offline estimate; online, the server measures (PostGIS). */
function distanceM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(a)));
}

function fromCache(sites: Worksite[], lat: number, lng: number, radius: number): NearbyWorksite[] {
  // The rotation check needs the server; offline, don't warn on a guess.
  const offline = { my_recent_visit_on: null, rotation_repeat: false };
  const mapped = sites
    .filter((w) => w.latitude !== null && w.longitude !== null)
    .map((w) => ({ ...w, ...offline, distance_m: distanceM(lat, lng, w.latitude!, w.longitude!) }))
    .filter((w) => w.distance_m <= radius)
    .sort((a, b) => a.distance_m - b.distance_m);
  // My sites without a confirmed position (new sub-projects) cannot be placed, but must stay
  // selectable, as the server lists them (field test, 9 Oct).
  const unmapped = sites
    .filter((w) => w.latitude === null || w.longitude === null)
    .map((w) => ({ ...w, ...offline, distance_m: null }));
  return [...mapped, ...unmapped];
}

/** Worksites near a position: from the server, or estimated from my saved worksites when offline. */
export async function nearbyOrCached(lat: number, lng: number, radius: number): Promise<Cached<NearbyWorksite[]>> {
  try {
    return { data: await api.nearby(lat, lng, radius), offline: false };
  } catch (error) {
    if (!(error instanceof NetworkError)) return { data: [], offline: false };
    const saved = await readCached<Worksite[]>('my-worksites');
    return { data: fromCache(saved ?? [], lat, lng, radius), offline: true };
  }
}

/**
 * Trusted clock for visits recorded without signal (server: e3MIS fieldmonitoring/core/trusted_clock.py).
 *
 * The phone never sends its own wall-clock time (non-negotiable 2). While online it keeps the
 * latest server-signed anchor from /health/ with the monotonic uptime at that moment. Each
 * check-in and check-out carries the anchor plus the uptime when the agent tapped, so the server
 * can work out when the visit really happened even if it arrives hours later. A restart resets
 * the uptime; the boot id lets the server see it and send the visit to review instead.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { api, type ClockEvidence } from '@/lib/api';

import { readClock } from '../../modules/trusted-clock';

const KEY = 'trusted-clock.anchor.v1';

type Anchor = Omit<ClockEvidence, 'elapsed_ms' | 'boot_id'>;

let anchor: Anchor | null = null;
let loaded = false;
// Never skip the first refresh, even on a phone switched on minutes ago.
let lastRefresh = -Infinity;
const REFRESH_EVERY_MS = 5 * 60_000;

async function current(): Promise<Anchor | null> {
  if (!loaded) {
    const raw = await AsyncStorage.getItem(KEY).catch(() => null);
    anchor = raw ? (JSON.parse(raw) as Anchor) : null;
    loaded = true;
  }
  return anchor;
}

/** Fetch a fresh signed anchor. Call whenever the app is online; failures are ignored. */
export async function refreshClockAnchor(): Promise<void> {
  const before = readClock();
  if (!before || before.elapsedMs - lastRefresh < REFRESH_EVERY_MS) return;
  lastRefresh = before.elapsedMs;
  try {
    const health = await api.health();
    if (!health.clock_anchor) return;
    const after = readClock();
    if (!after || after.bootId !== before.bootId) return;
    // The server signed its time somewhere during the request: take the midpoint.
    const next = {
      anchor: health.clock_anchor,
      anchor_elapsed_ms: Math.round((before.elapsedMs + after.elapsedMs) / 2),
      anchor_boot_id: after.bootId,
    };
    anchor = next;
    loaded = true;
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Offline: keep the last anchor.
  }
}

/** Evidence for an event happening now, or undefined if there is no anchor yet (the server then uses its receipt time). */
export async function clockEvidence(): Promise<ClockEvidence | undefined> {
  const reading = readClock();
  const saved = await current();
  if (!reading || !saved) return undefined;
  return { ...saved, elapsed_ms: Math.round(reading.elapsedMs), boot_id: reading.bootId };
}

export async function clearClockAnchor() {
  anchor = null;
  loaded = true;
  await AsyncStorage.removeItem(KEY).catch(() => undefined);
}

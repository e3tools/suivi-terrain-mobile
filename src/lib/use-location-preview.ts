import { useCallback, useEffect, useState } from 'react';

import type { LocationPreview } from '@/components/location-card';
import { api, programmeConfig } from '@/lib/api';
import { getFix } from '@/lib/location';
import { nearbyOrCached } from '@/lib/offline-cache';

async function computePreview(worksiteId: string | null, hasCoordinate: boolean): Promise<Partial<LocationPreview>> {
  const [result, health, config] = await Promise.all([
    getFix(),
    api.health().catch(() => null),
    programmeConfig().catch(() => null),
  ]);
  const base = {
    serverTime: health?.server_time ?? null,
    max_accuracy_m: config?.max_accuracy_m ?? 100,
    loading: false,
  };
  if ('error' in result) return { ...base, fix: null, error: result.error };
  let distance: number | null = null;
  let tolerance = 100;
  if (worksiteId && hasCoordinate) {
    // Distance is computed by the server (PostGIS). Offline, the phone estimates it from its saved
    // worksites; the server still makes the check when the check-in reaches it.
    const nearby = await nearbyOrCached(result.fix.lat, result.fix.lng, 20_000);
    const match = nearby.data.find((w) => w.id === worksiteId);
    distance = match?.distance_m ?? null;
    tolerance = match?.tolerance_m ?? tolerance;
  }
  return { ...base, fix: result.fix, error: null, distance_m: distance, tolerance_m: tolerance };
}

/** One fix when the screen opens (and on request). No continuous polling. */
export function useLocationPreview(worksiteId: string | null, hasCoordinate: boolean) {
  const [preview, setPreview] = useState<LocationPreview>({
    fix: null,
    error: null,
    distance_m: null,
    tolerance_m: 100,
    max_accuracy_m: 100,
    hasCoordinate,
    serverTime: null,
    loading: true,
  });

  const apply = useCallback((next: Partial<LocationPreview>) => setPreview((p) => ({ ...p, ...next })), []);

  const locate = useCallback(() => {
    apply({ loading: true, error: null });
    computePreview(worksiteId, hasCoordinate).then(apply);
  }, [apply, worksiteId, hasCoordinate]);

  useEffect(() => {
    computePreview(worksiteId, hasCoordinate).then(apply);
  }, [apply, worksiteId, hasCoordinate]);

  return { preview, locate };
}

import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import { api, type Visit } from '@/lib/api';
import { loadCurrentVisit, setCurrentVisit } from '@/lib/current-visit';
import { cancelPendingFor, flush, linkVisit } from '@/lib/queue';

/** Visits needing a reason, and resuming a visit that the server knows is still open. */
export function useVisitStatus() {
  const [needingReason, setNeedingReason] = useState<Visit[]>([]);
  const [recent, setRecent] = useState<Visit[]>([]);

  const refresh = useCallback(async () => {
    await flush().catch(() => undefined);
    const [visits, open, local] = await Promise.all([api.myVisits(), api.openVisit(), loadCurrentVisit()]);
    setRecent(visits);
    setNeedingReason(visits.filter((v) => v.needs_reason && !(open && v.id === open.id)));
    if (open && !local && !cancelPendingFor(open.id)) {
      await linkVisit(open.id, open.id);
      await setCurrentVisit({
        localId: open.id,
        worksite: {
          id: open.worksite.id,
          name: open.worksite.name,
          village: open.worksite.village.name,
          has_coordinate: open.worksite.has_coordinate,
          is_high_risk: open.worksite.is_high_risk,
        },
        arrivedAt: open.checked_in_at,
        serverArrivedAt: open.checked_in_at,
        state: open.state,
        unverifiedReason: open.unverified_reason,
        queued: false,
        status: open.status
          ? {
              works_progress: open.status.works_progress,
              issue_reported: open.status.issue_reported,
              issue_description: open.status.issue_description ?? undefined,
              note: open.status.note ?? undefined,
            }
          : undefined,
      });
    } else if (!open && local && !local.queued) {
      // Closed elsewhere (auto-close, or checked out on another attempt).
      await setCurrentVisit(null);
    }
  }, []);

  return { needingReason, recent, refresh };
}

export function useFocusRefresh(load: () => Promise<void>) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const run = useCallback(async () => {
    setError(false);
    try {
      await load();
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      run();
      // Also when the app comes back to the foreground on this screen: a supervisor may have
      // confirmed a site's position meanwhile (field test, 15 Oct: no circle until a restart).
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') run();
      });
      return () => subscription.remove();
    }, [run]),
  );
  return { loading, error, reload: run };
}

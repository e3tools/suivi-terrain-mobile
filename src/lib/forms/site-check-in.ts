/**
 * Check in at the site a sub-project record describes (field test, 8 Oct 2026). The site is
 * created by the server when form 1 reaches it, so this sends the forms first, then looks the
 * site up. Without signal the record stays on the phone and the agent checks in once it syncs.
 */
import { router } from 'expo-router';

import type { Worksite } from '@/lib/api';
import { arrivalParams } from '@/lib/check-in';
import { myWorksitesCached } from '@/lib/offline-cache';

import { getState } from './store';
import { syncNow } from './sync';

export async function siteForRecord(recordKey: string): Promise<Worksite | null> {
  await syncNow().catch(() => undefined);
  const record = getState().records[recordKey];
  if (!record || record.id === null) return null;
  // Also refreshes the copy kept on the phone, so the new site is there offline later.
  const sites = await myWorksitesCached()
    .then((r) => r.data)
    .catch(() => [] as Worksite[]);
  return sites.find((w) => w.record_id === record.id || w.record_client_uuid === recordKey) ?? null;
}

/**
 * Opens the check-in for the record's site. Returns false when the site is not available yet.
 * A record identified today and not followed up yet counts as the visit's form (same rule as the
 * server's visit_forms.link_waiting_forms).
 */
export async function checkInAtRecordSite(recordKey: string, replace = false): Promise<boolean> {
  const site = await siteForRecord(recordKey);
  if (!site) return false;
  const s = getState();
  const record = s.records[recordKey];
  const today = new Date().toDateString();
  const identifies =
    !!record &&
    record.created_by_me &&
    !record.visit_key &&
    new Date(record.created_at).toDateString() === today &&
    !Object.values(s.responses).some((r) => r.record_key === recordKey);
  const params = { ...arrivalParams(site), ...(identifies ? { identifyRecord: recordKey } : {}) };
  const target = { pathname: '/arrival' as const, params };
  if (replace) router.replace(target);
  else router.push(target);
  return true;
}

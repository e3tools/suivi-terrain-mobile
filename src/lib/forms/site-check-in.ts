/**
 * Check in at the site a sub-project record describes (field test, 8 Oct 2026). The site is
 * created by the server when form 1 reaches it, so this sends the forms first, then looks the
 * site up.
 *
 * Without signal, or before the server has made the site, the check-in still opens (Brice, 5 Nov
 * 2026: an agent with no network must register the site and check in before leaving the village).
 * The phone then uses a stand-in site built from form 1, and the check-in carries the record's
 * client uuid: the retry queue sends form 1 first and the server finds the site from it.
 */
import { router } from 'expo-router';

import type { Worksite } from '@/lib/api';
import { arrivalParams } from '@/lib/check-in';
import { myWorksitesCached } from '@/lib/offline-cache';

import { recordLabel } from './queries';
import { fieldsOf } from './schema';
import { getState } from './store';
import { syncNow } from './sync';

/** How long to wait for the network before using the stand-in site. */
const ONLINE_WAIT_MS = 8000;

const PENDING_PREFIX = 'record:';

/** The stand-in worksite id for a site not on the server yet: "record:<client uuid>". */
export function pendingSiteId(recordKey: string) {
  return `${PENDING_PREFIX}${recordKey}`;
}

/** The record's client uuid when ``worksiteId`` is a stand-in, else null. */
export function recordKeyOfPendingSite(worksiteId: string): string | null {
  return worksiteId.startsWith(PENDING_PREFIX) ? worksiteId.slice(PENDING_PREFIX.length) : null;
}

function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ONLINE_WAIT_MS))]);
}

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

/** A site for the arrival screen made from form 1 alone: name, village, no confirmed position. */
function pendingSite(recordKey: string) {
  const s = getState();
  const record = s.records[recordKey];
  const type = s.catalog.trackableObjects.find((x) => x.id === record.trackable_object_id);
  const unitField = type ? fieldsOf(type.schema).find((f) => f.kind === 'unit') : undefined;
  const unitId = unitField ? record.answers[unitField.name] : undefined;
  const village = s.catalog.units.find((u) => u.id === Number(unitId))?.name ?? '';
  return {
    id: pendingSiteId(recordKey),
    name: recordLabel(record, s),
    village: { name: village },
    // Its position is the one captured in form 1, waiting for the supervisor (BR-9).
    has_coordinate: false,
    is_high_risk: false,
    latitude: null,
    longitude: null,
    tolerance_m: 100,
    record_id: record.id,
    record_client_uuid: recordKey,
  };
}

/**
 * Opens the check-in for the record's site: the server's site when it already has it, else the
 * stand-in. Returns false only when the record is not on the phone.
 * A record identified today and not followed up yet counts as the visit's form (same rule as the
 * server's visit_forms.link_waiting_forms).
 */
export async function checkInAtRecordSite(recordKey: string, replace = false): Promise<boolean> {
  if (!getState().records[recordKey]) return false;
  const site = await withTimeout(siteForRecord(recordKey).catch(() => null), null);
  const s = getState();
  const record = s.records[recordKey];
  if (!record) return false;
  const today = new Date().toDateString();
  const identifies =
    record.created_by_me &&
    !record.visit_key &&
    new Date(record.created_at).toDateString() === today &&
    !Object.values(s.responses).some((r) => r.record_key === recordKey);
  const params = {
    ...arrivalParams(site ?? pendingSite(recordKey)),
    ...(identifies ? { identifyRecord: recordKey } : {}),
  };
  const target = { pathname: '/arrival' as const, params };
  if (replace) router.replace(target);
  else router.push(target);
  return true;
}

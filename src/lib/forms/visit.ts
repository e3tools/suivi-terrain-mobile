/**
 * Forms filled during a worksite visit (Brice, 8 Oct 2026): at each check-in on a sub-project
 * site the agent saves at least one form, linked to the visit by its check-in key. Server side:
 * e3MIS trackableobjects/visit_forms.py.
 */
import type { CurrentVisit } from '@/lib/current-visit';

import type { FormsState } from './store';
import type { LocalRecord, LocalResponse, TrackableObjectType } from './types';

/** The record type that describes a site (sub-project identification), if the agent can fill it. */
export function siteRecordType(s: FormsState): TrackableObjectType | undefined {
  return s.catalog.trackableObjects.find((t) => t.creates_worksite && t.can_create);
}

/** The record describing the visited site: known to the server, or saved on the phone during a visit there. */
export function recordForSite(worksite: CurrentVisit['worksite'], s: FormsState): LocalRecord | undefined {
  const records = Object.values(s.records);
  return (
    (worksite.record_id != null ? records.find((r) => r.id === worksite.record_id) : undefined) ??
    (worksite.record_client_uuid ? s.records[worksite.record_client_uuid] : undefined) ??
    records.find((r) => r.worksite_id === worksite.id)
  );
}

export function formsForVisit(visitKey: string | undefined, s: FormsState): (LocalRecord | LocalResponse)[] {
  if (!visitKey) return [];
  return [...Object.values(s.records), ...Object.values(s.responses)].filter((doc) => doc.visit_key === visitKey);
}

/** A visit that must save a form before check-out: sub-project forms exist and the visit has a key. */
export function visitNeedsForm(visit: CurrentVisit, s: FormsState): boolean {
  return Boolean(visit.checkinKey && siteRecordType(s)) && formsForVisit(visit.checkinKey, s).length === 0;
}

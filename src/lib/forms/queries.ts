/** Read-side helpers over the forms store, mirroring the server rules (e3MIS trackableobjects/visibility.py). */
import { isOpen, stageOf } from './lifecycle';
import { identifierOf } from './schema';
import type { FormsState } from './store';
import type { Answers, FollowUpEventType, LocalRecord, LocalResponse, RemoteAttachment } from './types';

export function recordLabel(record: LocalRecord, s: FormsState): string {
  const type = s.catalog.trackableObjects.find((t) => t.id === record.trackable_object_id);
  return identifierOf(type?.identifier_field ?? null, record.answers, new Date(record.created_at).toLocaleDateString());
}

export function responsesFor(recordKey: string | null, eventId: number | null, s: FormsState): LocalResponse[] {
  return Object.values(s.responses)
    .filter((r) => r.record_key === recordKey && (eventId === null || r.follow_up_event_id === eventId))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export type FollowUpStatus = {
  event: FollowUpEventType;
  count: number;
  /** One-off events: the response already given. */
  existing: LocalResponse | null;
  /** Names of events that must be filled first. */
  lockedBy: string[];
};

/** Follow-up events open for a record at its stage, in order, with what the agent can do on each. */
export function followUpsFor(record: LocalRecord, s: FormsState): FollowUpStatus[] {
  const answered = new Set(responsesFor(record.key, null, s).map((r) => r.follow_up_event_id));
  const names = new Map(s.catalog.followUpEvents.map((e) => [e.id, e.name]));
  const type = s.catalog.trackableObjects.find((t) => t.id === record.trackable_object_id);
  const stage = stageOf(record, s);
  return s.catalog.followUpEvents
    .filter((e) => e.trackable_object_ids.includes(record.trackable_object_id) && isOpen(e, type, stage))
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    .map((event) => {
      const mine = responsesFor(record.key, event.id, s);
      return {
        event,
        count: mine.length,
        existing: event.is_one_off ? (mine[0] ?? null) : null,
        lockedBy: event.depends_on.filter((id) => !answered.has(id)).map((id) => names.get(id) ?? `#${id}`),
      };
    });
}

/** What parent-form display conditions look at: the record, then the latest response of each prerequisite. */
export function parentAnswers(eventId: number, recordKey: string | null, s: FormsState): Answers {
  if (!recordKey) return {};
  const record = s.records[recordKey];
  const data: Answers = { ...(record?.answers ?? {}) };
  const event = s.catalog.followUpEvents.find((e) => e.id === eventId);
  for (const parentId of event?.depends_on ?? []) {
    const latest = responsesFor(recordKey, parentId, s)[0];
    if (latest) Object.assign(data, latest.answers);
  }
  return data;
}

export function remotePhotosOf(doc: { attachments: RemoteAttachment[] } | undefined) {
  const out: Record<string, RemoteAttachment> = {};
  for (const a of doc?.attachments ?? []) out[a.field_name] = a;
  return out;
}

export function localPhotosOf(ownerKey: string | undefined, s: FormsState) {
  const out: Record<string, string> = {};
  if (!ownerKey) return out;
  for (const f of Object.values(s.files)) if (f.owner_key === ownerKey && !f.uploaded) out[f.field_name] = f.uri;
  return out;
}

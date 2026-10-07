/**
 * Record lifecycle on the phone, the same rules as e3MIS trackableobjects/lifecycle.py.
 *
 * A record type may list stages (a sub-project: works → acceptance → accepted, postponed,
 * terminated). Each follow-up event says in which stages it can be filled and how an answer moves
 * the record on. The server sets the stage; answers saved on the phone and not sent yet are
 * applied on top, so the next form opens right away without signal.
 */
import type { FormsState } from './store';
import { holds } from './schema';
import type { FollowUpEventType, LocalRecord, TrackableObjectType } from './types';

function typeOf(record: LocalRecord, s: FormsState): TrackableObjectType | undefined {
  return s.catalog.trackableObjects.find((t) => t.id === record.trackable_object_id);
}

export function stageKeys(type: TrackableObjectType | undefined): string[] {
  return (type?.stages ?? []).map((stage) => stage.key);
}

export function stageLabel(type: TrackableObjectType | undefined, key: string): string {
  return type?.stages?.find((stage) => stage.key === key)?.label ?? key;
}

export function isOpen(event: FollowUpEventType, type: TrackableObjectType | undefined, stage: string): boolean {
  if (!event.stages?.length || !stageKeys(type).length) return true;
  return event.stages.includes(stage);
}

/** The record's stage, counting answers saved on the phone that the server has not applied yet. */
export function stageOf(record: LocalRecord, s: FormsState): string {
  const type = typeOf(record, s);
  const keys = stageKeys(type);
  if (!keys.length) return '';
  let stage = record.stage || keys[0];
  const unsent = Object.values(s.responses)
    .filter((r) => r.record_key === record.key && (r.id === null || r.pending))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const response of unsent) {
    const event = s.catalog.followUpEvents.find((e) => e.id === response.follow_up_event_id);
    if (!event || !isOpen(event, type, stage)) continue;
    const rule = (event.stage_rules ?? []).find((r) => r.to && holds(response.answers[r.field], r.operator, r.value));
    if (rule && keys.includes(rule.to)) stage = rule.to;
  }
  return stage;
}

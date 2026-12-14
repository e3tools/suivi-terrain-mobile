/**
 * What a follow-up's conditions may look at beyond its own answers, built from what the phone holds
 * (same rules as e3MIS trackableobjects/form_context.py):
 * - `previous`: for each field, the latest earlier answer among the record's follow-ups (any form).
 *   It carries questions from visit to visit ("until the answer is Yes") and from form to form.
 * - `unit`: the record's village (first administrative-level answer): population, zone.
 */
import { fieldsOf, isEmpty } from './schema';
import type { FormsState } from './store';
import type { Answers } from './types';

export type FormContext = { previous: Answers; unit: Answers };

export const NO_CONTEXT: FormContext = { previous: {}, unit: {} };

/** `currentKey`: the response being corrected (only answers given before it count). */
export function contextFor(recordKey: string | null, currentKey: string | undefined, s: FormsState): FormContext {
  if (!recordKey) return NO_CONTEXT;
  const current = currentKey ? s.responses[currentKey] : undefined;
  const earlier = Object.values(s.responses)
    .filter((r) => r.record_key === recordKey && r.key !== currentKey && (!current || r.created_at < current.created_at))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const previous: Answers = {};
  for (const response of earlier) {
    for (const [name, value] of Object.entries(response.answers)) if (!isEmpty(value)) previous[name] = value;
  }
  const record = s.records[recordKey];
  const type = record && s.catalog.trackableObjects.find((t) => t.id === record.trackable_object_id);
  const unitField = type ? fieldsOf(type.schema).find((f) => f.kind === 'unit' && !isEmpty(record.answers[f.name])) : undefined;
  const unit = unitField ? s.catalog.units.find((u) => u.id === Number(record.answers[unitField.name])) : undefined;
  return {
    previous,
    unit: unit ? { population_male: unit.population_male ?? null, population_female: unit.population_female ?? null, zone: unit.zone ?? null } : {},
  };
}

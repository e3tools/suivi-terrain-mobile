/**
 * The MIS form schema, read the same way the server does (e3MIS utils/json_form_parser.py and
 * trackableobjects/field_api/validation.py): pages → fields sorted by `order`, display conditions,
 * and the checks the phone can make before the server re-checks everything.
 */
import type { FormContext } from './context';
import type { Answers, Condition, FieldOptions, FieldProperty, Schema } from './types';

export const ATTACHMENT = 'Attachment';

export type FieldKind =
  | 'text'
  | 'textarea'
  | 'select'
  | 'multi'
  | 'bool'
  | 'integer'
  | 'number'
  | 'date'
  | 'file'
  | 'geolocation'
  | 'unit'
  | 'record';

export type FieldDef = {
  name: string;
  kind: FieldKind;
  label: string;
  help: string;
  placeholder: string;
  required: boolean;
  choices: string[];
  display?: string;
  validators: Record<string, string | number | undefined>;
  options: FieldOptions;
};

function kindOf(prop: FieldProperty): FieldKind {
  if (prop.type === 'string' && prop.enum) return 'select';
  if (prop.type === 'string' && prop.multi) return 'multi';
  if (prop.type === 'string' && prop.format === 'date') return 'date';
  if (prop.type === 'string') return prop.display === 'textarea' ? 'textarea' : 'text';
  switch (prop.type) {
    case 'bool':
    case 'boolean':
      return 'bool';
    case 'integer':
      return 'integer';
    case 'number':
      return 'number';
    case 'file':
      return 'file';
    case 'geolocation':
      return 'geolocation';
    case 'administrative_level':
      return 'unit';
    case 'trackable_object':
      return 'record';
    default:
      return 'text';
  }
}

/** Every field of every page, in display order. */
export function fieldsOf(schema: Schema): FieldDef[] {
  const out: FieldDef[] = [];
  for (const page of schema.form ?? []) {
    const properties = page.page?.properties ?? {};
    const required = new Set(page.page?.required ?? []);
    const options = page.options?.fields ?? {};
    const fields = Object.entries(properties).map(([name, prop]) => {
      const meta = options[name] ?? {};
      return {
        name,
        kind: kindOf(prop),
        label: meta.label || name,
        help: meta.help ?? '',
        placeholder: meta.placeholder ?? '',
        required: required.has(name),
        choices: prop.enum ?? prop.multi ?? [],
        display: prop.display,
        validators: prop.validators ?? {},
        options: meta,
      } satisfies FieldDef;
    });
    fields.sort((a, b) => (a.options.order ?? 999) - (b.options.order ?? 999));
    out.push(...fields);
  }
  return out;
}

/** Same comparison as the server's `evaluate_condition`: values compared as text. */
function asText(value: unknown): string {
  if (value === true) return 'True';
  if (value === false) return 'False';
  return String(value);
}

/** Yes/No answers match "true"/"false" in any case: the MIS form builder saves lowercase, older forms "True". */
function sameText(value: unknown, expected: unknown): boolean {
  if (typeof value === 'boolean') return asText(value).toLowerCase() === String(expected).toLowerCase();
  return asText(value) === String(expected);
}

export function holds(value: unknown, operator = 'equals', expected: unknown = ''): boolean {
  if (operator === 'is_empty') return isEmpty(value);
  if (operator === 'not_empty') return !isEmpty(value);
  // Different or not answered: "as long as the answer has not been Yes".
  if (operator === 'is_not') return isEmpty(value) || !sameText(value, expected);
  if (value === undefined || value === null || value === '') return false;
  const text = asText(value);
  switch (operator) {
    case 'equals':
      return sameText(value, expected);
    case 'not_equals':
      return !sameText(value, expected);
    case 'contains':
      return Array.isArray(value) ? value.map(String).includes(String(expected)) : text.includes(String(expected));
    case 'greater_than':
      return Number(value) > Number(expected);
    case 'less_than':
      return Number(value) < Number(expected);
    case 'between': {
      const [min, max] = String(expected).split(',').map(Number);
      return Number(value) >= min && Number(value) <= max;
    }
    default:
      return false;
  }
}

const NONE: FormContext = { previous: {}, unit: {} };

/** An answer of this form, or `previous:` / `unit:` / `record:` (context.ts). Server: validation.resolve. */
export function resolve(name: string | undefined, answers: Answers, parent: Answers, ctx: FormContext = NONE): unknown {
  if (!name) return undefined;
  if (name.startsWith('previous:')) return ctx.previous[name.slice(9)];
  if (name.startsWith('unit:')) return ctx.unit[name.slice(5)];
  if (name.startsWith('record:')) return parent[name.slice(7)];
  return answers[name];
}

function conditionHolds(c: Condition, answers: Answers, parent: Answers, ctx: FormContext): boolean {
  const value = c.is_parent_form ? parent[c.field] : resolve(c.field, answers, parent, ctx);
  if (!c.ref) return holds(value, c.operator, c.value ?? '');
  let expected = resolve(c.ref, answers, parent, ctx);
  if (isEmpty(expected)) return false;
  if (c.ref_scale !== undefined || c.ref_offset !== undefined) {
    expected = (c.ref_offset ?? 0) + (c.ref_scale ?? 1) * Number(expected);
    if (Number.isNaN(expected)) return false;
    // Computed numbers compare as numbers (95 and 95.0 are the same rate).
    const op = c.operator ?? 'equals';
    if ((op === 'equals' || op === 'not_equals') && !isEmpty(value) && !Number.isNaN(Number(value))) {
      return (Number(value) === expected) === (op === 'equals');
    }
  }
  return holds(value, c.operator, expected);
}

/** Conditions joined left to right by the previous condition's `logic` (AND by default), as the MIS. */
export function conditionsHold(conditions: Condition[] | undefined, answers: Answers, parent: Answers, ctx: FormContext = NONE): boolean {
  if (!conditions?.length) return true;
  let result = false;
  conditions.forEach((condition, index) => {
    const ok = conditionHolds(condition, answers, parent, ctx);
    if (index === 0) result = ok;
    else result = conditions[index - 1].logic === 'OR' ? result || ok : result && ok;
  });
  return result;
}

export function isShown(field: FieldDef, answers: Answers, parent: Answers, ctx: FormContext = NONE): boolean {
  const deps = field.options.dependencies;
  if (!deps || Object.keys(deps).length === 0) return true;
  if (Array.isArray(deps.conditions)) return conditionsHold(deps.conditions as Condition[], answers, parent, ctx);
  // Old format: { field: { operator, value, is_parent_form } }, all must hold.
  return Object.entries(deps).every(([name, config]) => {
    const c = config as Condition;
    return holds((c.is_parent_form ? parent : answers)[name], c.operator, c.value);
  });
}

export function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

/** The answer an `auto` field takes here, or undefined when the agent answers it (server: auto_value). */
export function autoValue(field: FieldDef, answers: Answers, parent: Answers, ctx: FormContext = NONE): unknown {
  for (const rule of field.options.auto ?? []) {
    if (!conditionsHold(rule.conditions, answers, parent, ctx)) continue;
    const value = rule.from ? resolve(rule.from, answers, parent, ctx) : rule.value;
    if (!isEmpty(value)) return value;
  }
  return undefined;
}

/** Answers with every `auto` value filled in, as the server will store them. */
export function withAuto(fields: FieldDef[], answers: Answers, parent: Answers, ctx: FormContext = NONE): Answers {
  let out = answers;
  for (const field of fields) {
    if (!field.options.auto) continue;
    const value = autoValue(field, answers, parent, ctx);
    if (value !== undefined && out[field.name] !== value) out = { ...out, [field.name]: value };
  }
  return out;
}

/** The choices offered here: filtered by an earlier answer (`choices_by`), else all of them. */
export function choicesOf(field: FieldDef, answers: Answers, parent: Answers, ctx: FormContext = NONE): string[] {
  for (const rule of field.options.choices_by ?? []) {
    if (conditionsHold(rule.conditions, answers, parent, ctx)) return rule.choices;
  }
  return field.choices;
}

/** Warnings to show under a field (they never block), with `{previous:x}` and the like filled in. */
export function warningsOf(field: FieldDef, answers: Answers, parent: Answers, ctx: FormContext = NONE): string[] {
  return (field.options.warnings ?? [])
    .filter((w) => conditionsHold(w.conditions, answers, parent, ctx))
    .map((w) => w.message.replace(/\{([^}]+)\}/g, (_, ref: string) => String(resolve(ref, answers, parent, ctx) ?? '')));
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** A translation key, or `text` for a message that came from the server. */
export type FieldError = { key: string; params?: Record<string, string | number>; text?: string };

/** Checks the phone can make; the server re-checks everything. Hidden fields are skipped. */
export function validate(fields: FieldDef[], answers: Answers, parent: Answers, ctx: FormContext = NONE): Record<string, FieldError> {
  const errors: Record<string, FieldError> = {};
  for (const field of fields) {
    if (!isShown(field, answers, parent, ctx)) continue;
    const value = answers[field.name];
    if (isEmpty(value)) {
      if (field.required) errors[field.name] = { key: 'forms.errors.required' };
      continue;
    }
    const v = field.validators;
    if (field.kind === 'integer' || field.kind === 'number') {
      const n = Number(value);
      if (Number.isNaN(n) || (field.kind === 'integer' && !Number.isInteger(n))) {
        errors[field.name] = { key: 'forms.errors.number' };
      } else if (v.min_value !== undefined && n < Number(v.min_value)) {
        errors[field.name] = { key: 'forms.errors.min', params: { min: String(v.min_value) } };
      } else if (v.max_value !== undefined && n > Number(v.max_value)) {
        errors[field.name] = { key: 'forms.errors.max', params: { max: String(v.max_value) } };
      }
    }
    if ((field.kind === 'text' || field.kind === 'textarea') && typeof value === 'string') {
      if (v.min_length !== undefined && value.length < Number(v.min_length)) {
        errors[field.name] = { key: 'forms.errors.minLength', params: { min: String(v.min_length) } };
      } else if (v.max_length !== undefined && value.length > Number(v.max_length)) {
        errors[field.name] = { key: 'forms.errors.maxLength', params: { max: String(v.max_length) } };
      }
    }
    if (field.kind === 'date' && typeof value === 'string') {
      const min = v.min === 'today' ? today() : (v.min as string | undefined);
      const max = v.max === 'today' ? today() : (v.max as string | undefined);
      if (min && value < min) errors[field.name] = { key: 'forms.errors.dateMin', params: { date: min } };
      if (max && value > max) errors[field.name] = { key: 'forms.errors.dateMax', params: { date: max } };
    }
    // Not before another answer, e.g. the planned end of works after their start (server: min_field).
    const other = v.min_field !== undefined ? String(v.min_field) : null;
    const floor = other ? resolve(other, answers, parent, ctx) : undefined;
    if (other && !errors[field.name] && !isEmpty(floor)) {
      const tooLow =
        field.kind === 'date' ? String(value) < String(floor) : Number(value) < Number(floor);
      if (tooLow) {
        const label = (v.min_field_label as string | undefined) ?? fields.find((f) => f.name === other)?.label ?? other;
        errors[field.name] = { key: 'forms.errors.notBefore', params: { label } };
      }
    }
    // Only the choices that fit an earlier answer (choices_by), and an exclusive "none" alone.
    if ((field.kind === 'select' || field.kind === 'multi') && !errors[field.name]) {
      const allowed = choicesOf(field, answers, parent, ctx);
      const chosen = Array.isArray(value) ? value.map(String) : [String(value)];
      if (chosen.some((c) => !allowed.includes(c))) errors[field.name] = { key: 'forms.errors.notAChoice' };
      else if (v.exclusive !== undefined && chosen.includes(String(v.exclusive)) && chosen.length > 1) {
        errors[field.name] = { key: 'forms.errors.exclusive', params: { choice: String(v.exclusive) } };
      }
    }
    // With another number, at least a minimum, e.g. men + women beneficiaries > 0 (server: total_with).
    const partner = v.total_with !== undefined ? String(v.total_with) : null;
    if (partner && v.total_min !== undefined && !errors[field.name] && !isEmpty(answers[partner])) {
      if (Number(value) + Number(answers[partner]) < Number(v.total_min)) {
        const label = fields.find((f) => f.name === partner)?.label ?? partner;
        errors[field.name] = { key: 'forms.errors.total', params: { label, min: String(v.total_min) } };
      }
    }
    // Not more than another answer, e.g. the women among the workers present (server: max_field).
    const ceiling = v.max_field !== undefined ? String(v.max_field) : null;
    if (ceiling && !errors[field.name] && !isEmpty(answers[ceiling]) && Number(value) > Number(answers[ceiling])) {
      const label = fields.find((f) => f.name === ceiling)?.label ?? ceiling;
      errors[field.name] = { key: 'forms.errors.notAbove', params: { label } };
    }
  }
  return errors;
}

/** Drop answers for fields hidden by a condition (the server does the same). */
export function visibleAnswers(fields: FieldDef[], answers: Answers, parent: Answers, ctx: FormContext = NONE): Answers {
  const out: Answers = {};
  for (const field of fields) {
    if (isShown(field, answers, parent, ctx) && !isEmpty(answers[field.name])) out[field.name] = answers[field.name];
  }
  return out;
}

export function identifierOf(identifierField: string | null, answers: Answers, fallback: string): string {
  const value = identifierField ? answers[identifierField] : undefined;
  return isEmpty(value) ? fallback : String(value);
}

/** "6.410000 2.340000 12.00" (the MIS web format) → numbers. */
export function parseLocation(value: unknown): { lat: number; lng: number; accuracy: number | null } | null {
  if (typeof value !== 'string') return null;
  // The MIS stores an empty location as "" (and older answers may be malformed).
  const parts = value.trim().split(/[\s,]+/).filter(Boolean).map(Number);
  if (parts.length < 2 || !parts.slice(0, 2).every(Number.isFinite)) return null;
  const [lat, lng, accuracy] = parts;
  return { lat, lng, accuracy: Number.isFinite(accuracy) ? accuracy : null };
}

export function formatLocation(lat: number, lng: number, accuracy: number | null) {
  return `${lat.toFixed(6)} ${lng.toFixed(6)} ${(accuracy ?? 0).toFixed(2)}`;
}

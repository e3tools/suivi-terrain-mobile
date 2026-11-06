/**
 * The MIS form schema, read the same way the server does (e3MIS utils/json_form_parser.py and
 * trackableobjects/field_api/validation.py): pages → fields sorted by `order`, display conditions,
 * and the checks the phone can make before the server re-checks everything.
 */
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

export function holds(value: unknown, operator = 'equals', expected = ''): boolean {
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

export function isShown(field: FieldDef, answers: Answers, parent: Answers): boolean {
  const deps = field.options.dependencies;
  if (!deps || Object.keys(deps).length === 0) return true;
  if (Array.isArray(deps.conditions)) {
    const conditions = deps.conditions as Condition[];
    if (!conditions.length) return true;
    let result = false;
    conditions.forEach((condition, index) => {
      const source = condition.is_parent_form ? parent : answers;
      const ok = holds(source[condition.field], condition.operator, condition.value);
      if (index === 0) result = ok;
      else result = conditions[index - 1].logic === 'OR' ? result || ok : result && ok;
    });
    return result;
  }
  // Old format: { field: { operator, value, is_parent_form } }, all must hold.
  return Object.entries(deps).every(([name, config]) => {
    const c = config as Condition;
    return holds((c.is_parent_form ? parent : answers)[name], c.operator, c.value);
  });
}

export function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** A translation key, or `text` for a message that came from the server. */
export type FieldError = { key: string; params?: Record<string, string | number>; text?: string };

/** Checks the phone can make; the server re-checks everything. Hidden fields are skipped. */
export function validate(fields: FieldDef[], answers: Answers, parent: Answers): Record<string, FieldError> {
  const errors: Record<string, FieldError> = {};
  for (const field of fields) {
    if (!isShown(field, answers, parent)) continue;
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
    if (other && !errors[field.name] && !isEmpty(answers[other])) {
      const floor = answers[other];
      const tooLow =
        field.kind === 'date' ? String(value) < String(floor) : Number(value) < Number(floor);
      if (tooLow) {
        const label = fields.find((f) => f.name === other)?.label ?? other;
        errors[field.name] = { key: 'forms.errors.notBefore', params: { label } };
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
export function visibleAnswers(fields: FieldDef[], answers: Answers, parent: Answers): Answers {
  const out: Answers = {};
  for (const field of fields) {
    if (isShown(field, answers, parent) && !isEmpty(answers[field.name])) out[field.name] = answers[field.name];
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

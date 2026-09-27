import { en } from './en';
import { fr, type Dictionary } from './fr';

const dictionaries: Record<string, Dictionary> = { fr, en };
let current: Dictionary = fr;
let currentLocale = 'fr';

export function setLocale(locale: string | null | undefined) {
  currentLocale = locale && dictionaries[locale] ? locale : 'fr';
  current = dictionaries[currentLocale];
}

export function getLocale() {
  return currentLocale;
}

type Params = Record<string, string | number>;

function lookup(path: string): unknown {
  return path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown>)?.[key], current);
}

/** t('home.lastVisit', { days: '3 jours' }). A `{one, other}` entry pluralises on `count`. */
export function t(path: string, params: Params = {}): string {
  let value = lookup(path);
  if (value && typeof value === 'object' && 'other' in value) {
    const forms = value as { one: string; other: string };
    value = Number(params.count) === 1 ? forms.one : forms.other;
  }
  if (typeof value !== 'string') return path;
  return value.replace(/\{\{(\w+)\}\}/g, (_, key) => String(params[key] ?? ''));
}

export function formatTime(iso: string | Date) {
  return new Date(iso).toLocaleTimeString(currentLocale === 'fr' ? 'fr-FR' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(iso: string | Date) {
  return new Date(iso).toLocaleDateString(currentLocale === 'fr' ? 'fr-FR' : 'en-GB', {
    day: 'numeric',
    month: 'short',
  });
}

export function formatDays(count: number) {
  return t('common.days', { count });
}

export function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t('common.minutesShort', { count: minutes });
  return t('common.hoursMinutes', { h: Math.floor(minutes / 60), m: String(minutes % 60).padStart(2, '0') });
}

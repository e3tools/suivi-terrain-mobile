import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { en } from './en';
import { es } from './es';
import { fr, type Dictionary } from './fr';

export const LOCALES = ['fr', 'en', 'es'] as const;
export type Locale = (typeof LOCALES)[number];

const dictionaries: Record<Locale, Dictionary> = { fr, en, es };
const INTL: Record<Locale, string> = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES' };
const STORAGE_KEY = 'locale.v1';

let currentLocale: Locale = 'fr';
let current: Dictionary = fr;
/** True once the person picked a language on this phone; that choice beats the profile's. */
let chosenOnDevice = false;
const listeners = new Set<() => void>();

function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

function apply(locale: Locale) {
  currentLocale = locale;
  current = dictionaries[locale];
  listeners.forEach((listener) => listener());
}

/** Restore the language chosen on this phone, else the phone's own language, else French. */
export async function loadLocale() {
  const stored = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
  if (isLocale(stored)) {
    chosenOnDevice = true;
    apply(stored);
    return;
  }
  const device = Intl.DateTimeFormat().resolvedOptions().locale.slice(0, 2);
  apply(isLocale(device) ? device : 'fr');
}

/** The profile's language applies only until the person picks one on this phone. */
export function setProfileLocale(locale: string | null | undefined) {
  if (!chosenOnDevice && isLocale(locale)) apply(locale);
}

export async function chooseLocale(locale: Locale) {
  chosenOnDevice = true;
  apply(locale);
  await AsyncStorage.setItem(STORAGE_KEY, locale).catch(() => undefined);
}

export function getLocale(): Locale {
  return currentLocale;
}

export function useLocale(): Locale {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getLocale,
  );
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

/** BCP 47 tag of the current language, for native pickers (they otherwise follow the app bundle's languages). */
export function intlLocale() {
  return INTL[currentLocale];
}

export function formatTime(iso: string | Date) {
  return new Date(iso).toLocaleTimeString(INTL[currentLocale], { hour: '2-digit', minute: '2-digit' });
}

export function formatDate(iso: string | Date) {
  return new Date(iso).toLocaleDateString(INTL[currentLocale], { day: 'numeric', month: 'short' });
}

export function formatDays(count: number) {
  return t('common.days', { count });
}

export function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t('common.minutesShort', { count: minutes });
  return t('common.hoursMinutes', { h: Math.floor(minutes / 60), m: String(minutes % 60).padStart(2, '0') });
}

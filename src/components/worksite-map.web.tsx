import type { Fix } from '@/lib/location';

/** Maps are native-only (react-native-maps). The web build is for development checks. */
export function WorksiteMap(_props: {
  site: { latitude: number; longitude: number };
  name: string;
  toleranceM: number;
  fix: Fix | null;
}) {
  return null;
}

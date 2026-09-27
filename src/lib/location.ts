import * as Location from 'expo-location';

export type Fix = {
  lat: number;
  lng: number;
  accuracy_m: number | null;
  mocked: boolean;
};

export type FixResult = { fix: Fix } | { error: 'denied' | 'unavailable' };

const TIMEOUT_MS = 20_000;

/**
 * One position, taken with the app open, only at check-in and check-out.
 * No watching and no background tracking (architecture: security and privacy).
 */
export async function getFix(): Promise<FixResult> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return { error: 'denied' };
  try {
    const position = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)),
    ]);
    return {
      fix: {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracy_m: position.coords.accuracy,
        // Reported on Android. Reliable on issued devices, advisory on personal ones (DEC-7).
        mocked: position.mocked === true,
      },
    };
  } catch {
    return { error: 'unavailable' };
  }
}

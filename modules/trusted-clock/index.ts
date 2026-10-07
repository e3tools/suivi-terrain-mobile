import { requireOptionalNativeModule } from 'expo';

export type ClockReading = { elapsedMs: number; bootId: string };

const native = requireOptionalNativeModule<{ read(): ClockReading }>('TrustedClock');

/** Monotonic time since boot and the boot id, or null where unavailable (web, old builds). */
export function readClock(): ClockReading | null {
  return native ? native.read() : null;
}

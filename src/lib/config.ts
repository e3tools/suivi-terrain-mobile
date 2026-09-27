import { Platform } from 'react-native';

/**
 * Base URL of the Django backend. Set EXPO_PUBLIC_API_URL in `.env` for
 * physical devices or deployed environments. The Android emulator reaches the
 * host machine at 10.0.2.2 rather than localhost.
 */
const defaultApiUrl = Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://localhost:8000';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? defaultApiUrl).replace(/\/$/, '');
export const API_BASE = `${API_URL}/api/v1`;

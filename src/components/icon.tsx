import { SymbolView } from 'expo-symbols';

import { colors } from '@/theme/tokens';

const ICONS = {
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  warning: { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' },
  alert: { ios: 'exclamationmark.circle', android: 'error', web: 'error' },
  clock: { ios: 'clock', android: 'schedule', web: 'schedule' },
  pin: { ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' },
  camera: { ios: 'camera', android: 'photo_camera', web: 'photo_camera' },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  chevronLeft: { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' },
  info: { ios: 'info.circle', android: 'info', web: 'info' },
  repeat: { ios: 'arrow.2.squarepath', android: 'repeat', web: 'repeat' },
  logout: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' },
  pause: { ios: 'pause.circle', android: 'pause_circle', web: 'pause_circle' },
  refresh: { ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' },
  upload: { ios: 'arrow.up.circle', android: 'cloud_upload', web: 'cloud_upload' },
  form: { ios: 'doc.text', android: 'description', web: 'description' },
  close: { ios: 'xmark.circle', android: 'cancel', web: 'cancel' },
  team: { ios: 'person.2', android: 'group', web: 'group' },
  map: { ios: 'map', android: 'map', web: 'map' },
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return <SymbolView name={ICONS[name]} size={size} tintColor={color} />;
}

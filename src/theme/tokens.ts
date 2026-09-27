/** Design tokens from spec/reference/README.md. Status is never colour alone: pair with icon + word. */
export const colors = {
  page: '#F7F5F1',
  surface: '#FFFFFF',
  ink: '#16211F',
  ink2: '#4C5B58',
  border: '#E0DBD2',
  muted: '#EFEBE4',
  primary: '#0F6B63',
  primarySoft: '#E6F0EE',
  good: '#15803D',
  goodSoft: '#E7F3EA',
  warn: '#9A5B00',
  warnSoft: '#FBF0DE',
  bad: '#B42318',
  badSoft: '#FBEAE8',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
export const MIN_TOUCH = 44;

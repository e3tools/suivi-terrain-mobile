import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { chooseLocale, LOCALES, t, useLocale, type Locale } from '@/i18n';
import { apiFetch } from '@/lib/api';
import { colors, MIN_TOUCH, radius, space } from '@/theme/tokens';

/** FR / EN / ES. Saved on the phone, and on the profile when signed in. */
export function LanguagePicker({ signedIn = false }: { signedIn?: boolean }) {
  const locale = useLocale();

  async function pick(next: Locale) {
    await chooseLocale(next);
    if (signedIn) {
      apiFetch('/auth/me/', { method: 'PATCH', body: JSON.stringify({ preferred_language: next }) }).catch(
        () => undefined,
      );
    }
  }

  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={t('language.label')}>
      {LOCALES.map((code) => {
        const selected = code === locale;
        return (
          <Pressable
            key={code}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={t(`language.${code}`)}
            onPress={() => pick(code)}
            style={[styles.option, selected && styles.selected]}>
            <Txt style={[styles.code, selected && styles.selectedText]}>{code.toUpperCase()}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.xs },
  option: {
    minWidth: MIN_TOUCH,
    minHeight: 36,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  code: { fontSize: 13, fontWeight: '700', color: colors.ink2 },
  selectedText: { color: '#FFFFFF' },
});

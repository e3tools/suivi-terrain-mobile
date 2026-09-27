import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { LanguagePicker } from '@/components/language-picker';
import { SyncBadge } from '@/components/sync-badge';
import { Txt } from '@/components/ui';
import { t } from '@/i18n';
import type { User } from '@/lib/api';
import { useAuth } from '@/providers/auth-provider';
import { colors, MIN_TOUCH, space } from '@/theme/tokens';

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export function ProfileHeader({ user }: { user: User }) {
  const { signOut } = useAuth();
  const area = user.commune ?? user.region ?? '';
  const dark = user.role === 'regional_specialist' || user.role === 'national_specialist';
  return (
    <View style={styles.header}>
      <View style={[styles.avatar, { backgroundColor: dark ? colors.ink : colors.primary }]}>
        <Txt style={styles.initials}>{initials(user.full_name)}</Txt>
      </View>
      <View style={{ flex: 1 }}>
        <Txt variant="heading" numberOfLines={1}>
          {user.full_name}
        </Txt>
        <Txt variant="small" numberOfLines={1}>
          {[t(`roles.${user.role}`), area].filter(Boolean).join(' · ')}
        </Txt>
        <View style={{ marginTop: space.xs, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
          <SyncBadge />
          <LanguagePicker signedIn />
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('history.title')}
        onPress={() => router.push('/history')}
        style={styles.signOut}>
        <Icon name="clock" size={22} color={colors.primary} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('home.signOut')}
        onPress={signOut}
        style={styles.signOut}>
        <Icon name="logout" size={20} color={colors.ink2} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  initials: { color: '#FFFFFF', fontWeight: '700' },
  signOut: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', marginRight: -space.sm },
});

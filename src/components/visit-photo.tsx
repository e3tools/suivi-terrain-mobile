import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { Txt } from '@/components/ui';
import { t } from '@/i18n';
import { accessToken, photoUrl } from '@/lib/api';
import { colors, radius } from '@/theme/tokens';

/** A visit photo, loaded with the user's session (photos are never public). */
export function VisitPhoto({
  visitId,
  hasPhoto,
  style,
  compact = false,
  selfie = false,
}: {
  visitId: string;
  hasPhoto: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
  /** Show the agent's selfie instead of the site photo. */
  selfie?: boolean;
}) {
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (hasPhoto) accessToken().then(setToken);
  }, [hasPhoto]);

  if (!hasPhoto || failed) {
    return (
      <View style={[styles.placeholder, style]}>
        <Icon name="camera" size={compact ? 18 : 28} color={colors.ink2} />
        {!compact ? (
          <Txt variant="small">{hasPhoto ? t('history.photoUnavailable') : t('history.noPhoto')}</Txt>
        ) : null}
      </View>
    );
  }
  if (!token) return <View style={[styles.placeholder, style]} />;
  return (
    <Image
      source={{ uri: photoUrl(visitId, selfie ? 'selfie' : 'photo'), headers: { Authorization: `Bearer ${token}` } }}
      style={[styles.image, style as object]}
      contentFit="cover"
      cachePolicy="memory-disk"
      onError={() => setFailed(true)}
      accessibilityLabel={t(selfie ? 'arrival.selfie' : 'arrival.photo')}
    />
  );
}

const styles = StyleSheet.create({
  image: { borderRadius: radius.md, backgroundColor: colors.muted },
  placeholder: {
    borderRadius: radius.md,
    backgroundColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
});

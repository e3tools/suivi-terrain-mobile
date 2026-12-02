import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Card, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

/** In-app camera only. There is deliberately no gallery option (BR-11). */
export function PhotoCard({
  uri,
  onOpenCamera,
  selfie = false,
}: {
  uri: string | null;
  onOpenCamera: () => void;
  /** The agent's selfie on the site (front camera) instead of the site photo. */
  selfie?: boolean;
}) {
  return (
    <Card>
      <View style={styles.row}>
        <Icon name="camera" size={22} color={colors.primary} />
        <Txt style={styles.title}>{t(selfie ? 'arrival.selfie' : 'arrival.photo')}</Txt>
        {!uri ? <Txt style={styles.required}>{t('common.required')}</Txt> : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={uri ? t('arrival.retake') : t('arrival.openCamera')}
        onPress={onOpenCamera}
        style={styles.drop}>
        {uri ? (
          <Image source={{ uri }} style={styles.preview} contentFit="cover" />
        ) : (
          <View style={styles.placeholder}>
            <Icon name="camera" size={34} color={colors.ink2} />
            <Txt style={styles.title}>{t(selfie ? 'arrival.openSelfieCamera' : 'arrival.openCamera')}</Txt>
            <Txt variant="small">{t('arrival.galleryDisabled')}</Txt>
          </View>
        )}
      </Pressable>
      {uri ? <Txt variant="small">{t('arrival.retake')}</Txt> : null}
      <Txt variant="small">{t(selfie ? 'arrival.selfieCaption' : 'arrival.photoCaption')}</Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  title: { fontWeight: '700', flex: 1 },
  required: { color: colors.bad, fontWeight: '700' },
  drop: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#C9C2B6',
    borderRadius: radius.md,
    overflow: 'hidden',
    minHeight: 150,
  },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xs, padding: space.xl },
  preview: { width: '100%', height: 200 },
});

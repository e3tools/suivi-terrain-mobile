import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, Centered, Screen, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { setCapturedPhoto, setCapturedSelfie } from '@/lib/current-visit';
import { setFormPhoto } from '@/lib/forms/capture';
import { compressPhoto } from '@/lib/photo';
import { colors, space } from '@/theme/tokens';

/**
 * In-app camera. No gallery picker exists anywhere in the app (BR-11). Serves visits and form photos.
 * The arrival selfie uses the front camera; everything else (site, form photos) the rear one.
 */
export default function CameraScreen() {
  const { purpose } = useLocalSearchParams<{ purpose?: string }>();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const selfie = purpose === 'selfie';

  if (!permission) return null;
  if (!permission.granted) {
    return (
      <Screen scroll={false}>
        <Centered>
          <Txt variant="title">{t('camera.permissionTitle')}</Txt>
          <Txt style={{ textAlign: 'center' }}>{t('camera.permissionBody')}</Txt>
          <Button title={t('camera.grant')} onPress={requestPermission} />
          <Button title={t('common.back')} variant="link" onPress={() => router.back()} />
        </Centered>
      </Screen>
    );
  }

  async function capture() {
    setBusy(true);
    try {
      // Lower capture quality keeps memory down on 2 GB phones; compression follows.
      // EXIF is not requested: re-encoding strips it anyway, so the server's EXIF
      // cross-check (BR-11) only applies to photos that still carry it.
      const photo = await camera.current?.takePictureAsync({ quality: 0.5, exif: false });
      if (!photo) throw new Error('no photo');
      const compressed = await compressPhoto(photo.uri, photo.width, photo.height);
      if (purpose === 'form') setFormPhoto(compressed.uri);
      else if (selfie) setCapturedSelfie(compressed.uri);
      else setCapturedPhoto(compressed.uri);
      router.back();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      <CameraView ref={camera} style={StyleSheet.absoluteFill} facing={selfie ? 'front' : 'back'} />
      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          onPress={() => router.back()}
          style={styles.close}>
          <Icon name="chevronLeft" size={26} color="#FFFFFF" />
        </Pressable>
        <View style={styles.bottom}>
          {purpose !== 'form' ? (
            <Txt style={styles.hint}>{t(selfie ? 'camera.selfieHint' : 'camera.siteHint')}</Txt>
          ) : null}
          {failed ? <Txt style={{ color: '#FFFFFF' }}>{t('camera.unavailable')}</Txt> : null}
          {busy ? (
            <View style={styles.busy}>
              <ActivityIndicator color="#FFFFFF" />
              <Txt style={{ color: '#FFFFFF' }}>{t('camera.processing')}</Txt>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('camera.capture')}
              onPress={capture}
              style={styles.shutter}>
              <View style={styles.shutterInner} />
            </Pressable>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  overlay: { flex: 1, justifyContent: 'space-between' },
  close: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', margin: space.sm },
  bottom: { alignItems: 'center', paddingBottom: space.xl, gap: space.md },
  hint: {
    color: '#FFFFFF',
    textAlign: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 8,
    overflow: 'hidden',
  },
  busy: { flexDirection: 'row', gap: space.sm, alignItems: 'center', height: 80 },
  shutter: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 62, height: 62, borderRadius: 31, backgroundColor: colors.surface },
});

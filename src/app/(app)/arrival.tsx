import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { LocationCard } from '@/components/location-card';
import { PhotoCard } from '@/components/photo-card';
import { WorksiteMap } from '@/components/worksite-map';
import { Banner, Button, Header, Screen } from '@/components/ui';
import { formatTime, t } from '@/i18n';
import { CheckInRejected, newLocalId, openCamera, performCheckIn, type WorksiteRef } from '@/lib/check-in';
import { loadCurrentVisit, useCapturedPhoto, useCapturedSelfie } from '@/lib/current-visit';
import { tagVisit } from '@/lib/forms/store';
import { useLocationPreview } from '@/lib/use-location-preview';

export default function ArrivalScreen() {
  const params = useLocalSearchParams<{
    worksiteId: string;
    name: string;
    village: string;
    hasCoordinate: string;
    highRisk: string;
    lat?: string;
    lng?: string;
    tolerance?: string;
    todayAt?: string;
    todayState?: string;
    recordId?: string;
    recordUuid?: string;
    /** A sub-project record just filled for this site: it counts as the visit's form. */
    identifyRecord?: string;
  }>();
  const site =
    params.lat && params.lng ? { latitude: Number(params.lat), longitude: Number(params.lng) } : null;
  const worksite: WorksiteRef = {
    id: params.worksiteId,
    name: params.name,
    village: params.village,
    has_coordinate: params.hasCoordinate === '1',
    is_high_risk: params.highRisk === '1',
    record_id: params.recordId ? Number(params.recordId) : null,
    record_client_uuid: params.recordUuid || null,
  };
  const [localId] = useState(newLocalId);
  const photo = useCapturedPhoto();
  const selfie = useCapturedSelfie();
  const { preview, locate } = useLocationPreview(worksite.id, worksite.has_coordinate);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!photo || !selfie) return;
    setSubmitting(true);
    setError(null);
    try {
      await performCheckIn({ localId, worksite, fix: preview.fix, photoUri: photo, selfieUri: selfie });
      const visit = await loadCurrentVisit();
      if (params.identifyRecord && visit?.checkinKey) await tagVisit('record', params.identifyRecord, visit.checkinKey);
      router.replace('/on-site');
    } catch (e) {
      setError(e instanceof CheckInRejected ? t('common.unknownError') : t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen
      header={
        <Header
          title={t('arrival.title', { worksite: worksite.name })}
          subtitle={t('arrival.subtitle', { village: worksite.village })}
        />
      }
      footer={
        <>
          <Button
            title={t('arrival.confirm')}
            onPress={confirm}
            loading={submitting}
            disabled={!photo || !selfie || preview.loading}
          />
          {/* Never dead-end someone whose GPS has failed (UX flows, screen 2). */}
          <Button
            title={t('arrival.noFix')}
            variant="link"
            onPress={() =>
              router.push({
                pathname: '/exception',
                params: { mode: 'pre', localId, ...params },
              })
            }
          />
        </>
      }>
      {error ? <Banner toneName="bad" icon="alert" body={error} /> : null}
      {!worksite.has_coordinate ? (
        <Banner toneName="warn" icon="pin" title={t('arrival.pendingTitle')} body={t('arrival.pendingBody')} />
      ) : null}
      {params.todayAt ? (
        <Banner
          toneName="warn"
          icon="repeat"
          title={t('arrival.alreadyToday', { time: formatTime(params.todayAt) })}
          body={t('arrival.alreadyTodayBody', {
            state: t(`visitState.${params.todayState || 'verified'}`),
          })}
        />
      ) : null}
      <LocationCard preview={preview} onRefresh={locate} />
      {site ? (
        <WorksiteMap
          site={site}
          name={worksite.name}
          toleranceM={Number(params.tolerance) || preview.tolerance_m}
          fix={preview.fix}
        />
      ) : null}
      <PhotoCard selfie uri={selfie} onOpenCamera={() => openCamera(localId, 'selfie')} />
      <PhotoCard uri={photo} onOpenCamera={() => openCamera(localId)} />
    </Screen>
  );
}

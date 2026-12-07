import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { PhotoCard } from '@/components/photo-card';
import { WorksiteMap } from '@/components/worksite-map';
import { Banner, Button, Card, Choice, Field, Header, Pill, Screen, Txt } from '@/components/ui';
import { formatDays, formatTime, t } from '@/i18n';
import { api, placeLabel, programmeConfig, type NearbyWorksite, type Village } from '@/lib/api';
import { CheckInRejected, newLocalId, openCamera, performCheckIn } from '@/lib/check-in';
import { useCapturedPhoto, useCapturedSelfie } from '@/lib/current-visit';
import { getFix, type Fix } from '@/lib/location';
import { useForms } from '@/lib/forms/store';
import { siteRecordType } from '@/lib/forms/visit';
import { cached, nearbyOrCached } from '@/lib/offline-cache';
import { colors, radius, space } from '@/theme/tokens';

const NEW = '__new__';

function daysAgo(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(ms / 86_400_000));
}

async function findNearby() {
  const config = await programmeConfig().catch(() => null);
  const radius = config?.nearby_radius_m ?? 500;
  const result = await getFix();
  if (!('fix' in result)) return { radius, fix: null, found: [], offline: false };
  const nearby = await nearbyOrCached(result.fix.lat, result.fix.lng, radius);
  return { radius, fix: result.fix, found: nearby.data, offline: nearby.offline };
}

export default function NearbyScreen() {
  const [localId] = useState(newLocalId);
  const photo = useCapturedPhoto();
  const selfie = useCapturedSelfie();
  const [fix, setFix] = useState<Fix | null>(null);
  const [locating, setLocating] = useState(true);
  const [radiusM, setRadiusM] = useState(500);
  const [sites, setSites] = useState<NearbyWorksite[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [villages, setVillages] = useState<Village[]>([]);
  const [newName, setNewName] = useState('');
  const [newVillage, setNewVillage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  const applyResult = useCallback((result: { radius: number; fix: Fix | null; found: NearbyWorksite[]; offline: boolean }) => {
    setRadiusM(result.radius);
    setOffline(result.offline);
    setFix(result.fix);
    setSites(result.found);
    setSelected((current) => current ?? result.found[0]?.id ?? null);
    setLocating(false);
  }, []);

  const locate = useCallback(() => {
    setLocating(true);
    findNearby().then(applyResult);
  }, [applyResult]);

  useEffect(() => {
    findNearby().then(applyResult);
    cached('villages', api.villages)
      .then((r) => setVillages(r.data))
      .catch(() => undefined);
  }, [applyResult]);

  const site = sites.find((s) => s.id === selected);
  // A new sub-project starts with its identification form (form 1), then the check-in there.
  const subprojectType = useForms((s) => siteRecordType(s));
  const choose = (id: string) =>
    id === NEW && subprojectType
      ? router.push({ pathname: '/forms/fill', params: { kind: 'record', template: String(subprojectType.id), then: 'checkin' } })
      : setSelected(id);

  async function record() {
    if (!photo || !selfie || !selected) return;
    setSubmitting(true);
    setError(null);
    try {
      let worksite;
      if (selected === NEW) {
        // Provisional: the registry confirms it later; the position becomes a pending coordinate.
        const created = await api.createProvisionalWorksite(newName.trim(), newVillage!);
        worksite = {
          id: created.id,
          name: created.name,
          village: created.village.name,
          has_coordinate: false,
          is_high_risk: false,
        };
      } else if (site) {
        worksite = {
          id: site.id,
          name: site.name,
          village: site.village.name,
          has_coordinate: site.has_coordinate,
          is_high_risk: site.is_high_risk,
          record_id: site.record_id ?? null,
          record_client_uuid: site.record_client_uuid ?? null,
        };
      } else return;
      await performCheckIn({ localId, worksite, fix, photoUri: photo, selfieUri: selfie });
      router.replace('/on-site');
    } catch (e) {
      setError(e instanceof CheckInRejected ? t('common.unknownError') : t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  }

  const canRecord =
    !!photo && !!selfie && (selected === NEW ? !offline && newName.trim().length > 2 && !!newVillage : !!site);

  return (
    <Screen
      header={<Header title={t('nearby.title')} subtitle={t('nearby.subtitle', { radius: radiusM })} />}
      footer={<Button title={t('nearby.recordVisit')} onPress={record} loading={submitting} disabled={!canRecord} />}>
      {error ? <Banner toneName="bad" icon="alert" body={error} /> : null}
      {offline ? <Banner toneName="neutral" icon="info" body={t('nearby.offline')} /> : null}
      <View style={styles.list}>
        {locating ? (
          <View style={styles.locating}>
            <ActivityIndicator />
            <Txt variant="small">{t('nearby.locating')}</Txt>
          </View>
        ) : null}
        {!locating && !fix ? (
          <View style={styles.locating}>
            <Txt variant="small">{t('nearby.noFix')}</Txt>
            <Button title={t('arrival.refreshLocation')} variant="secondary" icon="refresh" onPress={locate} />
          </View>
        ) : null}
        {!locating && fix && sites.length === 0 ? (
          <View style={styles.locating}>
            <Txt variant="small">{t('nearby.none')}</Txt>
          </View>
        ) : null}
        {[...sites.map((s) => ({ id: s.id, site: s })), { id: NEW, site: null }].map(({ id, site: s }, index) => {
          const isSelected = selected === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
              onPress={() => choose(id)}
              style={[styles.option, index > 0 && styles.divider]}>
              <View style={[styles.radio, isSelected && styles.radioOn]}>
                {isSelected ? <View style={styles.radioDot} /> : null}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt style={styles.name}>{s ? s.name : t('nearby.notListed')}</Txt>
                {s ? <Txt variant="small" style={styles.place}>{placeLabel(s)}</Txt> : null}
                {s ? (
                  s.distance_m != null || (s.my_visits_today && s.my_last_visit_at) ? (
                    <Txt variant="small">
                      {[
                        s.distance_m != null ? t('common.metres', { count: s.distance_m }) : null,
                        s.my_visits_today && s.my_last_visit_at
                          ? t('home.visitedTodayAt', { time: formatTime(s.my_last_visit_at) })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Txt>
                  ) : null
                ) : (
                  <Txt variant="small">{t('nearby.notListedHint')}</Txt>
                )}
              </View>
              {s?.is_high_risk ? <Pill toneName="bad" icon="warning" label={t('home.highRisk')} /> : null}
            </Pressable>
          );
        })}
      </View>

      {selected === NEW ? (
        <Card>
          {/* Creating a worksite is not queued: it needs the server. */}
          {offline ? <Banner toneName="warn" icon="alert" body={t('nearby.offlineNew')} /> : null}
          <Field label={t('nearby.newName')} value={newName} onChangeText={setNewName} />
          <Txt style={{ fontWeight: '700' }}>{t('nearby.village')}</Txt>
          <Choice
            options={villages.map((v) => ({ value: v.id, label: v.name }))}
            value={newVillage}
            onChange={setNewVillage}
          />
        </Card>
      ) : null}

      {/* BR-7: informational only, stated plainly. Never blocks the check-in. */}
      {site?.my_recent_visit_on ? (
        <Banner
          toneName="warn"
          icon="repeat"
          body={
            site.is_high_risk
              ? t('nearby.rotationHighRisk', { days: formatDays(daysAgo(site.my_recent_visit_on)) })
              : t('nearby.rotationRepeat', { days: formatDays(daysAgo(site.my_recent_visit_on)) })
          }
        />
      ) : null}

      {site && site.latitude != null && site.longitude != null ? (
        <WorksiteMap
          site={{ latitude: site.latitude, longitude: site.longitude }}
          name={site.name}
          toleranceM={site.tolerance_m}
          fix={fix}
        />
      ) : null}

      <PhotoCard selfie uri={selfie} onOpenCamera={() => openCamera(localId, 'selfie')} />
      <PhotoCard uri={photo} onOpenCamera={() => openCamera(localId)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  locating: { padding: space.lg, gap: space.md, alignItems: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, minHeight: 64 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  name: { fontSize: 17, fontWeight: '700' },
  place: { fontWeight: '600' },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.ink2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.primary },
});

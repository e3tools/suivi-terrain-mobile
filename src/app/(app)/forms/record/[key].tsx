import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AnswerList } from '@/components/forms/answer-list';
import { RecordStatus } from '@/components/forms/record-status';
import { Icon } from '@/components/icon';
import { Banner, Button, Card, Centered, Header, Pill, Screen, SectionLabel, Txt } from '@/components/ui';
import { formatDate, formatTime, t } from '@/i18n';
import { stageLabel, stageOf } from '@/lib/forms/lifecycle';
import { followUpsFor, recordLabel, responsesFor } from '@/lib/forms/queries';
import { checkInAtRecordSite } from '@/lib/forms/site-check-in';
import { fieldsOf } from '@/lib/forms/schema';
import { useForms } from '@/lib/forms/store';
import { colors, radius, space } from '@/theme/tokens';

/** One record: its answers, the follow-ups the agent can fill now, and those already saved. */
export default function RecordScreen() {
  const { key, notReady } = useLocalSearchParams<{ key: string; notReady?: string }>();
  const s = useForms((state) => state);
  const record = s.records[key];
  const [checking, setChecking] = useState(false);
  const [siteMissing, setSiteMissing] = useState(notReady === '1');
  if (!record) {
    return (
      <Screen header={<Header title={t('forms.title')} />}>
        <Centered>
          <Txt>{t('forms.notFound')}</Txt>
        </Centered>
      </Screen>
    );
  }
  const type = s.catalog.trackableObjects.find((x) => x.id === record.trackable_object_id);
  const fields = type ? fieldsOf(type.schema) : [];
  const followUps = followUpsFor(record, s);
  const stage = stageOf(record, s);
  // Sub-projects (Brice, 8 Oct): every form is linked to a visit, so new follow-ups are filled
  // during a check-in at the site; the ones already saved can still be opened here.
  const visitOnly = Boolean(type?.creates_worksite);

  async function checkIn() {
    setChecking(true);
    const ok = await checkInAtRecordSite(record!.key);
    setChecking(false);
    setSiteMissing(!ok);
  }
  const saved = responsesFor(record.key, null, s);
  const eventName = new Map(s.catalog.followUpEvents.map((e) => [e.id, e.name]));

  const openFill = (eventId: number, responseKey?: string) =>
    router.push({
      pathname: '/forms/fill',
      params: { kind: 'response', template: String(eventId), record: record.key, ...(responseKey ? { key: responseKey } : {}) },
    });

  return (
    <Screen header={<Header title={recordLabel(record, s)} subtitle={type?.name} />}>
      <RecordStatus doc={record} />
      {visitOnly ? (
        <>
          {siteMissing ? <Banner toneName="warn" icon="upload" body={t('forms.siteNotReady')} /> : null}
          <Button title={t('forms.checkInHere')} icon="pin" loading={checking} onPress={checkIn} />
        </>
      ) : null}
      {stage ? (
        <View style={styles.stage}>
          <Txt variant="small">{t('forms.stage')}</Txt>
          <Pill toneName="primary" icon="info" label={stageLabel(type, stage)} />
        </View>
      ) : null}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Txt variant="label" style={{ flex: 1 }}>
            {t('forms.answers')}
          </Txt>
          {type?.can_create ? (
            <Button
              title={t('forms.edit')}
              variant="link"
              onPress={() => router.push({ pathname: '/forms/fill', params: { kind: 'record', template: String(record.trackable_object_id), key: record.key } })}
            />
          ) : null}
        </View>
        <AnswerList fields={fields} answers={record.answers} catalog={s.catalog} />
      </Card>

      <SectionLabel>{t('forms.followUps')}</SectionLabel>
      {followUps.length === 0 ? <Txt variant="small">{t(stage ? 'forms.noFollowUpsAtStage' : 'forms.noFollowUps')}</Txt> : null}
      <View style={styles.list}>
        {followUps.map(({ event, count, existing, lockedBy }, index) => {
          const locked = lockedBy.length > 0;
          const done = event.is_one_off && existing;
          return (
            <View key={event.id} style={[styles.row, index > 0 && styles.divider]}>
              <View style={{ flex: 1, gap: 4 }}>
                <Txt style={{ fontWeight: '700' }}>{event.name}</Txt>
                {locked ? (
                  <Txt variant="small">{t('forms.locked', { names: lockedBy.join(', ') })}</Txt>
                ) : event.is_one_off ? (
                  <Txt variant="small">{t('forms.oneOff')}</Txt>
                ) : (
                  <Txt variant="small">{t('forms.responsesCount', { count })}</Txt>
                )}
                {done ? <Pill toneName="good" icon="check" label={t('forms.done')} /> : null}
              </View>
              {visitOnly && !done ? (
                <Txt variant="small" style={{ maxWidth: 140 }}>
                  {t('forms.duringVisit')}
                </Txt>
              ) : !locked && event.can_fill ? (
                done ? (
                  <Button title={t('forms.edit')} variant="secondary" onPress={() => openFill(event.id, existing.key)} />
                ) : (
                  <Button title={count && !event.is_one_off ? t('forms.addAnother') : t('forms.fill')} onPress={() => openFill(event.id)} />
                )
              ) : null}
            </View>
          );
        })}
      </View>

      {saved.length ? <SectionLabel right={String(saved.length)}>{t('forms.history')}</SectionLabel> : null}
      <View style={styles.list}>
        {saved.map((response, index) => (
          <Pressable
            key={response.key}
            accessibilityRole="button"
            onPress={() => openFill(response.follow_up_event_id, response.key)}
            style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && { opacity: 0.7 }]}>
            <View style={{ flex: 1, gap: 4 }}>
              <Txt style={{ fontWeight: '700' }}>{eventName.get(response.follow_up_event_id) ?? ''}</Txt>
              <Txt variant="small">
                {formatDate(response.created_at)} {formatTime(response.created_at)}
              </Txt>
              <RecordStatus doc={response} />
            </View>
            <Icon name="chevronRight" color={colors.ink2} />
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.lg },
  stage: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: space.md },
});

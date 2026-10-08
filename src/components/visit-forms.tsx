import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Card, Pill, Txt } from '@/components/ui';
import { t } from '@/i18n';
import type { CurrentVisit } from '@/lib/current-visit';
import { stageLabel, stageOf } from '@/lib/forms/lifecycle';
import { followUpsFor } from '@/lib/forms/queries';
import { useForms } from '@/lib/forms/store';
import { formsForVisit, recordForSite, siteRecordType } from '@/lib/forms/visit';
import { colors, space } from '@/theme/tokens';

/**
 * The visit's form, on the on-site screen: identify the sub-project the first time, then the
 * follow-up its stage calls for (inspection, handover, post-handover). Saved on the phone, so it
 * works without signal; the check-in key links it to this visit.
 */
export function VisitForms({ visit }: { visit: CurrentVisit }) {
  const s = useForms((state) => state);
  const recordType = siteRecordType(s);
  if (!s.ready || !recordType || !visit.checkinKey) return null;

  const record = recordForSite(visit.worksite, s);
  const saved = formsForVisit(visit.checkinKey, s);
  const names = new Map(s.catalog.followUpEvents.map((e) => [e.id, e.name]));
  const savedNames = saved.map((doc) =>
    'follow_up_event_id' in doc ? (names.get(doc.follow_up_event_id) ?? '') : recordType.name,
  );
  const open = record ? followUpsFor(record, s).filter((f) => f.event.can_fill && f.lockedBy.length === 0) : [];
  const stage = record ? stageOf(record, s) : '';
  const type = record ? s.catalog.trackableObjects.find((x) => x.id === record.trackable_object_id) : undefined;

  const fillRecord = () =>
    router.push({
      pathname: '/forms/fill',
      params: { kind: 'record', template: String(recordType.id), visit: visit.checkinKey, worksite: visit.worksite.id },
    });
  const fillEvent = (eventId: number) =>
    router.push({
      pathname: '/forms/fill',
      params: { kind: 'response', template: String(eventId), record: record!.key, visit: visit.checkinKey },
    });

  return (
    <Card>
      <View style={styles.title}>
        <Icon name="form" size={20} color={colors.primary} />
        <Txt variant="label" style={{ flex: 1 }}>
          {t('visitForm.title')}
        </Txt>
        {stage ? <Pill toneName="primary" label={stageLabel(type, stage)} /> : null}
      </View>

      {savedNames.map((name, index) => (
        <View key={index} style={styles.saved}>
          <Icon name="check" size={18} color={colors.good} />
          <Txt style={{ flex: 1 }}>{t('visitForm.saved', { name })}</Txt>
        </View>
      ))}

      {!record ? (
        <>
          <Txt variant="small">{t('visitForm.identifyHint')}</Txt>
          <Button title={t('visitForm.identify')} icon="form" onPress={fillRecord} />
        </>
      ) : open.length === 0 ? (
        saved.length === 0 ? <Txt variant="small">{t('forms.noFollowUpsAtStage')}</Txt> : null
      ) : (
        <>
          {saved.length === 0 ? <Txt variant="small">{t('visitForm.required')}</Txt> : null}
          {open.map(({ event }) => (
            <Button
              key={event.id}
              title={event.name}
              icon="form"
              variant={saved.length ? 'secondary' : 'primary'}
              onPress={() => fillEvent(event.id)}
            />
          ))}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  saved: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});

import { router } from 'expo-router';
import { Alert, View } from 'react-native';

import { AnswerList } from '@/components/forms/answer-list';
import { Button, Card, Header, Screen, Txt } from '@/components/ui';
import { formatDate, t } from '@/i18n';
import { recordLabel } from '@/lib/forms/queries';
import { fieldsOf } from '@/lib/forms/schema';
import { attentionItems, resolveAttention, useForms } from '@/lib/forms/store';
import { syncNow } from '@/lib/forms/sync';
import type { LocalRecord, LocalResponse } from '@/lib/forms/types';
import { space } from '@/theme/tokens';

/**
 * Entries the server refused or changed while the agent was offline. Nothing is ever dropped
 * silently: the agent keeps the server copy, keeps theirs, corrects it, or discards it.
 */
export default function AttentionScreen() {
  const s = useForms((state) => state);
  const items = attentionItems(s);

  const confirmDiscard = (kind: 'record' | 'response', key: string) =>
    Alert.alert(t('forms.attention.discardTitle'), t('forms.attention.discardBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('forms.attention.discard'), style: 'destructive', onPress: () => void resolveAttention(kind, key, 'discard') },
    ]);

  return (
    <Screen header={<Header title={t('forms.attention.title')} />}>
      {items.length === 0 ? <Txt variant="small">{t('forms.attention.empty')}</Txt> : null}
      {items.map(({ kind, item }) => {
        const attention = item.attention!;
        const isRecord = kind === 'record';
        const template = isRecord
          ? s.catalog.trackableObjects.find((x) => x.id === (item as LocalRecord).trackable_object_id)
          : s.catalog.followUpEvents.find((x) => x.id === (item as LocalResponse).follow_up_event_id);
        const title = isRecord ? recordLabel(item as LocalRecord, s) : (template?.name ?? '');
        const fields = template ? fieldsOf(template.schema) : [];
        const fix = () =>
          router.push({
            pathname: '/forms/fill',
            params: {
              kind,
              template: String(template?.id ?? ''),
              key: item.key,
              ...(isRecord ? {} : { record: (item as LocalResponse).record_key ?? '' }),
            },
          });
        return (
          <Card key={`${kind}:${item.key}`}>
            <Txt variant="heading">{title}</Txt>
            <Txt variant="small">
              {template?.name} · {formatDate(item.updated_at)}
            </Txt>
            <Txt>{t(`forms.attention.${attention.reason ?? attention.status}`)}</Txt>
            {attention.server && attention.reason === 'stale' ? (
              <View style={{ gap: space.sm }}>
                <Txt variant="label">{t('forms.attention.serverVersion')}</Txt>
                <AnswerList fields={fields} answers={attention.server.answers} catalog={s.catalog} />
              </View>
            ) : null}
            <View style={{ gap: space.sm }}>
              {attention.reason === 'stale' ? (
                <>
                  <Button title={t('forms.attention.keepServer')} variant="secondary" onPress={() => void resolveAttention(kind, item.key, 'server')} />
                  <Button
                    title={t('forms.attention.keepMine')}
                    onPress={async () => {
                      await resolveAttention(kind, item.key, 'mine');
                      void syncNow();
                    }}
                  />
                </>
              ) : null}
              {attention.status === 'invalid' && template ? <Button title={t('forms.attention.fix')} onPress={fix} /> : null}
              <Button title={t('forms.attention.discard')} variant="link" onPress={() => confirmDiscard(kind, item.key)} />
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}

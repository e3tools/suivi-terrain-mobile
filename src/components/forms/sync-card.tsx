import { router } from 'expo-router';
import { View } from 'react-native';

import { Banner, Button, Card, Txt } from '@/components/ui';
import { formatDate, formatTime, t } from '@/i18n';
import { attentionItems, unsentCount, useForms } from '@/lib/forms/store';
import { syncNow } from '@/lib/forms/sync';
import { space } from '@/theme/tokens';

/** Where the phone stands with the server: what waits to be sent, what needs the agent, last sync. */
export function SyncCard() {
  const s = useForms((state) => state);
  const unsent = unsentCount(s);
  const attention = attentionItems(s).length;
  const last = s.meta.lastSyncAt;
  return (
    <View style={{ gap: space.md }}>
      {attention > 0 ? (
        <Banner
          toneName="bad"
          icon="alert"
          title={t('forms.attentionCount', { count: attention })}
          body={t('forms.attentionBody')}
          onPress={() => router.push('/forms/attention')}
        />
      ) : null}
      {s.lastError === 'network' ? <Banner toneName="warn" icon="info" body={t('forms.offline')} /> : null}
      {s.lastError && s.lastError !== 'network' ? <Banner toneName="warn" icon="alert" body={t('forms.syncFailed')} /> : null}
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt style={{ fontWeight: '700' }}>{unsent > 0 ? t('forms.unsent', { count: unsent }) : t('forms.allSent')}</Txt>
          <Txt variant="small">
            {last ? t('forms.lastSync', { time: `${formatDate(last)} ${formatTime(last)}` }) : t('forms.neverSynced')}
          </Txt>
        </View>
        <Button
          title={s.syncing ? t('forms.syncing') : t('forms.syncNow')}
          variant="secondary"
          icon="refresh"
          loading={s.syncing}
          onPress={() => void syncNow()}
        />
      </Card>
    </View>
  );
}

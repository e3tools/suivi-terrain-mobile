import { router } from 'expo-router';
import { useState } from 'react';

import { Banner, Button, Field, Header, Screen, Txt } from '@/components/ui';
import { formatTime, t } from '@/i18n';
import { setCurrentVisit, useCurrentVisit } from '@/lib/current-visit';
import { submit } from '@/lib/queue';

/**
 * Cancel a visit started at the wrong site (Brice, 5 Nov 2026). Before check-out only, with a
 * reason. The server keeps the visit as "cancelled", shown to the supervisor, not counted. Goes
 * through the retry queue like every other visit write, so it also works without signal.
 */
export default function CancelVisitScreen() {
  const visit = useCurrentVisit();
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);

  if (!visit) {
    return (
      <Screen>
        <Button title={t('common.back')} variant="secondary" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  async function confirm() {
    setSending(true);
    try {
      await submit({ kind: 'cancel', localId: visit!.localId, note: note.trim() });
      await setCurrentVisit(null);
      router.dismissTo('/');
    } finally {
      setSending(false);
    }
  }

  return (
    <Screen
      header={
        <Header
          title={t('cancelVisit.title')}
          subtitle={t('cancelVisit.subtitle', {
            worksite: visit.worksite.name,
            time: formatTime(visit.serverArrivedAt ?? visit.arrivedAt),
          })}
        />
      }
      footer={
        <>
          <Button
            title={t('cancelVisit.confirm')}
            variant="dark"
            icon="close"
            loading={sending}
            disabled={!note.trim()}
            onPress={confirm}
          />
          <Button title={t('cancelVisit.keep')} variant="link" onPress={() => router.back()} />
        </>
      }>
      <Banner toneName="warn" icon="info" body={t('cancelVisit.explain')} />
      <Field label={t('cancelVisit.reason')} hint={t('cancelVisit.reasonHint')} multiline value={note} onChangeText={setNote} />
      {visit.queued ? <Txt variant="small">{t('cancelVisit.queued')}</Txt> : null}
    </Screen>
  );
}

import { router } from 'expo-router';

import { Banner } from '@/components/ui';
import { t } from '@/i18n';
import { attentionItems, unsentCount, useForms } from '@/lib/forms/store';

/** Home-screen door to the MIS forms, with what waits to be sent or reviewed. */
export function FormsEntry() {
  const s = useForms((state) => state);
  if (!s.ready) return null;
  const attention = attentionItems(s).length;
  const unsent = unsentCount(s);
  const detail = attention
    ? t('forms.attentionCount', { count: attention })
    : unsent
      ? t('forms.unsent', { count: unsent })
      : t('forms.entryBody');
  return (
    <Banner
      toneName={attention ? 'bad' : 'primary'}
      icon={attention ? 'alert' : 'info'}
      title={t('forms.entryTitle')}
      body={detail}
      onPress={() => router.push('/forms')}
    />
  );
}

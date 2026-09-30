import { Pill } from '@/components/ui';
import { t } from '@/i18n';

/** Waiting to send, or waiting for the agent. Nothing when the item is in step with the server. */
export function RecordStatus({ doc }: { doc: { pending: boolean; attention: unknown } }) {
  if (doc.attention) return <Pill toneName="bad" icon="alert" label={t('forms.needsAttention')} />;
  if (doc.pending) return <Pill toneName="warn" icon="upload" label={t('forms.pending')} />;
  return null;
}

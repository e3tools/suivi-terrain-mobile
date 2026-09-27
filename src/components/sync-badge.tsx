import { Pill } from '@/components/ui';
import { t } from '@/i18n';
import { usePendingCount } from '@/lib/queue';

export function SyncBadge() {
  const pending = usePendingCount();
  return pending === 0 ? (
    <Pill toneName="good" icon="check" label={t('sync.synced')} />
  ) : (
    <Pill toneName="warn" icon="upload" label={t('sync.pending', { count: pending })} />
  );
}

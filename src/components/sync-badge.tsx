import { Alert, Pressable } from 'react-native';

import { Pill } from '@/components/ui';
import { formatTime, t } from '@/i18n';
import { flush, pendingOps, usePendingCount } from '@/lib/queue';

function showDetails() {
  const lines = pendingOps().map((op) => {
    const size = op.bytes != null ? ` · ${Math.round(op.bytes / 1024)} KB` : '';
    const what = `${t(`sync.kinds.${op.kind}`)} · ${formatTime(op.createdAt)}${size}`;
    return op.lastError ? `${what}\n${t('sync.lastError')}: ${op.lastError}` : what;
  });
  Alert.alert(t('sync.detailsTitle'), lines.join('\n\n'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('common.retry'), onPress: () => void flush() },
  ]);
}

export function SyncBadge() {
  const pending = usePendingCount();
  if (pending === 0) return <Pill toneName="good" icon="check" label={t('sync.synced')} />;
  return (
    <Pressable accessibilityRole="button" onPress={showDetails}>
      <Pill toneName="warn" icon="upload" label={t('sync.pending', { count: pending })} />
    </Pressable>
  );
}

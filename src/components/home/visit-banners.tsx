import { router } from 'expo-router';
import { View } from 'react-native';

import { Banner } from '@/components/ui';
import { formatTime, t } from '@/i18n';
import type { Visit } from '@/lib/api';
import type { CurrentVisit } from '@/lib/current-visit';
import { space } from '@/theme/tokens';

export function VisitBanners({ current, needingReason }: { current: CurrentVisit | null; needingReason: Visit[] }) {
  return (
    <View style={{ gap: space.md }}>
      {current ? (
        <Banner
          toneName="primary"
          icon="clock"
          title={t('home.openVisitTitle', { worksite: current.worksite.name })}
          body={t('home.openVisitBody', { time: formatTime(current.serverArrivedAt ?? current.arrivedAt) })}
          onPress={() => router.push('/on-site')}
        />
      ) : null}
      {needingReason.slice(0, 2).map((visit) => (
        <Banner
          key={visit.id}
          toneName="warn"
          icon="warning"
          title={t('home.reasonBannerTitle', { worksite: visit.worksite.name })}
          body={visit.unverified_reason === 'no_checkout' ? t('home.reasonBannerNoCheckout') : t('home.reasonBannerOther')}
          onPress={() => router.push({ pathname: '/exception', params: { visitId: visit.id } })}
        />
      ))}
    </View>
  );
}

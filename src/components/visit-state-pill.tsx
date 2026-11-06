import { Pill, type Tone } from '@/components/ui';
import type { IconName } from '@/components/icon';
import { t } from '@/i18n';
import type { VisitState } from '@/lib/api';

const LOOK: Record<VisitState, { tone: Tone; icon: IconName }> = {
  verified: { tone: 'good', icon: 'check' },
  unverified: { tone: 'warn', icon: 'alert' },
  missed: { tone: 'bad', icon: 'warning' },
  in_progress: { tone: 'primary', icon: 'clock' },
  cancelled: { tone: 'neutral', icon: 'close' },
};

/** Colour, icon and word together: status is never carried by colour alone. */
export function VisitStatePill({ state }: { state: VisitState }) {
  const { tone, icon } = LOOK[state];
  return <Pill toneName={tone} icon={icon} label={t(`visitState.${state}`)} />;
}

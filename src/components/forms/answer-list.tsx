import { View } from 'react-native';

import { Txt } from '@/components/ui';
import { t } from '@/i18n';
import { isEmpty, parseLocation, type FieldDef } from '@/lib/forms/schema';
import type { Catalog } from '@/lib/forms/store';
import type { Answers } from '@/lib/forms/types';
import { space } from '@/theme/tokens';

function display(field: FieldDef, value: unknown, catalog: Catalog): string {
  if (field.kind === 'bool') return value ? t('forms.yes') : t('forms.no');
  if (field.kind === 'multi' && Array.isArray(value)) return value.join(', ');
  if (field.kind === 'geolocation') {
    const p = parseLocation(value);
    return p ? `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` : String(value);
  }
  if (field.kind === 'unit') return catalog.units.find((u) => u.id === value)?.name ?? `#${value}`;
  if (field.kind === 'record') {
    const options = catalog.options[String(field.validators.trackable_object_id ?? '')] ?? [];
    return options.find((o) => o.id === value)?.label ?? `#${value}`;
  }
  return String(value);
}

/** Read-only answers: label, then value. Photos are shown by the caller. */
export function AnswerList({ fields, answers, catalog }: { fields: FieldDef[]; answers: Answers; catalog: Catalog }) {
  return (
    <View style={{ gap: space.md }}>
      {fields
        .filter((f) => f.kind !== 'file' && !isEmpty(answers[f.name]))
        .map((field) => (
          <View key={field.name} style={{ gap: 2 }}>
            <Txt variant="small">{field.label}</Txt>
            <Txt>{display(field, answers[field.name], catalog)}</Txt>
          </View>
        ))}
    </View>
  );
}

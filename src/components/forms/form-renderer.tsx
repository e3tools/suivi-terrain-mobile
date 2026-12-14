import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { OptionsModal, UnitPicker } from '@/components/forms/pickers';
import { Button, Choice, Txt } from '@/components/ui';
import { intlLocale, t } from '@/i18n';
import { accessToken, attachmentUrl } from '@/lib/api';
import { requestFormPhoto } from '@/lib/forms/capture';
import type { FormContext } from '@/lib/forms/context';
import {
  autoValue,
  choicesOf,
  formatLocation,
  isShown,
  parseLocation,
  warningsOf,
  type FieldDef,
  type FieldError,
} from '@/lib/forms/schema';
import type { Catalog } from '@/lib/forms/store';
import type { Answers, RemoteAttachment } from '@/lib/forms/types';
import { getFix } from '@/lib/location';
import { colors, radius, space } from '@/theme/tokens';

export type RendererProps = {
  fields: FieldDef[];
  answers: Answers;
  onChange: (name: string, value: unknown) => void;
  parent: Answers;
  /** Earlier visits and the record's village (follow-ups only). */
  ctx?: FormContext;
  errors: Record<string, FieldError>;
  /** Photos taken on this phone, by field (not sent yet). */
  localPhotos: Record<string, string>;
  /** Photos already on the server, by field. */
  remotePhotos: Record<string, RemoteAttachment>;
  catalog: Catalog;
  readOnly?: boolean;
};

/** Draws a MIS form from its schema. Fields hidden by a display condition are not drawn. */
export function FormRenderer(props: RendererProps) {
  return (
    <View style={{ gap: space.xl }}>
      {props.fields
        .filter((field) => isShown(field, props.answers, props.parent, props.ctx))
        .map((field) => (
          <FieldBlock key={field.name} field={field} {...props} />
        ))}
    </View>
  );
}

function FieldBlock({ field, answers, onChange, errors, readOnly, ...rest }: RendererProps & { field: FieldDef }) {
  const error = errors[field.name];
  // An answer worked out by the form (server sets the same): shown, not editable.
  const auto = autoValue(field, answers, rest.parent, rest.ctx) !== undefined;
  const warnings = warningsOf(field, answers, rest.parent, rest.ctx);
  const choices = choicesOf(field, answers, rest.parent, rest.ctx);
  return (
    <View style={{ gap: space.sm }} accessibilityLabel={field.label}>
      <Txt style={styles.label}>
        {field.label}
        {field.required ? <Text style={styles.required}> *</Text> : null}
      </Txt>
      {field.help ? <Txt variant="small">{field.help}</Txt> : null}
      {auto ? (
        <View style={[styles.input, styles.autoValue]}>
          <Txt style={{ flex: 1 }}>{Array.isArray(answers[field.name]) ? (answers[field.name] as unknown[]).join(', ') : String(answers[field.name])}</Txt>
          <Txt variant="small">{t('forms.autoFilled')}</Txt>
        </View>
      ) : (
        <View pointerEvents={readOnly ? 'none' : 'auto'} style={readOnly && { opacity: 0.8 }}>
          <Widget
            field={choices === field.choices ? field : { ...field, choices }}
            value={answers[field.name]}
            set={(v) => onChange(field.name, v)}
            answers={answers}
            onChange={onChange}
            errors={errors}
            {...rest}
          />
        </View>
      )}
      {warnings.map((warning) => (
        <View key={warning} style={styles.errorRow}>
          <Icon name="alert" size={16} color={colors.warn} />
          <Txt style={styles.warning}>{warning}</Txt>
        </View>
      ))}
      {error ? (
        <View style={styles.errorRow}>
          <Icon name="alert" size={16} color={colors.bad} />
          <Txt style={styles.error}>{error.text ?? t(error.key, error.params)}</Txt>
        </View>
      ) : null}
    </View>
  );
}

type WidgetProps = RendererProps & { field: FieldDef; value: unknown; set: (value: unknown) => void };

function Widget(props: WidgetProps) {
  const { field, value, set } = props;
  switch (field.kind) {
    case 'textarea':
    case 'text':
      return (
        <TextInput
          value={typeof value === 'string' ? value : ''}
          onChangeText={(text) => set(text)}
          placeholder={field.placeholder}
          placeholderTextColor={colors.ink2}
          multiline={field.kind === 'textarea'}
          style={[styles.input, field.kind === 'textarea' && styles.textarea]}
        />
      );
    case 'integer':
    case 'number':
      return (
        <TextInput
          value={value === undefined || value === null ? '' : String(value)}
          onChangeText={(text) => {
            const clean = text.replace(',', '.').trim();
            if (clean === '') return set(null);
            const n = Number(clean);
            set(Number.isNaN(n) || clean.endsWith('.') ? clean : n);
          }}
          keyboardType={field.kind === 'integer' ? 'number-pad' : 'decimal-pad'}
          placeholder={field.placeholder}
          placeholderTextColor={colors.ink2}
          style={styles.input}
        />
      );
    case 'bool':
      return (
        <Choice
          columns
          options={[
            { value: 'true', label: t('forms.yes') },
            { value: 'false', label: t('forms.no') },
          ]}
          value={value === true ? 'true' : value === false ? 'false' : null}
          onChange={(v) => set(v === 'true')}
        />
      );
    case 'select':
      return field.choices.length <= 6 && field.display !== 'dropdown' ? (
        <Choice options={field.choices.map((c) => ({ value: c, label: c }))} value={(value as string) ?? null} onChange={set} />
      ) : (
        <ListPicker {...props} options={field.choices.map((c) => ({ value: c, label: c }))} />
      );
    case 'multi':
      return <MultiChoice {...props} />;
    case 'date':
      return <DateField {...props} />;
    case 'file':
      return <PhotoField {...props} />;
    case 'geolocation':
      return <LocationField {...props} />;
    case 'unit':
      return <UnitField {...props} />;
    case 'record': {
      const toId = String(field.validators.trackable_object_id ?? '');
      const options = (props.catalog.options[toId] ?? []).map((o) => ({ value: String(o.id), label: o.label }));
      return <ListPicker {...props} options={options} numeric empty={t('forms.noOptions')} />;
    }
    default:
      return null;
  }
}

function PickerButton({ label, placeholder, onPress, onClear }: { label: string | null; placeholder: string; onPress: () => void; onClear?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
      <Pressable accessibilityRole="button" onPress={onPress} style={[styles.input, styles.pickerButton]}>
        <Txt style={{ flex: 1, color: label ? colors.ink : colors.ink2 }} numberOfLines={2}>
          {label ?? placeholder}
        </Txt>
        <Icon name="chevronRight" color={colors.ink2} />
      </Pressable>
      {label && onClear ? <Button title={t('forms.clear')} variant="link" onPress={onClear} /> : null}
    </View>
  );
}

function ListPicker({ field, value, set, options, numeric, empty }: WidgetProps & { options: { value: string; label: string }[]; numeric?: boolean; empty?: string }) {
  const [open, setOpen] = useState(false);
  const selected = value === undefined || value === null ? null : String(value);
  const label = options.find((o) => o.value === selected)?.label ?? null;
  return (
    <>
      <PickerButton label={label} placeholder={t('forms.choose')} onPress={() => setOpen(true)} onClear={field.required ? undefined : () => set(null)} />
      <OptionsModal
        visible={open}
        title={field.label}
        options={options}
        selected={selected}
        onSelect={(v) => set(numeric ? Number(v) : v)}
        onClose={() => setOpen(false)}
        empty={empty}
      />
    </>
  );
}

function MultiChoice({ field, value, set }: WidgetProps) {
  const chosen = new Set(Array.isArray(value) ? (value as string[]) : []);
  return (
    <View style={{ gap: space.sm }}>
      {field.choices.map((choice) => {
        const on = chosen.has(choice);
        return (
          <Pressable
            key={choice}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            onPress={() => {
              const next = new Set(chosen);
              if (on) next.delete(choice);
              else next.add(choice);
              set(field.choices.filter((c) => next.has(c)));
            }}
            style={[styles.checkRow, on && styles.checkRowOn]}>
            <View style={[styles.box, on && styles.boxOn]}>{on ? <Icon name="check" size={16} color="#FFFFFF" /> : null}</View>
            <Txt style={{ flex: 1 }}>{choice}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

function toIso(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function DateField({ field, value, set }: WidgetProps) {
  const current = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : null;
  const bound = (raw: unknown) => (raw === 'today' ? new Date() : typeof raw === 'string' && raw ? new Date(`${raw}T12:00:00`) : undefined);
  const minimumDate = bound(field.validators.min);
  const maximumDate = bound(field.validators.max);
  if (Platform.OS === 'web') {
    return (
      <TextInput value={typeof value === 'string' ? value : ''} onChangeText={set} placeholder={t('forms.datePlaceholder')} placeholderTextColor={colors.ink2} style={styles.input} />
    );
  }
  if (Platform.OS === 'android') {
    return (
      <PickerButton
        label={current ? current.toLocaleDateString(intlLocale()) : null}
        placeholder={t('forms.choose')}
        onPress={() =>
          DateTimePickerAndroid.open({
            value: current ?? new Date(),
            mode: 'date',
            minimumDate,
            maximumDate,
            onChange: (event, date) => {
              if (event.type === 'set' && date) set(toIso(date));
            },
          })
        }
        onClear={field.required ? undefined : () => set(null)}
      />
    );
  }
  // iOS's compact picker always displays a date, even with no answer. Until the agent picks one,
  // show a button instead, so an empty required date is visible as empty.
  if (!current) {
    const start = maximumDate && maximumDate < new Date() ? maximumDate : minimumDate && minimumDate > new Date() ? minimumDate : new Date();
    return <PickerButton label={null} placeholder={t('forms.choose')} onPress={() => set(toIso(start))} />;
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <DateTimePicker
        value={current}
        mode="date"
        display="compact"
        locale={intlLocale()}
        minimumDate={minimumDate}
        maximumDate={maximumDate}
        onChange={(_, date) => date && set(toIso(date))}
      />
      {!field.required ? <Button title={t('forms.clear')} variant="link" onPress={() => set(null)} /> : null}
    </View>
  );
}

function AuthImage({ path }: { path: string }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    accessToken().then(setToken);
  }, []);
  if (!token) return <View style={styles.photo} />;
  return <Image source={{ uri: attachmentUrl(path), headers: { Authorization: `Bearer ${token}` } }} style={styles.photo} contentFit="cover" cachePolicy="memory-disk" />;
}

function PhotoField({ field, localPhotos, remotePhotos }: WidgetProps) {
  const local = localPhotos[field.name];
  const remote = remotePhotos[field.name];
  return (
    <View style={{ gap: space.sm }}>
      {local ? (
        <>
          <Image source={{ uri: local }} style={styles.photo} contentFit="cover" />
          <Txt variant="small">{t('forms.photoWaiting')}</Txt>
        </>
      ) : remote ? (
        <AuthImage path={remote.url} />
      ) : null}
      <Button
        title={local || remote ? t('forms.retakePhoto') : t('forms.takePhoto')}
        variant="secondary"
        icon="camera"
        onPress={() => {
          // The answer becomes the "Attachment" marker only once a photo comes back.
          requestFormPhoto(field.name);
          router.push({ pathname: '/camera', params: { purpose: 'form' } });
        }}
      />
    </View>
  );
}

function LocationField({ value, set }: WidgetProps) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const parsed = parseLocation(value);
  return (
    <View style={{ gap: space.sm }}>
      {parsed ? (
        <Txt>
          {parsed.lat.toFixed(5)}, {parsed.lng.toFixed(5)}
          {parsed.accuracy ? ` · ${t('forms.accuracy', { m: Math.round(parsed.accuracy) })}` : ''}
        </Txt>
      ) : null}
      {failed ? <Txt style={styles.error}>{t('forms.locationFailed')}</Txt> : null}
      <Button
        title={busy ? t('forms.locating') : t('forms.useLocation')}
        variant="secondary"
        icon="pin"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          setFailed(false);
          const result = await getFix();
          setBusy(false);
          if ('fix' in result) set(formatLocation(result.fix.lat, result.fix.lng, result.fix.accuracy_m));
          else setFailed(true);
        }}
      />
    </View>
  );
}

function UnitField({ field, value, set, catalog }: WidgetProps) {
  const [open, setOpen] = useState(false);
  const restricted = field.validators.administrative_level_restriction === 'true';
  const maxOrder = field.validators.max_admin_level_order ? Number(field.validators.max_admin_level_order) : null;
  const minOrder = field.validators.min_admin_level_order ? Number(field.validators.min_admin_level_order) : null;
  const unit = catalog.units.find((u) => u.id === value);
  return (
    <>
      <PickerButton
        label={unit ? `${unit.name} (${unit.level})` : null}
        placeholder={t('forms.choose')}
        onPress={() => setOpen(true)}
        onClear={field.required ? undefined : () => set(null)}
      />
      {unit?.zone ? (
        <Txt variant="small">
          {t(unit.zone === 'urban' ? 'forms.zoneUrban' : 'forms.zoneRural', { radius: unit.radius_m ?? '' })}
        </Txt>
      ) : null}
      <UnitPicker
        visible={open}
        units={catalog.units}
        allowedIds={restricted ? new Set(catalog.myUnitIds) : null}
        maxOrder={maxOrder}
        minOrder={minOrder}
        selected={typeof value === 'number' ? value : null}
        onSelect={set}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontWeight: '700' },
  required: { color: colors.bad },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: colors.ink,
  },
  textarea: { minHeight: 110, paddingTop: space.md, textAlignVertical: 'top' },
  pickerButton: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  error: { color: colors.bad, fontSize: 14 },
  warning: { flex: 1, color: colors.warn, fontSize: 14 },
  autoValue: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.muted },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 52,
    paddingHorizontal: space.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  checkRowOn: { borderColor: colors.primary, borderWidth: 2 },
  box: { width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: colors.ink2, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: colors.muted },
});

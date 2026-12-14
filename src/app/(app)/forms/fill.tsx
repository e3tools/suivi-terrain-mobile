import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { FormRenderer } from '@/components/forms/form-renderer';
import { Banner, Button, Centered, Header, Screen, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { takeFormPhoto } from '@/lib/forms/capture';
import { contextFor, NO_CONTEXT } from '@/lib/forms/context';
import { localPhotosOf, parentAnswers, recordLabel, remotePhotosOf } from '@/lib/forms/queries';
import { ATTACHMENT, fieldsOf, validate, visibleAnswers, withAuto, type FieldError } from '@/lib/forms/schema';
import { getState, saveRecord, saveResponse, useForms } from '@/lib/forms/store';
import { checkInAtRecordSite } from '@/lib/forms/site-check-in';
import { syncNow } from '@/lib/forms/sync';
import type { Answers } from '@/lib/forms/types';

type Params = {
  kind: 'record' | 'response';
  template: string;
  key?: string;
  record?: string;
  /** Filled during a worksite visit: its check-in key, and the visited site (form 1). */
  visit?: string;
  worksite?: string;
  /** "checkin": a new sub-project from the check-in screen; once saved, check in at its site. */
  then?: string;
};

function serverErrors(errors: Record<string, string[]> | undefined): Record<string, FieldError> {
  const out: Record<string, FieldError> = {};
  for (const [name, messages] of Object.entries(errors ?? {})) out[name] = { key: '', text: messages.join(' ') };
  return out;
}

/**
 * Fill in (or correct) a record or a follow-up. Saving never needs signal: the answers are kept on
 * the phone and queued, and a sync starts in the background.
 */
export default function FillScreen() {
  const ready = useForms((state) => state.ready);
  // The answers are copied once when the screen opens, so wait until the phone's store is loaded.
  if (!ready) {
    return (
      <Screen header={<Header title={t('forms.title')} />}>
        <Centered>
          <ActivityIndicator />
        </Centered>
      </Screen>
    );
  }
  return <FillForm />;
}

function FillForm() {
  const params = useLocalSearchParams<Params>();
  const templateId = Number(params.template);
  const s = useForms((state) => state);
  const isRecord = params.kind === 'record';
  const template = isRecord
    ? s.catalog.trackableObjects.find((x) => x.id === templateId)
    : s.catalog.followUpEvents.find((x) => x.id === templateId);
  const existing = params.key ? (isRecord ? s.records[params.key] : s.responses[params.key]) : undefined;
  const recordKey = isRecord ? null : (params.record ?? (existing && 'record_key' in existing ? existing.record_key : null) ?? null);

  const [answers, setAnswers] = useState<Answers>(() => ({ ...(existing?.answers ?? {}) }));
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, FieldError>>(() => serverErrors(existing?.attention?.errors));
  const [saving, setSaving] = useState(false);

  // A photo coming back from the camera screen.
  useFocusEffect(
    useCallback(() => {
      const photo = takeFormPhoto();
      if (!photo) return;
      setPhotos((p) => ({ ...p, [photo.field]: photo.uri }));
      setAnswers((a) => ({ ...a, [photo.field]: ATTACHMENT }));
    }, [setPhotos, setAnswers]),
  );

  if (!template) {
    return (
      <Screen header={<Header title={t('forms.title')} />}>
        <Centered>
          <Txt>{t('forms.notFound')}</Txt>
        </Centered>
      </Screen>
    );
  }

  const fields = fieldsOf(template.schema);
  const parent = isRecord ? {} : parentAnswers(templateId, recordKey, s);
  // Earlier visits and the village, for questions that depend on them (context.ts).
  const ctx = isRecord ? NO_CONTEXT : contextFor(recordKey, existing?.key, s);
  // Answers worked out from the context (e.g. beneficiaries from the village's population).
  const effective = withAuto(fields, answers, parent, ctx);
  const canFill = 'can_create' in template ? template.can_create : template.can_fill;
  const record = recordKey ? s.records[recordKey] : undefined;

  async function save() {
    const found = validate(fields, effective, parent, ctx);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      const clean = visibleAnswers(fields, effective, parent, ctx);
      const files = Object.entries(photos).map(([field_name, uri]) => ({ field_name, uri }));
      if (isRecord) {
        const key = await saveRecord({
          key: existing?.key,
          trackable_object_id: templateId,
          answers: clean,
          files,
          visit_key: params.visit,
          worksite_id: params.worksite,
        });
        if (params.then === 'checkin' && !existing) {
          // Straight to the check-in at the new site; without signal, the record screen says why not yet.
          if (await checkInAtRecordSite(key, true)) return;
          router.replace({ pathname: '/forms/record/[key]', params: { key, notReady: '1' } });
          return;
        }
        void syncNow();
        if ((existing || params.visit) && router.canGoBack()) router.back();
        else router.replace({ pathname: '/forms/record/[key]', params: { key } });
      } else {
        await saveResponse({
          key: existing?.key,
          follow_up_event_id: templateId,
          record_key: recordKey,
          answers: clean,
          files,
          visit_key: params.visit,
        });
        void syncNow();
        if (router.canGoBack()) router.back();
        else if (recordKey) router.replace({ pathname: '/forms/record/[key]', params: { key: recordKey } });
        else router.replace('/forms');
      }
    } finally {
      setSaving(false);
    }
  }

  const hasErrors = Object.keys(errors).length > 0;
  return (
    <Screen
      header={<Header title={template.name} subtitle={record ? recordLabel(record, getState()) : undefined} />}
      footer={canFill ? <Button title={t('forms.save')} icon="check" loading={saving} onPress={save} /> : undefined}>
      {!canFill ? <Banner toneName="neutral" icon="info" body={t('forms.readOnly')} /> : null}
      {existing?.attention ? (
        <Banner toneName="bad" icon="alert" body={t(`forms.attention.${existing.attention.reason ?? existing.attention.status}`)} />
      ) : null}
      {hasErrors ? <Banner toneName="bad" icon="alert" body={t('forms.fixErrors')} /> : null}
      <FormRenderer
        fields={fields}
        answers={effective}
        ctx={ctx}
        onChange={(name, value) => {
          setAnswers((a) => ({ ...a, [name]: value }));
          if (errors[name]) setErrors(({ [name]: _removed, ...rest }) => rest);
        }}
        parent={parent}
        errors={errors}
        localPhotos={{ ...localPhotosOf(existing?.key, s), ...photos }}
        remotePhotos={remotePhotosOf(existing)}
        catalog={s.catalog}
        readOnly={!canFill}
      />
    </Screen>
  );
}

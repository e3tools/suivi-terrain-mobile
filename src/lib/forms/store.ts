/**
 * MIS forms on the phone, offline-first (merge plan D2): everything the agent may see is kept
 * locally, every change is saved locally first and queued in the outbox, and `sync.ts` exchanges
 * both ways when there is signal. State lives in memory and is written through to SQLite (db.ts).
 *
 * This is deliberately separate from the visit retry queue (src/lib/queue.ts): visits stay
 * online-first in this version.
 */
import { randomUUID } from 'expo-crypto';
import { useSyncExternalStore } from 'react';

import * as db from './db';
import { ATTACHMENT } from './schema';
import type {
  Answers,
  Attention,
  FollowUpEventType,
  LocalFile,
  LocalRecord,
  LocalResponse,
  OutboxOp,
  RemoteRecord,
  RemoteResponse,
  SyncPayload,
  TrackableObjectType,
  Unit,
} from './types';

export type Catalog = {
  trackableObjects: TrackableObjectType[];
  followUpEvents: FollowUpEventType[];
  units: Unit[];
  myUnitIds: number[];
  options: Record<string, { id: number; label: string }[]>;
};

type Meta = { userId: string | null; lastServerTime: string | null; lastSyncAt: string | null; fullNext: boolean };

export type FormsState = {
  ready: boolean;
  catalog: Catalog;
  records: Record<string, LocalRecord>;
  responses: Record<string, LocalResponse>;
  files: Record<string, LocalFile>;
  outbox: OutboxOp[];
  meta: Meta;
  syncing: boolean;
  lastError: string | null;
};

const EMPTY_CATALOG: Catalog = { trackableObjects: [], followUpEvents: [], units: [], myUnitIds: [], options: {} };
const EMPTY_META: Meta = { userId: null, lastServerTime: null, lastSyncAt: null, fullNext: true };

let state: FormsState = {
  ready: false,
  catalog: EMPTY_CATALOG,
  records: {},
  responses: {},
  files: {},
  outbox: [],
  meta: EMPTY_META,
  syncing: false,
  lastError: null,
};
const listeners = new Set<() => void>();

function set(patch: Partial<FormsState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export function getState() {
  return state;
}

export function useForms<T>(selector: (s: FormsState) => T): T {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => selector(state),
  );
}

export function setSyncStatus(patch: Pick<Partial<FormsState>, 'syncing' | 'lastError'>) {
  set(patch);
}

async function saveMeta(meta: Meta, catalog?: Catalog) {
  const docs: Record<string, unknown> = { meta };
  if (catalog) docs.catalog = catalog;
  await db.putDocs('meta', docs);
}

/** Load what the phone has for this user. Another user's data on the same phone is wiped. */
export async function initForms(userId: string) {
  let { docs, outbox } = await db.loadAll();
  const meta = (docs.meta.meta as Meta | undefined) ?? EMPTY_META;
  if (meta.userId !== userId) {
    await db.clearAll();
    docs = { meta: {}, records: {}, responses: {}, files: {} };
    outbox = [];
  }
  const nextMeta = { ...EMPTY_META, ...(meta.userId === userId ? meta : {}), userId };
  await saveMeta(nextMeta);
  set({
    ready: true,
    catalog: (docs.meta.catalog as Catalog | undefined) ?? EMPTY_CATALOG,
    records: docs.records as Record<string, LocalRecord>,
    responses: docs.responses as Record<string, LocalResponse>,
    files: docs.files as Record<string, LocalFile>,
    outbox,
    meta: nextMeta,
  });
}

/** Signing out forgets everything (the caller warns first when something is unsent). */
export async function resetForms() {
  await db.clearAll();
  set({ ready: false, catalog: EMPTY_CATALOG, records: {}, responses: {}, files: {}, outbox: [], meta: EMPTY_META, lastError: null });
}

export function unsentCount(s: FormsState = state) {
  return s.outbox.length + Object.values(s.files).filter((f) => !f.uploaded).length;
}

export function attentionItems(s: FormsState = state) {
  return [
    ...Object.values(s.records).filter((r) => r.attention).map((r) => ({ kind: 'record' as const, item: r as LocalRecord | LocalResponse })),
    ...Object.values(s.responses).filter((r) => r.attention).map((r) => ({ kind: 'response' as const, item: r as LocalRecord | LocalResponse })),
  ];
}

// --- keys -------------------------------------------------------------------------------------

export function keyOf(remote: { id: number; client_uuid: string | null }) {
  return remote.client_uuid ?? `s:${remote.id}`;
}

// --- pull -------------------------------------------------------------------------------------

/** Merge a sync payload. Items waiting to be sent, or waiting for the agent, keep their local copy. */
export async function applyPull(payload: SyncPayload) {
  const catalog: Catalog = {
    trackableObjects: payload.trackable_objects,
    followUpEvents: payload.follow_up_events,
    units: payload.administrative_units,
    myUnitIds: payload.my_unit_ids,
    options: payload.trackable_object_options,
  };
  const records = { ...state.records };
  const responses = { ...state.responses };
  const keep = (doc: { pending: boolean; attention: Attention | null } | undefined) => doc && (doc.pending || doc.attention);

  const changedRecords: Record<string, LocalRecord> = {};
  for (const remote of payload.records) {
    const key = keyOf(remote);
    const local = records[key];
    if (keep(local)) {
      // Local answers win, but the stage is the server's to set.
      if (local && remote.stage !== undefined && local.stage !== remote.stage) {
        records[key] = changedRecords[key] = { ...local, stage: remote.stage };
      }
      continue;
    }
    records[key] = changedRecords[key] = fromRemoteRecord(remote);
  }
  const recordKeyById = new Map(Object.values(records).filter((r) => r.id !== null).map((r) => [r.id as number, r.key]));
  const changedResponses: Record<string, LocalResponse> = {};
  for (const remote of payload.responses) {
    const key = keyOf(remote);
    if (keep(responses[key])) continue;
    responses[key] = changedResponses[key] = fromRemoteResponse(remote, recordKeyById);
  }

  // Drop what the server no longer shows us (unless it is still ours to send).
  const recordIds = new Set(payload.record_ids);
  const responseIds = new Set(payload.response_ids);
  const goneRecords = Object.values(records).filter((r) => r.id !== null && !recordIds.has(r.id) && !keep(r)).map((r) => r.key);
  const goneResponses = Object.values(responses).filter((r) => r.id !== null && !responseIds.has(r.id) && !keep(r)).map((r) => r.key);
  goneRecords.forEach((key) => delete records[key]);
  goneResponses.forEach((key) => delete responses[key]);

  const meta: Meta = { ...state.meta, lastServerTime: payload.server_time, lastSyncAt: new Date().toISOString(), fullNext: false };
  await db.putDocs('records', changedRecords);
  await db.putDocs('responses', changedResponses);
  await db.deleteDocs('records', goneRecords);
  await db.deleteDocs('responses', goneResponses);
  await saveMeta(meta, catalog);
  set({ catalog, records, responses, meta });
}

function fromRemoteRecord(remote: RemoteRecord): LocalRecord {
  return {
    key: keyOf(remote),
    id: remote.id,
    trackable_object_id: remote.trackable_object_id,
    answers: remote.answers,
    stage: remote.stage,
    visit_key: remote.visit_key || undefined,
    version: remote.version,
    created_by_me: remote.created_by_me,
    created_at: remote.created_at,
    updated_at: remote.updated_at,
    attachments: remote.attachments,
    pending: false,
    attention: null,
  };
}

function fromRemoteResponse(remote: RemoteResponse, recordKeyById: Map<number, string>): LocalResponse {
  return {
    key: keyOf(remote),
    id: remote.id,
    follow_up_event_id: remote.follow_up_event_id,
    record_key: remote.record_id === null ? null : (recordKeyById.get(remote.record_id) ?? `s:${remote.record_id}`),
    answers: remote.answers,
    visit_key: remote.visit_key || undefined,
    version: remote.version,
    created_by_me: remote.created_by_me,
    created_at: remote.created_at,
    updated_at: remote.updated_at,
    attachments: remote.attachments,
    pending: false,
    attention: null,
  };
}

// --- local edits ------------------------------------------------------------------------------

type NewFile = { field_name: string; uri: string };

async function enqueue(kind: 'record' | 'response', key: string, isNew: boolean) {
  if (state.outbox.some((op) => op.kind === kind && op.key === key)) return; // latest answers go anyway
  const op = { kind, op: isNew ? ('create' as const) : ('update' as const), key };
  const seq = await db.addOp(op);
  set({ outbox: [...state.outbox, { ...op, seq }] });
}

async function addFiles(ownerKind: 'record' | 'response', ownerKey: string, answers: Answers, files: NewFile[]) {
  if (!files.length) return;
  const entries: Record<string, LocalFile> = {};
  for (const file of files) {
    if (answers[file.field_name] !== ATTACHMENT) continue;
    // A new photo for the same field replaces one not yet sent.
    const previous = Object.values(state.files).find(
      (f) => f.owner_key === ownerKey && f.field_name === file.field_name && !f.uploaded,
    );
    const clientUuid = previous?.client_uuid ?? randomUUID();
    entries[clientUuid] = { client_uuid: clientUuid, owner_kind: ownerKind, owner_key: ownerKey, field_name: file.field_name, uri: file.uri, uploaded: false };
  }
  await db.putDocs('files', entries);
  set({ files: { ...state.files, ...entries } });
}

export async function saveRecord(input: {
  key?: string;
  trackable_object_id: number;
  answers: Answers;
  files: NewFile[];
  visit_key?: string;
  worksite_id?: string;
}) {
  const now = new Date().toISOString();
  const existing = input.key ? state.records[input.key] : undefined;
  const key = existing?.key ?? randomUUID();
  const record: LocalRecord = existing
    ? { ...existing, answers: input.answers, updated_at: now, pending: true, attention: null }
    : {
        key,
        id: null,
        trackable_object_id: input.trackable_object_id,
        answers: input.answers,
        visit_key: input.visit_key,
        worksite_id: input.worksite_id,
        version: 0,
        created_by_me: true,
        created_at: now,
        updated_at: now,
        attachments: [],
        pending: true,
        attention: null,
      };
  await db.putDocs('records', { [key]: record });
  set({ records: { ...state.records, [key]: record } });
  await addFiles('record', key, input.answers, input.files);
  await enqueue('record', key, record.id === null);
  return key;
}

export async function saveResponse(input: {
  key?: string;
  follow_up_event_id: number;
  record_key: string | null;
  answers: Answers;
  files: NewFile[];
  visit_key?: string;
}) {
  const now = new Date().toISOString();
  const existing = input.key ? state.responses[input.key] : undefined;
  const key = existing?.key ?? randomUUID();
  const response: LocalResponse = existing
    ? { ...existing, answers: input.answers, updated_at: now, pending: true, attention: null }
    : {
        key,
        id: null,
        follow_up_event_id: input.follow_up_event_id,
        record_key: input.record_key,
        answers: input.answers,
        visit_key: input.visit_key,
        version: 0,
        created_by_me: true,
        created_at: now,
        updated_at: now,
        attachments: [],
        pending: true,
        attention: null,
      };
  await db.putDocs('responses', { [key]: response });
  set({ responses: { ...state.responses, [key]: response } });
  await addFiles('response', key, input.answers, input.files);
  await enqueue('response', key, response.id === null);
  return key;
}

/** Mark a record or response as filled during a visit, on the phone only (the server links it at check-in). */
export async function tagVisit(kind: 'record' | 'response', key: string, visitKey: string) {
  const collection = kind === 'record' ? 'records' : 'responses';
  const doc = (state[collection] as Record<string, LocalRecord | LocalResponse>)[key];
  if (!doc || doc.visit_key) return;
  const next = { ...doc, visit_key: visitKey };
  await db.putDocs(collection, { [key]: next });
  set({ [collection]: { ...state[collection], [key]: next } } as Partial<FormsState>);
}

// --- outcomes of a push -----------------------------------------------------------------------

export async function finishOp(op: OutboxOp, outcome: { id: number; version: number } | { attention: Attention }) {
  const collection = op.kind === 'record' ? 'records' : 'responses';
  const docs = state[collection] as Record<string, LocalRecord | LocalResponse>;
  const doc = docs[op.key];
  await db.deleteOp(op.seq);
  const outbox = state.outbox.filter((o) => o.seq !== op.seq);
  if (!doc) {
    set({ outbox });
    return;
  }
  const next =
    'attention' in outcome
      ? { ...doc, pending: false, attention: outcome.attention }
      : { ...doc, id: outcome.id, version: outcome.version, pending: false, attention: null };
  await db.putDocs(collection, { [op.key]: next });
  set({ outbox, [collection]: { ...docs, [op.key]: next } } as Partial<FormsState>);
}

export async function markFileUploaded(clientUuid: string) {
  const file = state.files[clientUuid];
  if (!file) return;
  // Once on the server the photo comes back through sync; the local copy is no longer needed.
  await db.deleteDocs('files', [clientUuid]);
  const files = { ...state.files };
  delete files[clientUuid];
  set({ files });
}

// --- the agent resolves an item needing attention -----------------------------------------------

export async function resolveAttention(kind: 'record' | 'response', key: string, choice: 'server' | 'mine' | 'discard') {
  const collection = kind === 'record' ? 'records' : 'responses';
  const docs = { ...(state[collection] as Record<string, LocalRecord | LocalResponse>) };
  const doc = docs[key];
  if (!doc?.attention) return;
  const server = doc.attention.server;
  if (choice === 'server' && server) {
    docs[key] = { ...doc, answers: server.answers, version: server.version, attention: null };
  } else if (choice === 'mine' && server) {
    docs[key] = { ...doc, version: server.version, attention: null, pending: true };
    await db.putDocs(collection, { [key]: docs[key] });
    set({ [collection]: docs } as Partial<FormsState>);
    await enqueue(kind, key, false);
    return;
  } else if (doc.id === null) {
    delete docs[key];
    await db.deleteDocs(collection, [key]);
    const files = Object.values(state.files).filter((f) => f.owner_key === key).map((f) => f.client_uuid);
    await db.deleteDocs('files', files);
    const remaining = { ...state.files };
    files.forEach((f) => delete remaining[f]);
    set({ [collection]: docs, files: remaining } as Partial<FormsState>);
    return;
  } else {
    // Keep the server's copy: the next sync fetches everything again.
    docs[key] = { ...doc, attention: null };
    const meta = { ...state.meta, fullNext: true };
    await saveMeta(meta);
    set({ meta });
  }
  await db.putDocs(collection, { [key]: docs[key] });
  set({ [collection]: docs } as Partial<FormsState>);
}

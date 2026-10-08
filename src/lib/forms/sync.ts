/**
 * Exchanges MIS forms with the server when there is signal: send the outbox (in order, in batches),
 * upload photos whose record now exists on the server, then fetch what changed. Runs on app open,
 * when the connection comes back, when the app returns to the foreground, after each save, and on
 * "Sync now". Background sync while the app is closed is not attempted in this version.
 */
import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';

import { api, ApiError, NetworkError } from '@/lib/api';

import {
  applyPull,
  finishOp,
  getState,
  markFileUploaded,
  setSyncStatus,
} from './store';
import type { Attention, LocalRecord, LocalResponse, OutboxOp, PushItem, PushResult } from './types';

const BATCH = 50;
let running: Promise<void> | null = null;
let again = false;

/** Run a sync; if one is already running, run once more after it. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await syncOnce();
    } while (again);
  })().finally(() => (running = null));
  return running;
}

async function syncOnce() {
  if (!getState().ready) return;
  setSyncStatus({ syncing: true });
  try {
    await pushOutbox();
    await uploadFiles();
    const { meta } = getState();
    await applyPull(await api.formsSync(meta.fullNext ? null : meta.lastServerTime));
    setSyncStatus({ syncing: false, lastError: null });
  } catch (error) {
    const message =
      error instanceof NetworkError ? 'network' : error instanceof ApiError ? `http_${error.status}` : 'unknown';
    setSyncStatus({ syncing: false, lastError: message });
  }
}

function itemFor(op: OutboxOp): PushItem | null {
  const s = getState();
  if (op.kind === 'record') {
    const doc = s.records[op.key] as LocalRecord | undefined;
    if (!doc) return null;
    return op.op === 'create'
      ? {
          kind: 'record',
          op: 'create',
          client_uuid: doc.key,
          trackable_object_id: doc.trackable_object_id,
          answers: doc.answers,
          visit_key: doc.visit_key,
          worksite_id: doc.worksite_id,
        }
      : { kind: 'record', op: 'update', id: doc.id ?? undefined, client_uuid: doc.id === null ? doc.key : undefined, base_version: doc.version, answers: doc.answers };
  }
  const doc = s.responses[op.key] as LocalResponse | undefined;
  if (!doc) return null;
  if (op.op === 'update') {
    return { kind: 'response', op: 'update', id: doc.id ?? undefined, client_uuid: doc.id === null ? doc.key : undefined, base_version: doc.version, answers: doc.answers };
  }
  const record = doc.record_key ? s.records[doc.record_key] : undefined;
  return {
    kind: 'response',
    op: 'create',
    client_uuid: doc.key,
    follow_up_event_id: doc.follow_up_event_id,
    record_id: record?.id ?? undefined,
    record_client_uuid: record && record.id === null ? record.key : undefined,
    answers: doc.answers,
    visit_key: doc.visit_key,
  };
}

function attentionFrom(result: PushResult): Attention {
  return {
    status: result.status as Attention['status'],
    reason: result.reason,
    errors: result.errors,
    server: result.server ? { answers: result.server.answers, version: result.server.version } : undefined,
  };
}

async function pushOutbox() {
  for (;;) {
    const batch = getState().outbox.slice(0, BATCH);
    if (!batch.length) return;
    const ops: OutboxOp[] = [];
    const items: PushItem[] = [];
    for (const op of batch) {
      const item = itemFor(op);
      if (item === null) {
        await finishOp(op, { attention: { status: 'not_found' } });
        continue;
      }
      ops.push(op);
      items.push(item);
    }
    if (!items.length) continue;
    const { results } = await api.formsPush(items);
    for (const [index, result] of results.entries()) {
      const op = ops[index];
      if (result.status === 'created' || result.status === 'updated' || result.status === 'duplicate') {
        await finishOp(op, { id: result.id as number, version: result.version as number });
      } else {
        await finishOp(op, { attention: attentionFrom(result) });
      }
    }
  }
}

async function uploadFiles() {
  for (const file of Object.values(getState().files)) {
    if (file.uploaded) continue;
    const s = getState();
    const owner = file.owner_kind === 'record' ? s.records[file.owner_key] : s.responses[file.owner_key];
    if (!owner) {
      await markFileUploaded(file.client_uuid); // the record was discarded
      continue;
    }
    if (owner.id === null || owner.pending) continue; // answers first
    try {
      await api.uploadFormFile({ client_uuid: file.client_uuid, kind: file.owner_kind, owner_id: owner.id, field_name: file.field_name, uri: file.uri });
      await markFileUploaded(file.client_uuid);
    } catch (error) {
      // 400: the saved answers no longer expect this photo; 403/404: the record is out of reach.
      if (error instanceof ApiError && [400, 403, 404].includes(error.status)) await markFileUploaded(file.client_uuid);
      else throw error;
    }
  }
}

let started = false;

/** Sync now, whenever the connection returns, and whenever the app comes back to the front. */
export function startFormsSync() {
  if (started) return () => undefined;
  started = true;
  void syncNow();
  let wasConnected = true;
  const unsubscribeNet = NetInfo.addEventListener((net) => {
    const connected = !!net.isConnected && net.isInternetReachable !== false;
    if (connected && !wasConnected) void syncNow();
    wasConnected = connected;
  });
  const appState = AppState.addEventListener('change', (next) => {
    if (next === 'active') void syncNow();
  });
  return () => {
    started = false;
    unsubscribeNet();
    appState.remove();
  };
}

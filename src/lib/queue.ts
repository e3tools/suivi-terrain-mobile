/**
 * Retry queue for field submissions (Story 2.7).
 *
 * This is a queue, not a sync engine (CLAUDE.md non-negotiable 7): every write is
 * enqueued with its idempotency key and sent immediately; if the network fails it is
 * kept on the phone and retried in order with the same key. Nothing is reconciled and
 * there is no local-first data model. The server still records its own receipt time;
 * the capture time travels only as metadata (`client_captured_at`).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { syncNow as syncForms } from '@/lib/forms/sync';
import { api, ApiError, NetworkError, type CheckInPayload, type CheckOutBody, type ReasonCode, type StatusBody, type Visit } from '@/lib/api';

const STORAGE_KEY = 'queue.v1';

type Base = { id: string; localId: string; createdAt: string; lastError?: string };

export type Op = Base &
  (
    | {
        kind: 'check_in';
        payload: Omit<CheckInPayload, 'capture_token'> & { capture_token?: string };
        /** This build took a selfie on the site: the check-in names its token too. */
        selfie?: boolean;
      }
    | { kind: 'photo'; uri: string; slot?: 'selfie' }
    | { kind: 'status'; body: StatusBody }
    | {
        kind: 'check_out';
        body: CheckOutBody;
      }
    | { kind: 'reason'; code: ReasonCode; note?: string }
    | { kind: 'cancel'; note: string }
  );

type VisitRef = { serverId?: string; captureToken?: string; selfieToken?: string };
type State = { ops: Op[]; visits: Record<string, VisitRef> };

let state: State = { ops: [], visits: {} };
let loaded = false;
let flushing: Promise<void> | null = null;
const results = new Map<string, unknown>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

async function persist() {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  emit();
}

export async function loadQueue() {
  if (loaded) return;
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (raw) state = JSON.parse(raw);
  loaded = true;
  emit();
}

export function pendingCount() {
  return state.ops.length;
}

export function usePendingCount() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    pendingCount,
  );
}

export function serverIdFor(localId: string) {
  return state.visits[localId]?.serverId;
}

/** A cancel for this server visit is still waiting to be sent: the visit is over for the agent. */
export function cancelPendingFor(serverId: string) {
  return state.ops.some((op) => op.kind === 'cancel' && state.visits[op.localId]?.serverId === serverId);
}

/** Register a visit already known to the server (e.g. resumed after a restart). */
export async function linkVisit(localId: string, serverId: string, captureToken?: string) {
  await loadQueue();
  state.visits[localId] = { ...state.visits[localId], serverId, captureToken };
  await persist();
}

export async function setCaptureToken(localId: string, token: string, slot: 'site' | 'selfie' = 'site') {
  await loadQueue();
  state.visits[localId] = {
    ...state.visits[localId],
    ...(slot === 'selfie' ? { selfieToken: token } : { captureToken: token }),
  };
  await persist();
}

function keepPhoto(uri: string, id: string): string {
  if (Platform.OS === 'web') return uri;
  // Keep queued photos out of the cache directory, which the OS may clear.
  const dir = new Directory(Paths.document, 'queue');
  dir.create({ idempotent: true });
  const target = new File(dir, `${id}.jpg`);
  new File(uri).copy(target);
  return target.uri;
}

function dropPhoto(uri: string) {
  if (Platform.OS === 'web') return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone.
  }
}

type NewOp = Op extends infer T ? (T extends Op ? Omit<T, 'id' | 'createdAt'> : never) : never;

/**
 * Enqueue an operation and try to send everything now.
 * Resolves with the server response when it was sent, or `{ queued: true }` when it is waiting.
 */
export async function submit<T = unknown>(op: NewOp): Promise<{ queued: false; result: T } | { queued: true }> {
  await loadQueue();
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const full = { ...op, id, createdAt: new Date().toISOString() } as Op;
  if (full.kind === 'photo') full.uri = keepPhoto(full.uri, id);
  state.ops.push(full);
  await persist();
  await flush();
  if (results.has(id)) {
    const result = results.get(id) as T;
    results.delete(id);
    return { queued: false, result };
  }
  return { queued: true };
}

async function send(op: Op): Promise<unknown | 'wait'> {
  const ref = state.visits[op.localId] ?? {};
  switch (op.kind) {
    case 'check_in': {
      let token = op.payload.capture_token ?? ref.captureToken;
      if (!token) {
        // The phone was offline when the camera opened; get the token now.
        token = (await api.captureToken()).token;
        state.visits[op.localId] = { ...state.visits[op.localId], captureToken: token };
      }
      let selfieToken = ref.selfieToken;
      if (op.selfie && !selfieToken) {
        selfieToken = (await api.captureToken()).token;
        state.visits[op.localId] = { ...state.visits[op.localId], selfieToken };
      }
      if (op.payload.record_client_uuid) {
        // The site comes from form 1, which travels in the forms outbox: send it first.
        await syncForms().catch(() => undefined);
      }
      let visit: Visit;
      try {
        visit = await api.checkIn({
          ...op.payload,
          capture_token: token,
          ...(op.selfie ? { selfie_capture_token: selfieToken } : {}),
          client_captured_at: op.createdAt,
        });
      } catch (error) {
        // Form 1 has not reached the server yet: keep the check-in and try again later.
        if (error instanceof ApiError && error.code === 'site_not_ready') return 'wait';
        throw error;
      }
      state.visits[op.localId] = { ...state.visits[op.localId], serverId: visit.id };
      return visit;
    }
    case 'photo': {
      const photoToken = op.slot === 'selfie' ? ref.selfieToken : ref.captureToken;
      if (!photoToken) return 'wait';
      const result = await api.uploadPhoto(photoToken, op.uri);
      dropPhoto(op.uri);
      return result;
    }
    case 'status':
      if (!ref.serverId) return 'wait';
      return api.submitStatus(ref.serverId, op.body);
    case 'check_out':
      if (!ref.serverId) return 'wait';
      return api.checkOut(ref.serverId, { ...op.body, client_captured_at: op.createdAt });
    case 'reason':
      if (!ref.serverId) return 'wait';
      return api.submitReason(ref.serverId, op.code, op.note);
    case 'cancel':
      if (!ref.serverId) return 'wait';
      return api.cancelVisit(ref.serverId, op.note);
  }
}

function describe(error: unknown): string {
  if (error instanceof ApiError) return `HTTP ${error.status}${error.code ? ` (${error.code})` : ''}`;
  return error instanceof Error ? error.message : String(error);
}

/**
 * Send queued operations in order, per visit.
 *
 * A photo never holds up anything else: the server attaches it whenever it arrives,
 * so status and check-out go through even while a photo keeps failing. For the other
 * kinds, order within a visit is kept (check-in before status before check-out), and
 * a network failure stops the run because the network is probably down.
 */
export function flush(): Promise<void> {
  flushing ??= (async () => {
    await loadQueue();
    const blocked = new Set<string>();
    for (const op of [...state.ops]) {
      if (op.kind !== 'photo' && blocked.has(op.localId)) continue;
      let outcome: unknown;
      try {
        outcome = await send(op);
      } catch (error) {
        const retryable =
          error instanceof NetworkError || (error instanceof ApiError && error.status === 401);
        if (retryable) {
          op.lastError = describe(error);
          await persist();
          if (op.kind === 'photo') continue;
          break;
        }
        // A 4xx the server will never accept (e.g. an already-closed visit). Retrying cannot help.
        console.warn('Dropping queued operation', op.kind, error);
        if (op.kind === 'photo') dropPhoto(op.uri);
        outcome = error;
      }
      if (outcome === 'wait') {
        if (op.kind !== 'photo') blocked.add(op.localId);
        continue;
      }
      results.set(op.id, outcome);
      state.ops = state.ops.filter((o) => o.id !== op.id);
      await persist();
    }
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** What is waiting to be sent, for the sync details dialog. */
export function pendingOps(): { kind: Op['kind']; createdAt: string; lastError?: string; bytes?: number }[] {
  return state.ops.map((op) => ({
    kind: op.kind,
    createdAt: op.createdAt,
    lastError: op.lastError,
    bytes: op.kind === 'photo' ? fileSize(op.uri) : undefined,
  }));
}

function fileSize(uri: string): number | undefined {
  if (Platform.OS === 'web') return undefined;
  try {
    return new File(uri).size;
  } catch {
    return undefined;
  }
}

export async function clearQueue() {
  state.ops.forEach((op) => op.kind === 'photo' && dropPhoto(op.uri));
  state = { ops: [], visits: {} };
  await persist();
}

export function isVisit(value: unknown): value is Visit {
  return !!value && typeof value === 'object' && 'state' in value && 'worksite' in value;
}

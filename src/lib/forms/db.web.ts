/**
 * Web build (UI checks only): the same interface as db.ts, kept in localStorage. The field app
 * itself always runs the SQLite version.
 */
import type { OutboxOp } from './types';

export type Collection = 'meta' | 'records' | 'responses' | 'files';

const KEY = 'forms.web.v1';
type Data = { docs: Record<Collection, Record<string, unknown>>; outbox: OutboxOp[]; seq: number };

function read(): Data {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return { docs: { meta: {}, records: {}, responses: {}, files: {} }, outbox: [], seq: 0 };
}

function write(data: Data) {
  globalThis.localStorage?.setItem(KEY, JSON.stringify(data));
}

export async function loadAll() {
  const { docs, outbox } = read();
  return { docs, outbox };
}

export async function putDocs(collection: Collection, entries: Record<string, unknown>) {
  const data = read();
  Object.assign((data.docs[collection] ??= {}), entries);
  write(data);
}

export async function deleteDocs(collection: Collection, keys: string[]) {
  const data = read();
  for (const key of keys) delete data.docs[collection]?.[key];
  write(data);
}

export async function addOp(op: Omit<OutboxOp, 'seq'>): Promise<number> {
  const data = read();
  data.seq += 1;
  data.outbox.push({ ...op, seq: data.seq });
  write(data);
  return data.seq;
}

export async function deleteOp(seq: number) {
  const data = read();
  data.outbox = data.outbox.filter((op) => op.seq !== seq);
  write(data);
}

export async function clearAll() {
  globalThis.localStorage?.removeItem(KEY);
}

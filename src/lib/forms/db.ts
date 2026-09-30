/**
 * On-phone storage for MIS forms: SQLite, because an agent's records outgrow AsyncStorage on
 * Android (6 MB) and must survive days offline. Two tables: `docs` (one JSON row per template,
 * record, response, file…) and `outbox` (ordered pending uploads). The store keeps everything in
 * memory and writes through here.
 */
import * as SQLite from 'expo-sqlite';

import type { OutboxOp } from './types';

export type Collection = 'meta' | 'records' | 'responses' | 'files';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function db() {
  dbPromise ??= (async () => {
    const database = await SQLite.openDatabaseAsync('forms.db');
    await database.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS docs (collection TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL,
                                       PRIMARY KEY (collection, key));
      CREATE TABLE IF NOT EXISTS outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, value TEXT NOT NULL);
    `);
    return database;
  })();
  return dbPromise;
}

export async function loadAll(): Promise<{ docs: Record<Collection, Record<string, unknown>>; outbox: OutboxOp[] }> {
  const database = await db();
  const docs: Record<Collection, Record<string, unknown>> = { meta: {}, records: {}, responses: {}, files: {} };
  for (const row of await database.getAllAsync<{ collection: Collection; key: string; value: string }>(
    'SELECT collection, key, value FROM docs',
  )) {
    (docs[row.collection] ??= {})[row.key] = JSON.parse(row.value);
  }
  const outbox = (await database.getAllAsync<{ seq: number; value: string }>('SELECT seq, value FROM outbox ORDER BY seq')).map(
    (row) => ({ ...JSON.parse(row.value), seq: row.seq }) as OutboxOp,
  );
  return { docs, outbox };
}

export async function putDocs(collection: Collection, entries: Record<string, unknown>) {
  const database = await db();
  await database.withTransactionAsync(async () => {
    for (const [key, value] of Object.entries(entries)) {
      await database.runAsync('INSERT OR REPLACE INTO docs (collection, key, value) VALUES (?, ?, ?)', collection, key, JSON.stringify(value));
    }
  });
}

export async function deleteDocs(collection: Collection, keys: string[]) {
  if (!keys.length) return;
  const database = await db();
  await database.withTransactionAsync(async () => {
    for (const key of keys) await database.runAsync('DELETE FROM docs WHERE collection = ? AND key = ?', collection, key);
  });
}

export async function addOp(op: Omit<OutboxOp, 'seq'>): Promise<number> {
  const result = await (await db()).runAsync('INSERT INTO outbox (value) VALUES (?)', JSON.stringify(op));
  return result.lastInsertRowId;
}

export async function deleteOp(seq: number) {
  await (await db()).runAsync('DELETE FROM outbox WHERE seq = ?', seq);
}

export async function clearAll() {
  await (await db()).execAsync('DELETE FROM docs; DELETE FROM outbox;');
}

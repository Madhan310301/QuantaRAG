import type { Doc } from '@/engine/types';

/** Raise this when the reading of documents changes, so saved ones are read again. */
const READER = 1;

export interface Saved {
  id: string;
  name: string;
  added: number;
  bytes: Uint8Array;
  doc: Doc;
  reader: number;
}

/** Documents are kept in this browser only. Nothing is uploaded. */
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('quantarag', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('docs', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('docs', mode);
      const request = work(tx.objectStore('docs'));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const loadAll = () => run<Saved[]>('readonly', (s) => s.getAll());
export const save = (item: Omit<Saved, 'reader'>) => run('readwrite', (s) => s.put({ ...item, reader: READER }));
export const remove = (id: string) => run('readwrite', (s) => s.delete(id));
export const isCurrent = (item: Saved) => item.reader === READER;

export async function fingerprint(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return [...new Uint8Array(hash)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

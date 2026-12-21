/**
 * IndexedDB blob storage for large and binary files.
 * Every operation degrades gracefully when IndexedDB is unavailable (private mode, tests, old browsers).
 */
const DB_NAME = 'foundyos-blobs';
const STORE_NAME = 'blobs';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => resolve(request.result);
      // Do not cache a failed open: a transient failure (blocked upgrade, private mode) should not
      // disable blob storage until reload.
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });
  return dbPromise;
}

/**
 * Values are stored as a plain `{ type, buffer }` record rather than a raw Blob: some WebKit builds
 * reject Blob values in IndexedDB with "Error preparing Blob/File data to be stored in object store".
 * Older records written as Blobs are still read.
 */
interface StoredBlobRecord {
  __foundyBlob: 1;
  type: string;
  buffer: ArrayBuffer;
}

function isStoredBlobRecord(value: unknown): value is StoredBlobRecord {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { __foundyBlob?: unknown }).__foundyBlob === 1 &&
    (value as { buffer?: unknown }).buffer instanceof ArrayBuffer
  );
}

function readAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  // jsdom's Blob has no arrayBuffer(); FileReader is the portable fallback.
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read blob.'));
    reader.readAsArrayBuffer(blob);
  });
}

function recordToBlob(value: unknown): Blob | null {
  if (value instanceof Blob) return value;
  if (isStoredBlobRecord(value)) return new Blob([value.buffer], { type: value.type });
  return null;
}

function runRequest<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return openDb().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) {
          resolve(null);
          return;
        }
        try {
          const tx = db.transaction(STORE_NAME, mode);
          const request = action(tx.objectStore(STORE_NAME));
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => resolve(null);
          tx.onabort = () => resolve(null);
        } catch {
          resolve(null);
        }
      }),
  );
}

export function isBlobStoreAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

export async function putBlob(id: string, blob: Blob): Promise<boolean> {
  let value: Blob | StoredBlobRecord;
  try {
    const buffer = await readAsArrayBuffer(blob);
    const record: StoredBlobRecord = { __foundyBlob: 1, type: blob.type, buffer };
    value = record;
  } catch {
    value = blob;
  }
  const result = await runRequest('readwrite', (store) => store.put(value, id));
  return result !== null;
}

export async function getBlob(id: string): Promise<Blob | null> {
  const result = await runRequest<unknown>('readonly', (store) => store.get(id) as IDBRequest<unknown>);
  return recordToBlob(result);
}

export async function deleteBlob(id: string): Promise<void> {
  await runRequest('readwrite', (store) => store.delete(id));
}

export async function copyBlob(sourceId: string, targetId: string): Promise<boolean> {
  const blob = await getBlob(sourceId);
  if (!blob) return false;
  return putBlob(targetId, blob);
}

export async function listBlobIds(): Promise<string[]> {
  const keys = await runRequest<IDBValidKey[]>('readonly', (store) => store.getAllKeys());
  return Array.isArray(keys) ? keys.map(String) : [];
}

export async function exportBlobs(): Promise<Array<{ id: string; type: string; data: string }>> {
  const result: Array<{ id: string; type: string; data: string }> = [];
  const db = await openDb();
  if (!db) return result;
  // Read every key with its blob in one transaction, then encode after it has committed.
  // Encoding inside a cursor callback awaits FileReader, which lets the IndexedDB transaction
  // auto-commit; calling cursor.continue() after that throws TransactionInactiveError and a
  // backup containing any binary file would never finish.
  const entries = await new Promise<Array<{ id: IDBValidKey; value: unknown }>>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const keysRequest = store.getAllKeys();
      const valuesRequest = store.getAll();
      tx.oncomplete = () => {
        const keys = Array.isArray(keysRequest.result) ? keysRequest.result : [];
        const values = Array.isArray(valuesRequest.result) ? valuesRequest.result : [];
        resolve(keys.map((id, index) => ({ id, value: values[index] })));
      };
      tx.onerror = () => resolve([]);
      tx.onabort = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
  for (const entry of entries) {
    const blob = recordToBlob(entry.value);
    if (!blob) continue;
    try {
      result.push({ id: String(entry.id), type: blob.type, data: await blobToDataUrl(blob) });
    } catch {
      // Skip a blob that cannot be encoded rather than failing the entire backup.
    }
  }
  return result;
}

export async function importBlobs(items: Array<{ id: string; type: string; data: string }>): Promise<number> {
  let imported = 0;
  for (const item of items) {
    try {
      const blob = dataUrlToBlob(item.data);
      if (await putBlob(item.id, blob)) imported += 1;
    } catch {
      // Skip malformed backup entries individually.
    }
  }
  return imported;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read blob.'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, payload = ''] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(header)?.[1] ?? 'application/octet-stream';
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mime });
}

export async function clearBlobStore(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Used by tests and the Settings storage panel to reset the cached connection. */
export function resetBlobStoreConnection(): void {
  dbPromise = null;
}

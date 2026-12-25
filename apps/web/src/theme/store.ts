/** Imported theme images live only in this browser's IndexedDB. */
export interface Focus {
  /** Percent from the left / top used as CSS background-position. */
  x: number;
  y: number;
}

export interface StoredImage {
  blob: Blob;
  focus: Focus;
}

interface Row {
  bytes: ArrayBuffer;
  type: string;
  focus: Focus;
}

const DB = 'encore-theme';
const STORE = 'images';
export const DEFAULT_FOCUS: Focus = { x: 50, y: 30 };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Replace the stored pack with these images. Stored as bytes: some browsers cannot keep Blobs. */
export async function saveTheme(images: Record<string, Blob>): Promise<void> {
  const rows = await Promise.all(
    Object.entries(images).map(async ([key, blob]) => [key, { bytes: await blob.arrayBuffer(), type: blob.type, focus: DEFAULT_FOCUS }] as const),
  );
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  store.clear();
  for (const [key, row] of rows) store.put(row, key);
  await done(tx);
  db.close();
}

export async function loadTheme(): Promise<Record<string, StoredImage>> {
  try {
    const db = await open();
    const tx = db.transaction(STORE, 'readonly');
    const store = tx.objectStore(STORE);
    const [keys, rows] = await Promise.all([
      new Promise<IDBValidKey[]>((res, rej) => {
        const r = store.getAllKeys();
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      }),
      new Promise<Row[]>((res, rej) => {
        const r = store.getAll();
        r.onsuccess = () => res(r.result as Row[]);
        r.onerror = () => rej(r.error);
      }),
    ]);
    db.close();
    const out: Record<string, StoredImage> = {};
    keys.forEach((k, i) => {
      const row = rows[i]!;
      out[String(k)] = { blob: new Blob([row.bytes], { type: row.type }), focus: row.focus };
    });
    return out;
  } catch {
    // IndexedDB can be unavailable (private mode, in-app browsers): fall back to default art.
    return {};
  }
}

export async function setFocus(key: string, focus: Focus): Promise<void> {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  const req = store.get(key);
  req.onsuccess = () => {
    const row = req.result as Row | undefined;
    if (row) store.put({ ...row, focus }, key);
  };
  await done(tx);
  db.close();
}

export async function clearTheme(): Promise<void> {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).clear();
  await done(tx);
  db.close();
}

/** Tiny IndexedDB key-value store (large quota — suitable for audio files). */
const DB = "hajj-lesson-db";
const STORE = "kv";
let dbp: Promise<IDBDatabase> | null = null;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
export async function idbSet(key: string, val: unknown) {
  const d = await db();
  return new Promise<void>((res, rej) => {
    const tx = d.transaction(STORE, "readwrite");
    if (val === undefined || val === null) tx.objectStore(STORE).delete(key); else tx.objectStore(STORE).put(val, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}
export async function idbAll(): Promise<Record<string, unknown>> {
  const d = await db();
  return new Promise((res, rej) => {
    const out: Record<string, unknown> = {};
    const tx = d.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).openCursor();
    req.onsuccess = () => { const c = req.result; if (c) { out[String(c.key)] = c.value; c.continue(); } else res(out); };
    req.onerror = () => rej(req.error);
  });
}

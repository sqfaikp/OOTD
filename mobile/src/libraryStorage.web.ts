import type { Snapshot } from './archive';

// IndexedDB commits metadata, new photos and garbage collection together.
function open(id: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('ootd-library-' + id, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('library');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readLibrary(id: string): Promise<Snapshot | undefined> {
  const db = await open(id);
  try {
    return await new Promise<Snapshot | undefined>((resolve, reject) => {
      const tx = db.transaction('library');
      const cursor = tx.objectStore('library').openCursor();
      const media = new Map<string, string>();
      let json: string | undefined;
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        if (row.key === 'index') json = row.value;
        else media.set(String(row.key), row.value);
        row.continue();
      };
      tx.oncomplete = () => resolve(json ? { json, media } : undefined);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function writeLibrary(id: string, next: Snapshot, previous?: Snapshot) {
  const db = await open(id);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('library', 'readwrite');
      const store = tx.objectStore('library');
      const current = store.get('index');
      current.onsuccess = () => {
        // A second tab must not silently replace newer data with its old copy.
        if (current.result !== previous?.json) return tx.abort();
        for (const [key, uri] of next.media) if (!previous?.media.has(key)) store.put(uri, key);
        previous?.media.forEach((_, key) => {
          if (!next.media.has(key)) store.delete(key);
        });
        store.put(next.json, 'index');
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

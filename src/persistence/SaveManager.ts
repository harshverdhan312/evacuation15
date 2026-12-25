import type { SaveSnapshot } from '@/core/Types';

export const SAVE_SCHEMA_VERSION = 1;
export const AUTOSAVE_SLOT_ID = 'autosave_apt4b';

const DB_NAME = 'evacuation15_db';
const DB_VERSION = 1;
const STORE_SAVES = 'saves';

type MigrationFn = (snapshot: SaveSnapshot) => SaveSnapshot;

const MIGRATIONS: Record<number, MigrationFn> = {
  // Future schema migrations (e.g., 1 -> 2) plug in cleanly here.
};

/**
 * Pure helper validating and migrating a serialized SaveSnapshot forward.
 */
export function migrateSnapshot(raw: SaveSnapshot): SaveSnapshot {
  let current: SaveSnapshot = {
    ...raw,
    flags: { ...raw.flags },
    inventory: raw.inventory.map((i) => ({ ...i })),
    keyring: [...raw.keyring],
    objectives: {
      active: [...raw.objectives.active],
      completed: [...raw.objectives.completed],
    },
    entityStates: Object.fromEntries(
      Object.entries(raw.entityStates).map(([k, v]) => [k, { ...v }])
    ),
  };

  while (current.schemaVersion < SAVE_SCHEMA_VERSION) {
    const fn = MIGRATIONS[current.schemaVersion];
    if (!fn) {
      current = { ...current, schemaVersion: SAVE_SCHEMA_VERSION };
      break;
    }
    current = fn(current);
  }
  return current;
}

/**
 * Zero-dependency IndexedDB persistence layer for checkpoints and save slots.
 */
export class SaveManager {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SAVES)) {
          db.createObjectStore(STORE_SAVES, { keyPath: 'slotId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () =>
        reject(req.error ?? new Error('Failed to open IndexedDB'));
    });
    return this.dbPromise;
  }

  async save(snapshot: SaveSnapshot): Promise<void> {
    const db = await this.openDb();
    const record: SaveSnapshot = {
      ...snapshot,
      schemaVersion: SAVE_SCHEMA_VERSION,
      savedAtIso: new Date().toISOString(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SAVES, 'readwrite');
      tx.objectStore(STORE_SAVES).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Save transaction failed'));
    });
  }

  async load(slotId = AUTOSAVE_SLOT_ID): Promise<SaveSnapshot | null> {
    try {
      const db = await this.openDb();
      const raw = await new Promise<SaveSnapshot | undefined>(
        (resolve, reject) => {
          const tx = db.transaction(STORE_SAVES, 'readonly');
          const req = tx.objectStore(STORE_SAVES).get(slotId);
          req.onsuccess = () => resolve(req.result as SaveSnapshot | undefined);
          req.onerror = () => reject(req.error ?? new Error('Load failed'));
        }
      );
      return raw ? migrateSnapshot(raw) : null;
    } catch {
      return null;
    }
  }

  async delete(slotId = AUTOSAVE_SLOT_ID): Promise<void> {
    const db = await this.openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SAVES, 'readwrite');
      tx.objectStore(STORE_SAVES).delete(slotId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Delete failed'));
    });
  }
}

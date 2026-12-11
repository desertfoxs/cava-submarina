import type { PersistedImmersionState } from "@/types/domain";

const DB_NAME = "cava_submarina_sdd_v11";
const DB_VERSION = 1;
const STORE_NAME = "app_state";
const STATE_KEY = "immersion_checklist_v11";
const LS_BACKUP_KEY = "cava_submarina_state_backup_v11";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
      reject(new Error("IndexedDB no disponible en este entorno"));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Capa de persistencia Offline-First:
 * Prioriza IndexedDB y mantiene respaldo en LocalStorage para máxima resiliencia.
 */
export async function loadPersistedState(): Promise<PersistedImmersionState | null> {
  if (typeof window === "undefined") return null;

  try {
    const db = await openDatabase();
    const record = await new Promise<PersistedImmersionState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(STATE_KEY);
      req.onsuccess = () => resolve((req.result as PersistedImmersionState) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (record && Array.isArray(record.racks) && Array.isArray(record.unidades)) {
      return record;
    }
  } catch {
    // Fallback automático a LocalStorage
  }

  try {
    const raw = window.localStorage.getItem(LS_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedImmersionState;
    if (parsed && Array.isArray(parsed.racks) && Array.isArray(parsed.unidades)) {
      return parsed;
    }
  } catch {
    // Sin estado previo válido
  }

  return null;
}

export async function savePersistedState(state: PersistedImmersionState): Promise<void> {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(LS_BACKUP_KEY, JSON.stringify(state));
  } catch {
    // Ignorar error de cuota en LocalStorage
  }

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(state, STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback ya persistido en LocalStorage
  }
}

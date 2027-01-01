// src/utils/audioStorage.ts
// Lightweight IndexedDB storage for recorded Bible recitation MP3 audio
// Ensures audio persists across page reloads, browser restarts, and device restarts.

const DB_NAME = 'SuperBibleAudioDB';
const DB_VERSION = 1;
const STORE_NAME = 'recordings';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      return reject(new Error('IndexedDB not supported'));
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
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
 * Save an audio Blob (MP3) to persistent IndexedDB
 * @returns 실제로 저장이 끝났으면 true (저장 공간 부족 등으로 실패하면 false)
 */
export async function saveAudioToStorage(id: string, blob: Blob): Promise<boolean> {
  try {
    // 브라우저가 저장 공간을 정리할 때 녹음이 지워지지 않도록 요청
    navigator.storage?.persist?.().catch(() => {});
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch (e) {
    console.warn('Failed to save audio to IndexedDB:', e);
    return false;
  }
}

/**
 * Retrieve an audio Blob from persistent IndexedDB
 */
export async function getAudioFromStorage(id: string): Promise<Blob | null> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn('Failed to retrieve audio from IndexedDB:', e);
    return null;
  }
}

/**
 * Delete an audio Blob from persistent IndexedDB
 */
export async function deleteAudioFromStorage(id: string): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn('Failed to delete audio from IndexedDB:', e);
  }
}

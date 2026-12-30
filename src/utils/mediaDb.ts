const DB_NAME = 'siddhi_video_player_db';
const DB_VERSION = 1;
const BLOB_STORE = 'video_blobs';
const HANDLE_STORE = 'directory_handles';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE);
      }
      if (!db.objectStoreNames.contains(HANDLE_STORE)) {
        db.createObjectStore(HANDLE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveVideoBlob(videoId: string, file: Blob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOB_STORE, 'readwrite');
    tx.objectStore(BLOB_STORE).put(file, videoId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getVideoBlob(videoId: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOB_STORE, 'readonly');
    const req = tx.objectStore(BLOB_STORE).get(videoId);
    req.onsuccess = () => resolve((req.result as Blob) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteVideoBlob(videoId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOB_STORE, 'readwrite');
    tx.objectStore(BLOB_STORE).delete(videoId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllVideoBlobs(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOB_STORE, 'readwrite');
    tx.objectStore(BLOB_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveDirectoryHandle(key: string, handle: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HANDLE_STORE, 'readwrite');
    tx.objectStore(HANDLE_STORE).put(handle, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getDirectoryHandle(key: string): Promise<unknown | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HANDLE_STORE, 'readonly');
    const req = tx.objectStore(HANDLE_STORE).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function extractLocalVideoMetadata(
  file: File
): Promise<{ duration: number; width: number; height: number; thumbnailUrl?: string }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const finish = (result: { duration: number; width: number; height: number; thumbnailUrl?: string }) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      video.src = '';
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      finish({ duration: 0, width: 0, height: 0 });
    }, 5500);

    let candidateTimes: number[] = [];
    let attempt = 0;

    const seekNextCandidate = () => {
      if (attempt >= candidateTimes.length) {
        window.clearTimeout(timer);
        finish({
          duration: Number.isFinite(video.duration) ? video.duration : 0,
          width: video.videoWidth || 0,
          height: video.videoHeight || 0,
        });
        return;
      }
      try {
        video.currentTime = candidateTimes[attempt];
      } catch {
        attempt++;
        seekNextCandidate();
      }
    };

    const measureFrameBrightness = (ctx: CanvasRenderingContext2D, w: number, h: number): number => {
      try {
        const data = ctx.getImageData(0, 0, w, h).data;
        let sum = 0;
        let count = 0;
        const step = Math.max(4, Math.floor(data.length / 1200) * 4);
        for (let i = 0; i < data.length; i += step) {
          sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
          count++;
        }
        return count > 0 ? sum / count : 0;
      } catch {
        return 100;
      }
    };

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const width = video.videoWidth || 0;
      const height = video.videoHeight || 0;
      if (width > 0 && duration > 0.5) {
        candidateTimes = [
          Math.min(Math.max(1.5, duration * 0.12), Math.max(0.5, duration - 0.5)),
          Math.min(duration * 0.28, Math.max(0.5, duration - 0.5)),
          Math.min(duration * 0.48, Math.max(0.5, duration - 0.5)),
        ];
        attempt = 0;
        seekNextCandidate();
        return;
      }
      window.clearTimeout(timer);
      finish({ duration, width, height });
    };

    video.onseeked = () => {
      let thumbnailUrl: string | undefined;
      try {
        const canvas = document.createElement('canvas');
        const targetW = 640;
        const targetH =
          video.videoHeight && video.videoWidth
            ? Math.round((targetW * video.videoHeight) / video.videoWidth)
            : 360;
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, targetW, targetH);
          const avgLuma = measureFrameBrightness(ctx, targetW, targetH);
          // Skip pure black/dark fade-in intro frames when more candidates remain
          if (avgLuma < 20 && attempt < candidateTimes.length - 1) {
            attempt++;
            seekNextCandidate();
            return;
          }
          thumbnailUrl = canvas.toDataURL('image/jpeg', 0.82);
        }
      } catch {
        thumbnailUrl = undefined;
      }
      window.clearTimeout(timer);
      finish({
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        width: video.videoWidth || 0,
        height: video.videoHeight || 0,
        thumbnailUrl,
      });
    };

    video.onerror = () => {
      window.clearTimeout(timer);
      finish({ duration: 0, width: 0, height: 0 });
    };

    video.src = url;
  });
}

export async function getStorageUsageEstimate(): Promise<{ usage: number; quota: number }> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usage: est.usage ?? 0,
        quota: est.quota ?? 0,
      };
    } catch {
      return { usage: 0, quota: 0 };
    }
  }
  return { usage: 0, quota: 0 };
}

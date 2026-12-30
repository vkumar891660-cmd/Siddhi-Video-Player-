/**
 * Saves a Blob directly to the user's chosen personal folder/file using the
 * File System Access API when available, falling back cleanly to a standard
 * browser download into the device's Downloads / Personal Files folder.
 */
export function sanitizeFileName(raw: string, ext = 'mp4'): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  const safeBase = cleaned || 'Siddhi_Video';
  const cleanExt = ext.replace(/^\./, '').toLowerCase() || 'mp4';
  if (safeBase.toLowerCase().endsWith(`.${cleanExt}`)) return safeBase;
  return `${safeBase}.${cleanExt}`;
}

export type SaveFileResult =
  | { status: 'saved'; method: 'picker' | 'download'; fileName: string }
  | { status: 'cancelled' };

export async function saveBlobToPersonalFile(
  blob: Blob,
  suggestedName: string,
  mimeType = blob.type || 'video/mp4'
): Promise<SaveFileResult> {
  const extMatch = suggestedName.match(/\.([a-z0-9]{2,5})$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'mp4';
  const fileName = sanitizeFileName(suggestedName, ext);

  const pickerWin = window as Window & {
    showSaveFilePicker?: (opts?: {
      suggestedName?: string;
      types?: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<{
      createWritable: () => Promise<{
        write: (data: Blob) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  };

  if (typeof pickerWin.showSaveFilePicker === 'function') {
    try {
      const isAudio = mimeType.startsWith('audio/') || ext === 'm4a' || ext === 'mp3';
      const handle = await pickerWin.showSaveFilePicker({
        suggestedName: fileName,
        types: [
          {
            description: isAudio ? 'Audio File' : 'Video File',
            accept: {
              [isAudio ? (mimeType.startsWith('audio/') ? mimeType : 'audio/mp4') : (mimeType.startsWith('video/') ? mimeType : 'video/mp4')]: [`.${ext}`],
            },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { status: 'saved', method: 'picker', fileName };
    } catch (err) {
      const name = (err as { name?: string })?.name;
      if (name === 'AbortError') {
        return { status: 'cancelled' };
      }
      // If picker is blocked inside iframe or unsupported context, fall back to direct download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
  return { status: 'saved', method: 'download', fileName };
}

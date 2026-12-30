import type { SubtitleCue, VideoFormat } from '../types/player';

export const SUPPORTED_FORMATS: VideoFormat[] = [
  'MP4',
  'MKV',
  'AVI',
  'MOV',
  'FLV',
  'WMV',
  'WEBM',
  '3GP',
  'MPEG',
];

const EXTENSION_MAP: Record<string, VideoFormat> = {
  mp4: 'MP4',
  m4v: 'MP4',
  mkv: 'MKV',
  avi: 'AVI',
  mov: 'MOV',
  flv: 'FLV',
  f4v: 'FLV',
  wmv: 'WMV',
  asf: 'WMV',
  webm: 'WEBM',
  '3gp': '3GP',
  '3g2': '3GP',
  mpeg: 'MPEG',
  mpg: 'MPEG',
  ts: 'MPEG',
};

export function getVideoExtension(fileName: string): VideoFormat | null {
  const parts = fileName.toLowerCase().split('.');
  if (parts.length < 2) return null;
  const ext = parts[parts.length - 1];
  return EXTENSION_MAP[ext] ?? null;
}

export function isSupportedVideoFile(fileName: string, mimeType?: string): boolean {
  if (getVideoExtension(fileName)) return true;
  if (mimeType && mimeType.startsWith('video/')) return true;
  return false;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx++;
  }
  return `${value >= 100 || idx === 0 ? Math.round(value) : value.toFixed(1)} ${units[idx]}`;
}

export function formatRelativeDate(timestamp?: number): string {
  if (!timestamp) return 'Never';
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function parseTimestamp(raw: string): number {
  const normalized = raw.trim().replace(',', '.');
  const parts = normalized.split(':').map((p) => Number(p));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2 && parts.every((n) => Number.isFinite(n))) {
    return parts[0] * 60 + parts[1];
  }
  return 0;
}

export function parseSrtOrVtt(content: string): SubtitleCue[] {
  const cleaned = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = cleaned.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length || lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE')) continue;
    const timingIndex = lines.findIndex((l) => l.includes('-->'));
    if (timingIndex === -1) continue;
    const [rawStart, rawEnd] = lines[timingIndex].split('-->');
    if (!rawStart || !rawEnd) continue;
    const start = parseTimestamp(rawStart);
    const end = parseTimestamp(rawEnd.split(' ')[0]);
    const text = lines
      .slice(timingIndex + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (text && end >= start) {
      cues.push({ start, end, text });
    }
  }
  return cues;
}

export function stripFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  const base = idx > 0 ? fileName.slice(0, idx) : fileName;
  return base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function hashPin(pin: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(`siddhi_vault_v1:${pin}`);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Simple fallback hash for non-secure contexts
  let hash = 5381;
  const input = `siddhi_vault_v1:${pin}`;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash) + input.charCodeAt(i);
  }
  return (hash >>> 0).toString(16);
}

export function checkBrowserCodecSupport(format: VideoFormat): 'native' | 'partial' | 'limited' {
  const probe = document.createElement('video');
  const map: Record<VideoFormat, string[]> = {
    MP4: ['video/mp4; codecs="avc1.42E01E, mp4a.40.2"'],
    WEBM: ['video/webm; codecs="vp9, opus"', 'video/webm; codecs="vp8, vorbis"'],
    MOV: ['video/quicktime', 'video/mp4'],
    MKV: ['video/x-matroska; codecs="avc1.42E01E"', 'video/x-matroska'],
    '3GP': ['video/3gpp'],
    MPEG: ['video/mpeg'],
    AVI: ['video/x-msvideo'],
    FLV: ['video/x-flv'],
    WMV: ['video/x-ms-wmv'],
  };
  const candidates = map[format] ?? [];
  for (const mime of candidates) {
    const can = probe.canPlayType(mime);
    if (can === 'probably') return 'native';
    if (can === 'maybe') return 'partial';
  }
  return 'limited';
}

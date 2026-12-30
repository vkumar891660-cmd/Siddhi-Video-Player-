import { useEffect, useState } from 'react';
import {
  X,
  Download,
  Heart,
  ExternalLink,
  FolderDown,
  Loader2,
  CheckCircle2,
  Info,
} from 'lucide-react';
import type { OnlineVideoItem } from '../types/player';
import { TactileButton } from './TactileButton';
import { sanitizeFileName, saveBlobToPersonalFile } from '../utils/fileSave';

interface OnlineDownloadModalProps {
  video: OnlineVideoItem | null;
  isFavourite: boolean;
  onClose: () => void;
  onToggleFavourite: (video: OnlineVideoItem) => void;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

interface PreviewLookup {
  loading: boolean;
  available: boolean;
  previewUrl?: string;
  trackName?: string;
  artistName?: string;
  mediaKind?: 'video' | 'audio';
  ext?: string;
}

export function OnlineDownloadModal({
  video,
  isFavourite,
  onClose,
  onToggleFavourite,
  onNotify,
}: OnlineDownloadModalProps) {
  const [previewInfo, setPreviewInfo] = useState<PreviewLookup>({
    loading: false,
    available: false,
  });
  const [saving, setSaving] = useState(false);
  const [savedDone, setSavedDone] = useState(false);

  useEffect(() => {
    if (!video) return;
    setSavedDone(false);
    setSaving(false);

    if (video.sourceType === 'itunes' && video.previewUrl) {
      setPreviewInfo({
        loading: false,
        available: true,
        previewUrl: video.previewUrl,
        trackName: video.title,
        artistName: video.channel,
      });
      return;
    }

    let cancelled = false;
    setPreviewInfo({ loading: true, available: false });
    const params = new URLSearchParams({
      title: video.title,
      channel: video.channel,
    });
    fetch(`/api/online/preview-file?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : { available: false }))
      .then(
        (data: {
          available?: boolean;
          previewUrl?: string;
          trackName?: string;
          artistName?: string;
          mediaKind?: 'video' | 'audio';
          ext?: string;
        }) => {
          if (cancelled) return;
          setPreviewInfo({
            loading: false,
            available: Boolean(data.available && data.previewUrl),
            previewUrl: data.previewUrl,
            trackName: data.trackName,
            artistName: data.artistName,
            mediaKind: data.mediaKind ?? 'video',
            ext: data.ext ?? 'm4v',
          });
        }
      )
      .catch(() => {
        if (!cancelled) setPreviewInfo({ loading: false, available: false });
      });

    return () => {
      cancelled = true;
    };
  }, [video]);

  if (!video) return null;

  const isDirectFullSource = video.sourceType === 'itunes' && Boolean(video.previewUrl);

  const handleSaveToPersonalFile = async () => {
    if (!previewInfo.previewUrl) return;
    setSaving(true);
    try {
      const ext = previewInfo.ext || (previewInfo.mediaKind === 'audio' ? 'm4a' : 'm4v');
      const mimeType = previewInfo.mediaKind === 'audio' ? 'audio/mp4' : 'video/x-m4v';
      const cleanName = sanitizeFileName(video.title, ext);
      const proxyUrl = `/api/online/fetch-preview?url=${encodeURIComponent(
        previewInfo.previewUrl
      )}&name=${encodeURIComponent(cleanName)}`;
      const res = await fetch(proxyUrl);
      if (!res.ok) throw new Error('Could not download file');
      const blob = await res.blob();
      const result = await saveBlobToPersonalFile(blob, cleanName, blob.type || mimeType);
      if (result.status === 'saved') {
        setSavedDone(true);
        onNotify(
          result.method === 'picker'
            ? `Saved “${result.fileName}” to your personal folder`
            : `Downloaded “${result.fileName}” to Downloads`,
          'success'
        );
      }
    } catch {
      onNotify('Download failed — check your internet connection and try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Download & Save Song"
        className="glass-card-3d rounded-3xl w-full max-w-md p-5 sm:p-6 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={video.thumbnailUrl}
              alt={video.title}
              className="w-20 h-12 rounded-xl object-cover shrink-0 bg-slate-900"
            />
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base text-[var(--app-text)] line-clamp-2 leading-snug">
                {video.title}
              </h2>
              <p className="text-xs text-[var(--app-text-muted)] truncate">
                {video.channel} {video.duration ? `· ${video.duration}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download options"
            className="w-8 h-8 rounded-full hover:bg-black/10 flex items-center justify-center cursor-pointer shrink-0 text-[var(--app-text-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isDirectFullSource && (
          <div className="rounded-2xl border border-[var(--app-border-strong)] bg-[var(--app-accent-soft)]/50 p-3 text-xs text-[var(--app-text)] flex items-start gap-2.5 leading-relaxed">
            <Info className="w-4 h-4 text-[var(--app-accent)] shrink-0 mt-0.5" />
            <span>
              Full YouTube videos cannot be extracted directly as MP4 files due to YouTube&apos;s
              copyright &amp; platform rules. You can save an official HD preview clip to your
              personal folder (when available), bookmark it inside Saved Songs, or use YouTube&apos;s
              official offline download.
            </span>
          </div>
        )}

        <div className="space-y-2.5">
          {/* Option 1: Direct save to personal folder (.m4v) */}
          {previewInfo.loading ? (
            <div className="h-11 rounded-2xl border border-[var(--app-border)] flex items-center justify-center gap-2 text-xs text-[var(--app-text-muted)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              Checking direct file availability…
            </div>
          ) : previewInfo.available ? (
            <TactileButton
              variant="primary"
              className="w-full h-11 justify-center"
              onClick={handleSaveToPersonalFile}
              disabled={saving}
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving to Personal Folder…
                </>
              ) : savedDone ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Saved to Personal File
                </>
              ) : (
                <>
                  <FolderDown className="w-4 h-4" />
                  {isDirectFullSource
                    ? 'Save Video to Personal Folder (.m4v)'
                    : previewInfo.mediaKind === 'audio'
                    ? 'Direct Download Official Clip (.m4a)'
                    : 'Direct Download Official HD Clip (.m4v)'}
                </>
              )}
            </TactileButton>
          ) : (
            <div className="rounded-2xl border border-[var(--app-border)] px-3.5 py-2.5 text-xs text-[var(--app-text-muted)] text-center">
              Is song ka direct `.m4v` / `.m4a` file online published nahi hai. Niche Saved ya Official YouTube option use karein.
            </div>
          )}

          {/* Option 2: Save to App Saved Songs list */}
          <TactileButton
            variant="secondary"
            className="w-full h-11 justify-center"
            onClick={() => onToggleFavourite(video)}
          >
            <Heart
              className="w-4 h-4"
              style={{
                color: isFavourite ? '#fb7185' : 'currentColor',
                fill: isFavourite ? '#fb7185' : 'none',
              }}
            />
            {isFavourite ? 'Saved in App Favourites' : 'Save in App (Saved Songs)'}
          </TactileButton>

          {/* Option 3: Official YouTube link */}
          {video.sourceType === 'youtube' && (
            <a
              href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-11 rounded-2xl border border-[var(--app-border-strong)] bg-[var(--app-bg)]/70 hover:bg-[var(--app-surface-hover)] text-sm font-semibold text-[var(--app-text)] flex items-center justify-center gap-2 transition"
            >
              <Download className="w-4 h-4 text-[var(--app-accent)]" />
              Open Official YouTube Download
              <ExternalLink className="w-3.5 h-3.5 opacity-70" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

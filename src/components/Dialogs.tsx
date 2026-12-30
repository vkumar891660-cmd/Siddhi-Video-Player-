import { useState, useEffect } from 'react';
import { X, Check, Copy, Trash2, ListPlus, Share2, WifiOff } from 'lucide-react';
import type { Playlist, ToastMessage, VideoItem } from '../types/player';
import { formatBytes, formatDuration } from '../utils/formatters';
import { TactileButton } from './TactileButton';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function ToastStack({ toasts, onDismiss }: { toasts: ToastMessage[]; onDismiss: (id: string) => void }) {
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-20 lg:bottom-6 right-4 z-[80] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto rounded-2xl glass-panel px-4 py-3 shadow-2xl flex items-center justify-between gap-3 animate-view-enter"
          style={{ backgroundColor: 'var(--app-surface-solid)' }}
        >
          <span
            className={`text-xs font-medium leading-snug ${
              toast.kind === 'error'
                ? 'text-rose-400'
                : toast.kind === 'warning'
                ? 'text-amber-400'
                : toast.kind === 'success'
                ? 'text-emerald-400'
                : 'text-[var(--app-text)]'
            }`}
          >
            {toast.text}
          </span>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="text-[var(--app-text-muted)] hover:text-[var(--app-text)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="fixed bottom-20 lg:bottom-5 left-4 z-50 rounded-2xl glass-panel px-3.5 py-2 shadow-xl flex items-center gap-2 text-xs font-medium text-amber-300 border-amber-400/30">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Local playback active</span>
    </div>
  );
}

export function RenameVideoDialog({
  video,
  onClose,
  onConfirm,
}: {
  video: VideoItem | null;
  onClose: () => void;
  onConfirm: (id: string, title: string, folder: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [folder, setFolder] = useState('');

  useEffect(() => {
    if (video) {
      setTitle(video.title);
      setFolder(video.folder);
    }
  }, [video]);

  if (!video) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-view-enter">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) {
            onConfirm(video.id, title.trim(), folder.trim() || 'General');
            onClose();
          }
        }}
        className="w-full max-w-md rounded-3xl glass-card-3d p-6 shadow-2xl"
        style={{ backgroundColor: 'var(--app-surface-solid)' }}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display font-bold text-lg text-[var(--app-text)]">Rename Video</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-[var(--app-surface-hover)] text-[var(--app-text-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <label className="block text-xs font-medium text-[var(--app-text-muted)] mb-1.5">
          Title
        </label>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] px-3.5 py-2.5 text-sm text-[var(--app-text)] mb-4"
          autoFocus
        />

        <label className="block text-xs font-medium text-[var(--app-text-muted)] mb-1.5">
          Folder
        </label>
        <input
          type="text"
          value={folder}
          onChange={(e) => setFolder(e.target.value)}
          className="w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] px-3.5 py-2.5 text-sm text-[var(--app-text)] mb-6"
        />

        <div className="flex justify-end gap-2.5">
          <TactileButton variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </TactileButton>
          <TactileButton type="submit" variant="primary" size="sm">
            Save Changes
          </TactileButton>
        </div>
      </form>
    </div>
  );
}

export function ConfirmDeleteDialog({
  title,
  message,
  confirmLabel,
  onClose,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-view-enter">
      <div
        className="w-full max-w-md rounded-3xl glass-card-3d p-6 shadow-2xl"
        style={{ backgroundColor: 'var(--app-surface-solid)' }}
      >
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/18 text-rose-400 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <h3 className="font-display font-bold text-lg text-[var(--app-text)]">{title}</h3>
        </div>
        <p className="text-sm text-[var(--app-text-muted)] leading-relaxed mb-6">{message}</p>
        <div className="flex justify-end gap-2.5">
          <TactileButton variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </TactileButton>
          <TactileButton
            variant="danger"
            size="sm"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel ?? 'Delete'}
          </TactileButton>
        </div>
      </div>
    </div>
  );
}

export function CreatePlaylistDialog({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, description: string) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-view-enter">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) {
            onCreate(name.trim(), description.trim());
            setName('');
            setDescription('');
            onClose();
          }
        }}
        className="w-full max-w-md rounded-3xl glass-card-3d p-6 shadow-2xl"
        style={{ backgroundColor: 'var(--app-surface-solid)' }}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display font-bold text-lg text-[var(--app-text)]">New Playlist</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-[var(--app-surface-hover)] text-[var(--app-text-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <label className="block text-xs font-medium text-[var(--app-text-muted)] mb-1.5">
          Playlist Name
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Weekend Cinema"
          className="w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] px-3.5 py-2.5 text-sm text-[var(--app-text)] mb-4"
          autoFocus
        />

        <label className="block text-xs font-medium text-[var(--app-text-muted)] mb-1.5">
          Description (optional)
        </label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Curated night watch collection"
          className="w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] px-3.5 py-2.5 text-sm text-[var(--app-text)] mb-6"
        />

        <div className="flex justify-end gap-2.5">
          <TactileButton variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </TactileButton>
          <TactileButton type="submit" variant="primary" size="sm">
            Create Playlist
          </TactileButton>
        </div>
      </form>
    </div>
  );
}

export function AddToPlaylistDialog({
  video,
  playlists,
  onClose,
  onToggleVideo,
  onCreateNew,
}: {
  video: VideoItem | null;
  playlists: Playlist[];
  onClose: () => void;
  onToggleVideo: (playlistId: string, videoId: string) => void;
  onCreateNew: () => void;
}) {
  if (!video) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-view-enter">
      <div
        className="w-full max-w-md rounded-3xl glass-card-3d p-6 shadow-2xl"
        style={{ backgroundColor: 'var(--app-surface-solid)' }}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="min-w-0">
            <h3 className="font-display font-bold text-lg text-[var(--app-text)]">Add to Playlist</h3>
            <p className="text-xs text-[var(--app-text-muted)] truncate">{video.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-[var(--app-surface-hover)] text-[var(--app-text-muted)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col gap-2 max-h-64 overflow-y-auto mb-5">
          {playlists.length === 0 ? (
            <p className="text-sm text-[var(--app-text-muted)] py-4 text-center">
              No playlists yet. Create your first playlist below.
            </p>
          ) : (
            playlists.map((pl) => {
              const included = pl.videoIds.includes(video.id);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onToggleVideo(pl.id, video.id)}
                  className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl border border-[var(--app-border)] hover:bg-[var(--app-surface-hover)] transition-colors cursor-pointer"
                >
                  <div className="text-left min-w-0">
                    <p className="text-sm font-semibold text-[var(--app-text)] truncate">{pl.name}</p>
                    <p className="text-xs text-[var(--app-text-muted)] font-mono-tabular">
                      {pl.videoIds.length} videos
                    </p>
                  </div>
                  <span
                    className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                      included ? 'btn-3d-primary' : 'border border-[var(--app-border-strong)]'
                    }`}
                  >
                    {included && <Check className="w-3.5 h-3.5 text-white" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <TactileButton variant="secondary" size="sm" onClick={onCreateNew}>
            <ListPlus className="w-4 h-4" />
            New Playlist
          </TactileButton>
          <TactileButton variant="primary" size="sm" onClick={onClose}>
            Done
          </TactileButton>
        </div>
      </div>
    </div>
  );
}

export function VideoDetailsDialog({
  video,
  onClose,
  onNotify,
}: {
  video: VideoItem | null;
  onClose: () => void;
  onNotify: (msg: string, kind?: ToastMessage['kind']) => void;
}) {
  if (!video) return null;

  const shareText = `${video.title} (${video.format}, ${video.resolution}) — Siddhi Video Player`;

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: video.title, text: shareText });
        return;
      } catch {
        // user cancelled or unavailable
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      onNotify('Video details copied to clipboard', 'success');
    } catch {
      onNotify('Could not access clipboard', 'warning');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-view-enter">
      <div
        className="w-full max-w-md rounded-3xl glass-card-3d p-6 shadow-2xl"
        style={{ backgroundColor: 'var(--app-surface-solid)' }}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display font-bold text-lg text-[var(--app-text)]">Video Details</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-[var(--app-surface-hover)] text-[var(--app-text-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <dl className="divide-y divide-[var(--app-border)] text-sm mb-6">
          {[
            ['Title', video.title],
            ['File name', video.fileName],
            ['Format', video.format],
            ['Folder', video.folder],
            ['Resolution', video.resolution],
            ['Duration', formatDuration(video.duration)],
            ['Size', formatBytes(video.sizeBytes)],
            ['Source', video.source === 'local' ? 'Device local file' : 'Built-in offline preview'],
          ].map(([label, val]) => (
            <div key={label} className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-[var(--app-text-muted)] shrink-0">{label}</dt>
              <dd className="text-[var(--app-text)] font-medium text-right truncate">{val}</dd>
            </div>
          ))}
        </dl>

        <div className="flex justify-between gap-2">
          <TactileButton variant="secondary" size="sm" onClick={handleShare}>
            {typeof navigator !== 'undefined' && 'share' in navigator ? (
              <Share2 className="w-4 h-4" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            Share Info
          </TactileButton>
          <TactileButton variant="primary" size="sm" onClick={onClose}>
            Close
          </TactileButton>
        </div>
      </div>
    </div>
  );
}

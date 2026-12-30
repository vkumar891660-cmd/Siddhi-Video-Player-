import { useState } from 'react';
import {
  Play,
  Heart,
  MoreVertical,
  ListPlus,
  Pencil,
  Trash2,
  Share2,
  Lock,
  Unlock,
  Download,
  RotateCcw,
  Film,
  Info,
} from 'lucide-react';
import type { VideoItem } from '../types/player';
import { formatBytes, formatDuration } from '../utils/formatters';

interface VideoCardProps {
  video: VideoItem;
  onPlay: (video: VideoItem) => void;
  onToggleFavourite: (id: string) => void;
  onRename?: (video: VideoItem) => void;
  onDelete?: (video: VideoItem) => void;
  onRestore?: (id: string) => void;
  onPermanentDelete?: (video: VideoItem) => void;
  onAddToPlaylist?: (video: VideoItem) => void;
  onShare?: (video: VideoItem) => void;
  onToggleVault?: (id: string) => void;
  onDownload?: (video: VideoItem) => void;
  onInfo?: (video: VideoItem) => void;
  isTrashView?: boolean;
  compact?: boolean;
}

export function VideoCard({
  video,
  onPlay,
  onToggleFavourite,
  onRename,
  onDelete,
  onRestore,
  onPermanentDelete,
  onAddToPlaylist,
  onShare,
  onToggleVault,
  onDownload,
  onInfo,
  isTrashView = false,
  compact = false,
}: VideoCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const progressPct =
    video.duration > 0 && video.lastPosition > 0
      ? Math.min(100, Math.max(2, (video.lastPosition / video.duration) * 100))
      : 0;

  return (
    <article
      className="group relative glass-card-3d glass-card-3d-hover rounded-2xl overflow-visible flex flex-col"
    >
      {/* Thumbnail Surface */}
      <button
        type="button"
        onClick={() => !isTrashView && onPlay(video)}
        className="relative aspect-video w-full overflow-hidden rounded-t-2xl text-left cursor-pointer focus-visible:rounded-t-2xl thumb-shine"
        aria-label={`Play ${video.title}`}
      >
        {video.thumbnailUrl && !imgFailed ? (
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover thumb-cinema-img transition-transform duration-700 ease-out"
          />
        ) : (
          <div
            className="w-full h-full flex flex-col items-center justify-center p-4 text-center thumb-fallback-animated"
            style={{
              backgroundImage: `linear-gradient(135deg, ${video.accentColor ?? '#1d4ed8'} 0%, #0b1636 45%, var(--app-btn-start) 100%)`,
            }}
          >
            <div className="w-12 h-12 rounded-2xl icon-cube-3d flex items-center justify-center mb-2 transition-transform duration-300 group-hover:scale-110">
              <Film className="w-6 h-6 text-white" />
            </div>
            <span className="font-display font-bold text-sm text-white truncate max-w-full px-3 drop-shadow">
              {video.title}
            </span>
          </div>
        )}

        {/* Measured scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent pointer-events-none" />

        {/* Center 3D Play trigger on hover */}
        {!isTrashView && (
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-all duration-200 pointer-events-none scale-90 group-hover:scale-100">
            <span className="w-13 h-13 rounded-full btn-3d-primary flex items-center justify-center">
              <Play className="w-5 h-5 fill-current ml-0.5" />
            </span>
          </div>
        )}

        {/* Duration bottom-right text with clean dark scrim */}
        <span className="absolute bottom-2.5 right-2.5 text-[11px] font-mono-tabular font-medium text-white bg-black/65 backdrop-blur-sm px-2 py-0.5 rounded-md">
          {video.duration > 0 ? formatDuration(video.duration) : video.format}
        </span>

        {/* Resume progress bar */}
        {progressPct > 0 && !isTrashView && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
            <div
              className="h-full transition-all"
              style={{
                width: `${progressPct}%`,
                background: 'linear-gradient(90deg, var(--app-btn-start), var(--app-accent))',
              }}
            />
          </div>
        )}
      </button>

      {/* Card body */}
      <div className={`${compact ? 'p-3.5' : 'p-4'} flex items-start justify-between gap-2.5`}>
        <button
          type="button"
          onClick={() => !isTrashView && onPlay(video)}
          className="min-w-0 flex-1 text-left cursor-pointer"
        >
          <h3 className="font-display font-semibold text-sm leading-snug text-[var(--app-text)] truncate">
            {video.title}
          </h3>
          <div className="mt-1 flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-xs text-[var(--app-text-muted)]">
            <span className="font-mono-tabular">{video.format}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[110px]">{video.folder}</span>
            {!compact && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{formatBytes(video.sizeBytes)}</span>
              </>
            )}
          </div>
          {progressPct > 0 && !isTrashView && (
            <p className="mt-1 text-[11px] font-medium" style={{ color: 'var(--app-icon)' }}>
              Resume at {formatDuration(video.lastPosition)}
            </p>
          )}
        </button>

        {/* Actions */}
        <div className="flex items-center gap-0.5 shrink-0 relative">
          {!isTrashView && (
            <button
              type="button"
              onClick={() => onToggleFavourite(video.id)}
              aria-label={video.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
              className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-[var(--app-surface-hover)] transition-transform active:scale-90 cursor-pointer"
            >
              <Heart
                className="w-4 h-4 transition-colors"
                style={{
                  color: video.isFavourite ? '#f43f5e' : 'var(--app-text-muted)',
                  fill: video.isFavourite ? '#f43f5e' : 'none',
                }}
              />
            </button>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="More options"
            className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-[var(--app-surface-hover)] text-[var(--app-text-muted)] hover:text-[var(--app-text)] transition-colors cursor-pointer"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setMenuOpen(false)}
                aria-hidden="true"
              />
              <div
                className="absolute right-0 top-10 z-40 w-48 rounded-2xl glass-panel p-1.5 shadow-2xl animate-view-enter"
                style={{ backgroundColor: 'var(--app-surface-solid)' }}
              >
                {isTrashView ? (
                  <>
                    {onRestore && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onRestore(video.id);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl hover:bg-[var(--app-surface-hover)] text-[var(--app-text)] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
                        Restore Video
                      </button>
                    )}
                    {onPermanentDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onPermanentDelete(video);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl hover:bg-rose-500/15 text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Permanently
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {onAddToPlaylist && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onAddToPlaylist(video);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl hover:bg-[var(--app-surface-hover)] text-[var(--app-text)] cursor-pointer"
                      >
                        <ListPlus className="w-3.5 h-3.5" style={{ color: 'var(--app-icon)' }} />
                        Add to Playlist
                      </button>
                    )}
                    {onToggleVault && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onToggleVault(video.id);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl hover:bg-[var(--app-surface-hover)] text-[var(--app-text)] cursor-pointer"
                      >
                        {video.isPrivate ? (
                          <>
                            <Unlock className="w-3.5 h-3.5" style={{ color: 'var(--app-icon)' }} />
                            Unhide from Vault
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5" style={{ color: 'var(--app-icon)' }} />
                            Hide in Vault
                          </>
                        )}
                      </button>
                    )}
                    {onRename && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onRename(video);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl hover:bg-[var(--app-surface-hover)] text-[var(--app-text)] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" style={{ color: 'var(--app-icon)' }} />
                        Rename
                      </button>
                    )}
                    {onDownload && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onDownload(video);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl hover:bg-[var(--app-surface-hover)] text-[var(--app-text)] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" style={{ color: 'var(--app-icon)' }} />
                        Save Offline Copy
                      </button>
                    )}
                    {onShare && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onShare(video);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl hover:bg-[var(--app-surface-hover)] text-[var(--app-text)] cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" style={{ color: 'var(--app-icon)' }} />
                        Share
                      </button>
                    )}
                    {onInfo && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onInfo(video);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl hover:bg-[var(--app-surface-hover)] text-[var(--app-text)] cursor-pointer"
                      >
                        <Info className="w-3.5 h-3.5" style={{ color: 'var(--app-icon)' }} />
                        Details
                      </button>
                    )}
                    {onDelete && (
                      <>
                        <div className="my-1 border-t border-[var(--app-border)]" />
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onDelete(video);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl hover:bg-rose-500/15 text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </article>
  );
}

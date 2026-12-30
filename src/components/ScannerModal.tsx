import { useRef } from 'react';
import { FolderSearch, Upload, ShieldCheck, X, HardDrive, RefreshCw } from 'lucide-react';
import { TactileButton } from './TactileButton';
import { SUPPORTED_FORMATS } from '../utils/formatters';

interface ScannerModalProps {
  open: boolean;
  onClose: () => void;
  onPickFiles: (files: FileList | File[]) => void;
  onScanDirectory: () => void;
  onRescanSavedFolder?: () => void;
  savedFolderName?: string;
  scanning: boolean;
  scanStatusText: string;
  supportsDirectoryPicker: boolean;
}

export function ScannerModal({
  open,
  onClose,
  onPickFiles,
  onScanDirectory,
  onRescanSavedFolder,
  savedFolderName,
  scanning,
  scanStatusText,
  supportsDirectoryPicker,
}: ScannerModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-view-enter"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanner-title"
    >
      <div
        className="relative w-full max-w-lg rounded-3xl glass-card-3d p-6 shadow-2xl"
        style={{ backgroundColor: 'var(--app-surface-solid)' }}
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl icon-cube-3d flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 id="scanner-title" className="font-display font-bold text-lg text-[var(--app-text)]">
                Scan Local Videos
              </h2>
              <p className="text-xs text-[var(--app-text-muted)]">
                Auto-detect and organize videos stored on this device
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-[var(--app-surface-hover)] text-[var(--app-text-muted)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Privacy guarantee */}
        <div
          className="rounded-2xl p-4 mb-5 flex items-start gap-3 border border-[var(--app-border)]"
          style={{ backgroundColor: 'var(--app-accent-soft)' }}
        >
          <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--app-icon)' }} />
          <p className="text-xs leading-relaxed text-[var(--app-text)]">
            Private local access only. Siddhi Video Player never uploads your personal videos to the cloud and plays every file directly offline on your device.
          </p>
        </div>

        {/* Supported formats list */}
        <div className="mb-5">
          <p className="text-xs font-medium text-[var(--app-text-muted)] mb-1.5">
            Supported video containers
          </p>
          <p className="text-xs font-mono-tabular text-[var(--app-text)] leading-relaxed">
            {SUPPORTED_FORMATS.join(' · ')}
          </p>
        </div>

        {scanning && (
          <div className="mb-5 rounded-2xl p-3.5 border border-[var(--app-border)] bg-[var(--app-surface-hover)]">
            <p className="text-xs font-medium text-[var(--app-text)] flex items-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" style={{ color: 'var(--app-icon)' }} />
              {scanStatusText || 'Scanning device folders...'}
            </p>
          </div>
        )}

        <div className="flex flex-col gap-3">
          {supportsDirectoryPicker && (
            <TactileButton
              onClick={onScanDirectory}
              disabled={scanning}
              variant="primary"
              className="w-full"
            >
              <FolderSearch className="w-4 h-4" />
              Grant Folder Access &amp; Auto-Scan
            </TactileButton>
          )}

          {savedFolderName && onRescanSavedFolder && supportsDirectoryPicker && (
            <TactileButton
              onClick={onRescanSavedFolder}
              disabled={scanning}
              variant="secondary"
              className="w-full"
            >
              <RefreshCw className="w-4 h-4" style={{ color: 'var(--app-icon)' }} />
              Refresh “{savedFolderName}” Folder
            </TactileButton>
          )}

          <TactileButton
            onClick={() => fileInputRef.current?.click()}
            disabled={scanning}
            variant={supportsDirectoryPicker ? 'secondary' : 'primary'}
            className="w-full"
          >
            <Upload className="w-4 h-4" />
            Select Video Files from Device
          </TactileButton>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="video/*,.mp4,.mkv,.avi,.mov,.flv,.wmv,.webm,.3gp,.mpeg,.mpg,.m4v"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onPickFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
        </div>

        <p className="mt-4 text-[11px] text-center text-[var(--app-text-muted)]">
          Tip: You can also drag and drop video files anywhere onto Siddhi Video Player.
        </p>
      </div>
    </div>
  );
}

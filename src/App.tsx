import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Search,
  ScanLine,
  Folder,
  FolderOpen,
  ListVideo,
  Plus,
  Trash2,
  Clock,
  Heart,
  ChevronRight,
  ArrowLeft,
  SlidersHorizontal,
  Download,
  Lock,
  Upload,
  Radio,
} from 'lucide-react';
import type {
  AppSettings,
  AudioTrackOption,
  EqualizerSettings,
  HistoryEntry,
  OnlineCategory,
  OnlineVideoItem,
  Playlist,
  SortOption,
  SubtitleStyle,
  SubtitleTrack,
  ToastMessage,
  VideoFormat,
  VideoItem,
  ViewRoute,
} from './types/player';
import { INITIAL_SAMPLE_VIDEOS } from './data/sampleVideos';
import { getThemePreset } from './data/themes';
import { TRANSLATIONS } from './data/i18n';
import {
  formatBytes,
  formatDuration,
  formatRelativeDate,
  getVideoExtension,
  isSupportedVideoFile,
  stripFileExtension,
  SUPPORTED_FORMATS,
} from './utils/formatters';
import {
  clearAllVideoBlobs,
  deleteVideoBlob,
  extractLocalVideoMetadata,
  getDirectoryHandle,
  getVideoBlob,
  saveDirectoryHandle,
  saveVideoBlob,
} from './utils/mediaDb';
import { SidebarAndNav } from './components/SidebarAndNav';
import { TactileButton } from './components/TactileButton';
import { VideoCard } from './components/VideoCard';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { ScannerModal } from './components/ScannerModal';
import { VaultScreen } from './components/VaultScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { OnlineVideosScreen } from './components/OnlineVideosScreen';
import { OnlinePlayerModal } from './components/OnlinePlayerModal';
import { OnlineDownloadModal } from './components/OnlineDownloadModal';
import { saveBlobToPersonalFile } from './utils/fileSave';
import {
  AddToPlaylistDialog,
  ConfirmDeleteDialog,
  CreatePlaylistDialog,
  OfflineBanner,
  RenameVideoDialog,
  ToastStack,
  VideoDetailsDialog,
} from './components/Dialogs';

const STORAGE_KEYS = {
  videos: 'siddhi_videos_v2',
  playlists: 'siddhi_playlists_v2',
  history: 'siddhi_history_v2',
  settings: 'siddhi_settings_v2',
  onlineFavs: 'siddhi_online_favs_v1',
};

const DEFAULT_SETTINGS: AppSettings = {
  themeId: 'electric-abyss',
  colorMode: 'light',
  customTheme: { enabled: false },
  language: 'en',
  defaultSpeed: 1,
  autoResume: true,
  autoPlayNext: true,
  autoRefreshOnStart: false,
  gestureControls: true,
  doubleTapSeconds: 10,
  rememberBrightness: true,
  hardwareAcceleration: true,
  lowEndMode: false,
  cloudUploadBlocked: true,
  subtitleStyle: {
    size: 18,
    color: '#ffffff',
    backgroundOpacity: 0.65,
  },
  equalizer: {
    enabled: true,
    preset: 'cinema',
    bands: [6, 3, -1, 3, 5],
    audioBoost: 1,
  },
  vaultPinHash: null,
  autoRotate: true,
  defaultVideoLanguage: 'auto',
};

const INITIAL_PLAYLISTS: Playlist[] = [];

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(30, 144, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function App() {
  const [videos, setVideos] = useState<VideoItem[]>(() => {
    const current = loadFromStorage<VideoItem[] | null>(STORAGE_KEYS.videos, null);
    if (current) {
      return current.filter((v) => v.source === 'local');
    }
    const legacy = loadFromStorage<VideoItem[]>('siddhi_videos_v1', []);
    try {
      localStorage.removeItem('siddhi_videos_v1');
      localStorage.removeItem('siddhi_playlists_v1');
      localStorage.removeItem('siddhi_history_v1');
    } catch {
      // ignore
    }
    return legacy.filter((v) => v.source === 'local');
  });
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    loadFromStorage(STORAGE_KEYS.playlists, INITIAL_PLAYLISTS)
  );
  const [history, setHistory] = useState<HistoryEntry[]>(() =>
    loadFromStorage(STORAGE_KEYS.history, [])
  );
  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = loadFromStorage<Partial<AppSettings>>(STORAGE_KEYS.settings, {});
    const legacySettings = loadFromStorage<Partial<AppSettings>>('siddhi_settings_v1', {});
    try {
      localStorage.removeItem('siddhi_settings_v1');
    } catch {
      // ignore
    }
    return {
      ...DEFAULT_SETTINGS,
      ...legacySettings,
      ...saved,
      // Always open the app in vibrant Light Mode on startup
      colorMode: 'light',
    };
  });

  const [activeRoute, setActiveRoute] = useState<ViewRoute>('home');
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<'ALL' | VideoFormat>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [activeVideo, setActiveVideo] = useState<VideoItem | null>(null);
  const [playerQueue, setPlayerQueue] = useState<VideoItem[]>([]);
  const [onlineCategory, setOnlineCategory] = useState<OnlineCategory>('hindi');
  const [activeOnlineVideo, setActiveOnlineVideo] = useState<OnlineVideoItem | null>(null);
  const [downloadTarget, setDownloadTarget] = useState<OnlineVideoItem | null>(null);
  const [onlineQueue, setOnlineQueue] = useState<OnlineVideoItem[]>([]);
  const [onlineFavourites, setOnlineFavourites] = useState<OnlineVideoItem[]>(() =>
    loadFromStorage<OnlineVideoItem[]>(STORAGE_KEYS.onlineFavs, [])
  );
  const [vaultUnlocked, setVaultUnlocked] = useState(false);

  // Dialog & modal state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanStatusText, setScanStatusText] = useState('');
  const [renameTarget, setRenameTarget] = useState<VideoItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ video: VideoItem; permanent: boolean } | null>(null);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [createPlaylistOpen, setCreatePlaylistOpen] = useState(false);
  const [addToPlaylistTarget, setAddToPlaylistTarget] = useState<VideoItem | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<VideoItem | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const heroImgFailedRef = useRef(false);
  const [, setForceRerender] = useState(0);

  const t = TRANSLATIONS[settings.language] ?? TRANSLATIONS.en;

  const supportsDirectoryPicker =
    typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  const onlineFavouriteIds = useMemo(
    () => new Set(onlineFavourites.map((item) => item.id)),
    [onlineFavourites]
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.onlineFavs, JSON.stringify(onlineFavourites));
    } catch {
      // ignore storage quota errors
    }
  }, [onlineFavourites]);

  // Notify toast helper
  const notify = useCallback((text: string, kind: ToastMessage['kind'] = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  // Persist to localStorage (debounced so large base64 thumbnails never stall video playback)
  const latestVideosRef = useRef(videos);
  latestVideosRef.current = videos;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEYS.videos, JSON.stringify(videos));
      } catch {
        // storage quota full
      }
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [videos]);

  useEffect(() => {
    const flushVideos = () => {
      try {
        localStorage.setItem(STORAGE_KEYS.videos, JSON.stringify(latestVideosRef.current));
      } catch {
        // storage quota full
      }
    };
    window.addEventListener('beforeunload', flushVideos);
    window.addEventListener('pagehide', flushVideos);
    return () => {
      window.removeEventListener('beforeunload', flushVideos);
      window.removeEventListener('pagehide', flushVideos);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.playlists, JSON.stringify(playlists));
    } catch {
      // ignore
    }
  }, [playlists]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));
    } catch {
      // ignore
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  // Apply Theme Preset, Dark/Light/Auto class, and Custom Overrides
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const resolvedDark =
        settings.colorMode === 'dark'
          ? true
          : settings.colorMode === 'light'
          ? false
          : mediaQuery.matches;

      const root = document.documentElement;
      root.classList.toggle('dark', resolvedDark);
      root.classList.toggle('light-surface', !resolvedDark);

      const preset = getThemePreset(settings.themeId);
      const tokens = resolvedDark ? preset.dark : preset.light;
      const custom = settings.customTheme;

      const bg = custom.enabled && custom.background ? custom.background : tokens.appBg;
      const card = custom.enabled && custom.card ? custom.card : tokens.appSurface;
      const cardSolid = custom.enabled && custom.card ? custom.card : tokens.appSurfaceSolid;
      const accent = custom.enabled && custom.accent ? custom.accent : tokens.appAccent;
      const btnStart = custom.enabled && custom.button ? custom.button : tokens.appBtnStart;
      const btnEnd = custom.enabled && custom.button ? custom.button : tokens.appBtnEnd;
      const icon = custom.enabled && custom.icon ? custom.icon : tokens.appIcon;

      root.style.setProperty('--app-bg', bg);
      root.style.setProperty('--app-bg-elevated', tokens.appBgElevated);
      root.style.setProperty('--app-surface', card);
      root.style.setProperty('--app-surface-solid', cardSolid);
      root.style.setProperty('--app-surface-hover', tokens.appSurfaceHover);
      root.style.setProperty('--app-border', tokens.appBorder);
      root.style.setProperty('--app-border-strong', tokens.appBorderStrong);
      root.style.setProperty('--app-text', tokens.appText);
      root.style.setProperty('--app-text-muted', tokens.appTextMuted);
      root.style.setProperty('--app-accent', accent);
      root.style.setProperty('--app-accent-soft', custom.enabled && custom.accent ? hexToRgba(accent, 0.16) : tokens.appAccentSoft);
      root.style.setProperty('--app-btn-start', btnStart);
      root.style.setProperty('--app-btn-end', btnEnd);
      root.style.setProperty('--app-btn-shadow', tokens.appBtnShadow);
      root.style.setProperty('--app-btn-glow', custom.enabled && custom.button ? hexToRgba(btnStart, 0.36) : tokens.appBtnGlow);
      root.style.setProperty('--app-icon', icon);
      root.style.setProperty('--app-mesh-a', custom.enabled && custom.accent ? hexToRgba(accent, 0.34) : tokens.appMeshA);
      root.style.setProperty('--app-mesh-b', custom.enabled && custom.button ? hexToRgba(btnStart, 0.3) : tokens.appMeshB);
      root.style.setProperty('--app-mesh-c', custom.enabled && custom.accent ? hexToRgba(accent, 0.22) : tokens.appAccentSoft);

      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute('content', bg);
      }
    };

    applyTheme();
    mediaQuery.addEventListener('change', applyTheme);
    return () => mediaQuery.removeEventListener('change', applyTheme);
  }, [settings.themeId, settings.colorMode, settings.customTheme]);

  // Derived filtered slices
  const visibleVideos = useMemo(
    () => videos.filter((v) => !v.isDeleted && !v.isPrivate),
    [videos]
  );
  const privateVideos = useMemo(
    () => videos.filter((v) => !v.isDeleted && v.isPrivate),
    [videos]
  );
  const trashedVideos = useMemo(() => videos.filter((v) => v.isDeleted), [videos]);
  const favouriteVideos = useMemo(
    () => visibleVideos.filter((v) => v.isFavourite),
    [visibleVideos]
  );
  const continueWatchingVideos = useMemo(
    () =>
      visibleVideos
        .filter((v) => v.lastPosition > 3 && (v.duration === 0 || v.lastPosition < v.duration - 5))
        .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0)),
    [visibleVideos]
  );
  const downloadedVideos = useMemo(
    () => visibleVideos.filter((v) => v.isDownloaded || v.source === 'local'),
    [visibleVideos]
  );
  const recentlyPlayedVideos = useMemo(
    () =>
      visibleVideos
        .filter((v) => !!v.lastPlayedAt)
        .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0)),
    [visibleVideos]
  );

  const foldersSummary = useMemo(() => {
    const map = new Map<string, VideoItem[]>();
    visibleVideos.forEach((v) => {
      const list = map.get(v.folder) ?? [];
      list.push(v);
      map.set(v.folder, list);
    });
    return Array.from(map.entries())
      .map(([name, items]) => ({
        name,
        count: items.length,
        totalSize: items.reduce((acc, i) => acc + i.sizeBytes, 0),
        cover: items.find((i) => !!i.thumbnailUrl)?.thumbnailUrl,
        items,
      }))
      .sort((a, b) => b.count - a.count);
  }, [visibleVideos]);

  // Apply Search, Format Filter, Sort
  const filterAndSort = useCallback(
    (list: VideoItem[]) => {
      const q = searchQuery.trim().toLowerCase();
      const filtered = list.filter((v) => {
        if (formatFilter !== 'ALL' && v.format !== formatFilter) return false;
        if (!q) return true;
        return (
          v.title.toLowerCase().includes(q) ||
          v.folder.toLowerCase().includes(q) ||
          v.format.toLowerCase().includes(q) ||
          v.fileName.toLowerCase().includes(q)
        );
      });
      return [...filtered].sort((a, b) => {
        switch (sortBy) {
          case 'title':
            return a.title.localeCompare(b.title);
          case 'duration':
            return b.duration - a.duration;
          case 'size':
            return b.sizeBytes - a.sizeBytes;
          case 'dateAdded':
            return b.addedAt - a.addedAt;
          case 'recent':
          default:
            return (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt);
        }
      });
    },
    [searchQuery, formatFilter, sortBy]
  );

  const filteredAllVideos = useMemo(
    () => filterAndSort(visibleVideos),
    [filterAndSort, visibleVideos]
  );

  // Featured hero video for Home dashboard
  const heroVideo = continueWatchingVideos[0] ?? visibleVideos[0] ?? null;

  // Player actions
  const handlePlayVideo = useCallback(
    (video: VideoItem, customQueue?: VideoItem[]) => {
      setActiveVideo(video);
      setPlayerQueue(customQueue && customQueue.length > 0 ? customQueue : visibleVideos);
      const now = Date.now();
      setVideos((prev) =>
        prev.map((v) =>
          v.id === video.id
            ? { ...v, lastPlayedAt: now, playCount: v.playCount + 1 }
            : v
        )
      );
      setHistory((prev) => {
        const withoutDup = prev.filter((h) => h.videoId !== video.id);
        return [
          {
            id: `hist-${now}`,
            videoId: video.id,
            videoTitle: video.title,
            watchedAt: now,
            position: video.lastPosition,
            duration: video.duration,
          },
          ...withoutDup,
        ].slice(0, 60);
      });
    },
    [visibleVideos]
  );

  const handlePlayOnlineVideo = useCallback(
    (item: OnlineVideoItem, queue?: OnlineVideoItem[]) => {
      setActiveVideo(null);
      if (queue && queue.length > 0) {
        setOnlineQueue(queue);
      } else {
        setOnlineQueue((prev) => (prev.some((v) => v.id === item.id) ? prev : [item, ...prev]));
      }
      setActiveOnlineVideo(item);
    },
    []
  );

  const handleToggleOnlineFavourite = useCallback(
    (item: OnlineVideoItem) => {
      setOnlineFavourites((prev) => {
        const exists = prev.some((v) => v.id === item.id);
        if (exists) {
          notify('Removed from Saved Online Songs', 'info');
          return prev.filter((v) => v.id !== item.id);
        }
        notify('Saved to Online Favourites', 'success');
        return [item, ...prev].slice(0, 200);
      });
    },
    [notify]
  );

  const handleProgress = useCallback(
    (videoId: string, position: number, duration?: number) => {
      setVideos((prev) => {
        const idx = prev.findIndex((v) => v.id === videoId);
        if (idx === -1) return prev;
        const curr = prev[idx];
        const nextDur = duration && duration > 0 ? duration : curr.duration;
        if (
          Math.abs(curr.lastPosition - position) < 0.75 &&
          Math.abs(curr.duration - nextDur) < 0.5
        ) {
          return prev;
        }
        const next = prev.slice();
        next[idx] = {
          ...curr,
          lastPosition: position,
          duration: nextDur,
          lastPlayedAt: Date.now(),
        };
        return next;
      });
    },
    []
  );

  const handleToggleFavourite = useCallback((videoId: string) => {
    setVideos((prev) =>
      prev.map((v) => (v.id === videoId ? { ...v, isFavourite: !v.isFavourite } : v))
    );
    setActiveVideo((curr) =>
      curr && curr.id === videoId ? { ...curr, isFavourite: !curr.isFavourite } : curr
    );
  }, []);

  const handleToggleVault = useCallback(
    (videoId: string) => {
      setVideos((prev) =>
        prev.map((v) => (v.id === videoId ? { ...v, isPrivate: !v.isPrivate } : v))
      );
      const target = videos.find((v) => v.id === videoId);
      if (target) {
        notify(
          target.isPrivate ? 'Moved out of Private Vault' : 'Hidden safely in Private Vault',
          'success'
        );
      }
    },
    [videos, notify]
  );

  const handleRenameVideo = useCallback(
    (id: string, title: string, folder: string) => {
      setVideos((prev) => prev.map((v) => (v.id === id ? { ...v, title, folder } : v)));
      notify('Video details updated', 'success');
    },
    [notify]
  );

  const handleSoftDelete = useCallback(
    (videoId: string) => {
      setVideos((prev) =>
        prev.map((v) => (v.id === videoId ? { ...v, isDeleted: true, deletedAt: Date.now() } : v))
      );
      notify('Moved to Recently Deleted', 'info');
    },
    [notify]
  );

  const handleRestoreVideo = useCallback(
    (videoId: string) => {
      setVideos((prev) =>
        prev.map((v) => (v.id === videoId ? { ...v, isDeleted: false, deletedAt: undefined } : v))
      );
      notify('Video restored to library', 'success');
    },
    [notify]
  );

  const handlePermanentDelete = useCallback(
    async (video: VideoItem) => {
      setVideos((prev) => prev.filter((v) => v.id !== video.id));
      setPlaylists((prev) =>
        prev.map((pl) => ({ ...pl, videoIds: pl.videoIds.filter((id) => id !== video.id) }))
      );
      if (video.source === 'local') {
        await deleteVideoBlob(video.id).catch(() => {});
      }
      notify('Video permanently deleted', 'info');
    },
    [notify]
  );

  const handleEmptyTrash = useCallback(async () => {
    const ids = new Set(trashedVideos.map((v) => v.id));
    for (const v of trashedVideos) {
      if (v.source === 'local') {
        await deleteVideoBlob(v.id).catch(() => {});
      }
    }
    setVideos((prev) => prev.filter((v) => !ids.has(v.id)));
    notify('Trash emptied', 'success');
  }, [trashedVideos, notify]);

  const handleDownloadVideo = useCallback(
    async (video: VideoItem) => {
      if (video.source === 'local') {
        const blob = await getVideoBlob(video.id).catch(() => null);
        if (blob) {
          const result = await saveBlobToPersonalFile(blob, video.fileName, blob.type || 'video/mp4');
          if (result.status === 'saved') {
            setVideos((prev) =>
              prev.map((v) => (v.id === video.id ? { ...v, isDownloaded: true } : v))
            );
            notify(
              result.method === 'picker'
                ? `Saved “${result.fileName}” to your personal folder`
                : `Exported “${result.fileName}” to Downloads`,
              'success'
            );
          }
          return;
        }
      }
      setVideos((prev) =>
        prev.map((v) => (v.id === video.id ? { ...v, isDownloaded: true } : v))
      );
      notify(`Saved “${video.title}” for offline playback`, 'success');
    },
    [notify]
  );

  // Import local video files (File[] with optional folder names)
  const importFiles = useCallback(
    async (entries: Array<{ file: File; folder?: string }>) => {
      const valid = entries.filter((e) => isSupportedVideoFile(e.file.name, e.file.type));
      if (valid.length === 0) {
        notify('No supported video files detected (MP4, MKV, AVI, MOV, FLV, WMV, WEBM, 3GP, MPEG)', 'warning');
        return;
      }

      setScanning(true);
      const created: VideoItem[] = [];
      let skippedDuplicates = 0;

      for (let i = 0; i < valid.length; i++) {
        const { file, folder } = valid[i];
        setScanStatusText(`Analyzing ${i + 1} of ${valid.length}: ${file.name}`);
        const alreadyExists = videos.some(
          (v) => v.fileName === file.name && v.sizeBytes === file.size && !v.isDeleted
        );
        if (alreadyExists) {
          skippedDuplicates++;
          continue;
        }

        const format = getVideoExtension(file.name) ?? 'MP4';
        const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const meta = await extractLocalVideoMetadata(file);

        // Save blob in IndexedDB (limit huge > 1.5GB blobs gracefully if browser refuses)
        let saved = false;
        try {
          await saveVideoBlob(id, file);
          saved = true;
        } catch {
          saved = false;
        }

        const newVideo: VideoItem = {
          id,
          title: stripFileExtension(file.name),
          fileName: file.name,
          format,
          folder: folder || 'Imported Videos',
          duration: meta.duration || 0,
          sizeBytes: file.size,
          resolution: meta.width && meta.height ? `${meta.width} × ${meta.height}` : 'HD Local',
          fps: 30,
          addedAt: Date.now(),
          lastPosition: 0,
          playCount: 0,
          isFavourite: false,
          isDownloaded: saved,
          isPrivate: false,
          isDeleted: false,
          source: 'local',
          hasLocalBlob: saved,
          mimeType: file.type,
          thumbnailUrl: meta.thumbnailUrl,
          accentColor: '#1e90ff',
          audioTracks: [{ id: `aud-${id}`, label: 'Original Audio', language: 'und', channels: '2.0' }],
          subtitleTracks: [],
        };
        created.push(newVideo);
      }

      if (created.length > 0) {
        setVideos((prev) => [...created, ...prev]);
        setSettings((prev) => ({ ...prev, lastScanAt: Date.now() }));
        notify(
          `Added ${created.length} local ${created.length === 1 ? 'video' : 'videos'}${
            skippedDuplicates > 0 ? ` (${skippedDuplicates} already in library)` : ''
          }`,
          'success'
        );
      } else if (skippedDuplicates > 0) {
        notify(`All ${skippedDuplicates} videos are already in your library`, 'info');
      }

      setScanning(false);
      setScanStatusText('');
      setScannerOpen(false);
    },
    [videos, notify]
  );

  const handlePickFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files).map((file) => ({
        file,
        folder:
          (file as File & { webkitRelativePath?: string }).webkitRelativePath
            ?.split('/')
            .slice(-2, -1)[0] || 'Imported Videos',
      }));
      await importFiles(list);
    },
    [importFiles]
  );

  // Directory scanner (File System Access API)
  const scanDirectoryHandle = useCallback(
    async (dirHandle: FileSystemDirectoryHandle, folderPrefix = ''): Promise<Array<{ file: File; folder: string }>> => {
      const collected: Array<{ file: File; folder: string }> = [];
      const currentFolder = folderPrefix || dirHandle.name || 'Device Videos';
      for await (const [, entry] of dirHandle.entries()) {
        if (entry.kind === 'file') {
          const file: File = await entry.getFile();
          if (isSupportedVideoFile(file.name, file.type)) {
            collected.push({ file, folder: currentFolder });
          }
        } else if (entry.kind === 'directory' && collected.length < 250) {
          const nested = await scanDirectoryHandle(entry as FileSystemDirectoryHandle, entry.name);
          collected.push(...nested);
        }
      }
      return collected;
    },
    []
  );

  const handleScanDirectory = useCallback(async () => {
    try {
      const picker = (window as unknown as {
        showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
      }).showDirectoryPicker;
      if (!picker) {
        notify('Folder picker not available in this browser — use Select Video Files', 'warning');
        return;
      }
      const handle = await picker({ mode: 'read' });
      await saveDirectoryHandle('last_scanned_dir', handle).catch(() => {});
      setSettings((prev) => ({ ...prev, savedFolderName: handle.name }));
      setScanning(true);
      setScanStatusText(`Scanning “${handle.name}”...`);
      const found = await scanDirectoryHandle(handle);
      await importFiles(found);
    } catch (err) {
      setScanning(false);
      setScanStatusText('');
      if ((err as { name?: string })?.name !== 'AbortError') {
        notify('Could not read folder — try Select Video Files instead', 'warning');
      }
    }
  }, [scanDirectoryHandle, importFiles, notify]);

  const handleRescanSavedFolder = useCallback(async () => {
    try {
      const handle = (await getDirectoryHandle('last_scanned_dir')) as FileSystemDirectoryHandle | null;
      if (!handle) {
        await handleScanDirectory();
        return;
      }
      // @ts-expect-error FileSystemHandle permission API
      const perm = await handle.requestPermission?.({ mode: 'read' });
      if (perm && perm !== 'granted') {
        notify('Folder permission was declined', 'warning');
        return;
      }
      setScanning(true);
      setScanStatusText(`Refreshing “${handle.name}”...`);
      const found = await scanDirectoryHandle(handle);
      await importFiles(found);
    } catch {
      setScanning(false);
      setScanStatusText('');
      notify('Grant folder access again to refresh', 'warning');
    }
  }, [handleScanDirectory, scanDirectoryHandle, importFiles, notify]);

  // Global drag-and-drop import
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDraggingFiles) setIsDraggingFiles(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setIsDraggingFiles(false);
  };
  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFiles(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await handlePickFiles(e.dataTransfer.files);
    }
  };

  // Playlist operations
  const handleCreatePlaylist = (name: string, description: string) => {
    const pl: Playlist = {
      id: `pl-${Date.now()}`,
      name,
      description: description || undefined,
      videoIds: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setPlaylists((prev) => [pl, ...prev]);
    notify(`Created playlist “${name}”`, 'success');
  };

  const handleToggleVideoInPlaylist = (playlistId: string, videoId: string) => {
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const exists = pl.videoIds.includes(videoId);
        return {
          ...pl,
          videoIds: exists
            ? pl.videoIds.filter((id) => id !== videoId)
            : [...pl.videoIds, videoId],
          updatedAt: Date.now(),
        };
      })
    );
  };

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateEqualizer = useCallback((eq: EqualizerSettings) => {
    setSettings((prev) => ({ ...prev, equalizer: eq }));
  }, []);

  const handleUpdateSubtitleStyle = useCallback((style: SubtitleStyle) => {
    setSettings((prev) => ({ ...prev, subtitleStyle: style }));
  }, []);

  const handleAddSubtitleTrack = useCallback((videoId: string, track: SubtitleTrack) => {
    setVideos((prev) =>
      prev.map((v) =>
        v.id === videoId ? { ...v, subtitleTracks: [track, ...v.subtitleTracks] } : v
      )
    );
    setActiveVideo((curr) =>
      curr && curr.id === videoId
        ? { ...curr, subtitleTracks: [track, ...curr.subtitleTracks] }
        : curr
    );
  }, []);

  const handleAddAudioTrack = useCallback((videoId: string, track: AudioTrackOption) => {
    setVideos((prev) =>
      prev.map((v) =>
        v.id === videoId ? { ...v, audioTracks: [track, ...v.audioTracks] } : v
      )
    );
    setActiveVideo((curr) =>
      curr && curr.id === videoId
        ? { ...curr, audioTracks: [track, ...curr.audioTracks] }
        : curr
    );
  }, []);

  const handleClearCache = useCallback(async () => {
    await clearAllVideoBlobs().catch(() => {});
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    notify('Local cache cleared', 'success');
  }, [notify]);

  const handleResetLibrary = useCallback(async () => {
    await clearAllVideoBlobs().catch(() => {});
    setVideos(INITIAL_SAMPLE_VIDEOS);
    setPlaylists(INITIAL_PLAYLISTS);
    setHistory([]);
    setSettings(DEFAULT_SETTINGS);
    notify('Library and theme restored to defaults', 'success');
  }, [notify]);

  const renderCardProps = (list: VideoItem[]) => ({
    onPlay: (v: VideoItem) => handlePlayVideo(v, list),
    onToggleFavourite: handleToggleFavourite,
    onRename: (v: VideoItem) => setRenameTarget(v),
    onDelete: (v: VideoItem) => setDeleteTarget({ video: v, permanent: false }),
    onAddToPlaylist: (v: VideoItem) => setAddToPlaylistTarget(v),
    onShare: (v: VideoItem) => setDetailsTarget(v),
    onToggleVault: handleToggleVault,
    onDownload: handleDownloadVideo,
    onInfo: (v: VideoItem) => setDetailsTarget(v),
  });

  const navigate = (route: ViewRoute) => {
    setActiveRoute(route);
    setSelectedFolder(null);
    setSelectedPlaylistId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderFilterToolbar = (count: number) => (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1">
        {(['ALL', ...SUPPORTED_FORMATS] as Array<'ALL' | VideoFormat>).map((fmt) => {
          const active = formatFilter === fmt;
          return (
            <button
              key={fmt}
              type="button"
              onClick={() => setFormatFilter(fmt)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition ${
                active
                  ? 'btn-3d-primary'
                  : 'border border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-surface-hover)]'
              }`}
            >
              {fmt === 'ALL' ? t.allFormats : fmt}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <span className="text-xs font-mono-tabular text-[var(--app-text-muted)]">
          {count} {count === 1 ? 'video' : 'videos'}
        </span>
        <div className="flex items-center gap-1.5 rounded-xl border border-[var(--app-border)] px-2.5 py-1.5 bg-[var(--app-surface)]">
          <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: 'var(--app-icon)' }} />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort videos"
            className="bg-transparent text-xs font-medium text-[var(--app-text)] outline-none cursor-pointer"
          >
            <option value="recent" className="bg-[var(--app-surface-solid)] text-[var(--app-text)]">Recent</option>
            <option value="title" className="bg-[var(--app-surface-solid)] text-[var(--app-text)]">Name</option>
            <option value="duration" className="bg-[var(--app-surface-solid)] text-[var(--app-text)]">Duration</option>
            <option value="size" className="bg-[var(--app-surface-solid)] text-[var(--app-text)]">Size</option>
            <option value="dateAdded" className="bg-[var(--app-surface-solid)] text-[var(--app-text)]">Date Added</option>
          </select>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="h-screen overflow-hidden app-canvas flex"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drag-and-Drop Overlay */}
      {isDraggingFiles && (
        <div className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-md flex items-center justify-center p-6 pointer-events-none">
          <div className="rounded-3xl border-2 border-dashed border-[var(--app-accent)] p-12 text-center max-w-md">
            <Upload className="w-12 h-12 mx-auto mb-4" style={{ color: 'var(--app-icon)' }} />
            <h2 className="font-display font-bold text-2xl text-white">Drop Videos to Import</h2>
            <p className="text-sm text-white/75 mt-2">
              Stored privately on your device for instant offline playback.
            </p>
          </div>
        </div>
      )}

      {/* Navigation Shell */}
      <SidebarAndNav
        activeRoute={activeRoute}
        onNavigate={navigate}
        onOpenScanner={() => setScannerOpen(true)}
        t={t}
        counts={{
          all: visibleVideos.length,
          folders: foldersSummary.length,
          favourites: favouriteVideos.length,
          continue: continueWatchingVideos.length,
          downloads: downloadedVideos.length,
          playlists: playlists.length,
          vault: privateVideos.length,
          trash: trashedVideos.length,
        }}
      />

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Clean Single-Row Top Bar */}
        <header
          className="shrink-0 z-30 h-14 sm:h-16 px-4 sm:px-6 lg:px-8 border-b border-[var(--app-border)] backdrop-blur-xl flex items-center justify-between gap-4"
          style={{ backgroundColor: 'var(--app-surface)' }}
        >
          {/* Mobile Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigate('home')}
            className="lg:hidden font-display font-bold text-base tracking-tight text-[var(--app-text)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Siddhi Video Player
          </button>

          {/* Search input */}
          <div className="hidden sm:flex items-center flex-1 max-w-lg relative">
            <Search className="w-4 h-4 absolute left-3.5 text-[var(--app-text-muted)] pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (activeRoute !== 'all' && e.target.value.trim().length > 0) {
                  setActiveRoute('all');
                }
              }}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-2xl border border-[var(--app-border)] bg-[var(--app-bg)]/70 pl-10 pr-4 py-2 text-sm text-[var(--app-text)] placeholder:text-[var(--app-text-muted)] focus:border-[var(--app-accent)] transition-colors"
            />
          </div>

          {/* Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('vault')}
              aria-label={t.privateVault}
              className="sm:hidden w-10 h-10 rounded-xl flex items-center justify-center border border-[var(--app-border)] bg-[var(--app-surface-solid)]/80 text-[var(--app-icon)] cursor-pointer"
            >
              <Lock className="w-4 h-4" />
            </button>
            <TactileButton
              variant="primary"
              size="sm"
              onClick={() => setScannerOpen(true)}
            >
              <ScanLine className="w-4 h-4" />
              <span className="hidden sm:inline">{t.scanVideos}</span>
              <span className="sm:hidden">Scan</span>
            </TactileButton>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden w-full">
          <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-24 lg:pb-12">
          {/* Mobile Search Bar */}
          <div className="sm:hidden mb-5 relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--app-text-muted)] pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (activeRoute !== 'all' && e.target.value.trim().length > 0) {
                  setActiveRoute('all');
                }
              }}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] pl-10 pr-4 py-2.5 text-sm text-[var(--app-text)] placeholder:text-[var(--app-text-muted)]"
            />
          </div>

          {/* HOME DASHBOARD */}
          {activeRoute === 'home' && (
            <div className="space-y-9 animate-view-enter">
              {/* Featured 3D Hero Spotlight OR Empty Library Card */}
              {heroVideo ? (
                <section className="relative rounded-3xl overflow-hidden glass-card-3d min-h-[260px] sm:min-h-[340px] flex items-end">
                  {heroVideo.thumbnailUrl && !heroImgFailedRef.current ? (
                    <img
                      src={heroVideo.thumbnailUrl}
                      alt={heroVideo.title}
                      referrerPolicy="no-referrer"
                      onError={() => {
                        heroImgFailedRef.current = true;
                        setForceRerender((n) => n + 1);
                      }}
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  ) : (
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          'radial-gradient(circle at 20% 20%, rgba(30,144,255,0.45), transparent 60%), linear-gradient(135deg, #0b193f 0%, #050a18 100%)',
                      }}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#040916]/95 via-[#040916]/55 to-transparent" />
                  <div className="relative z-10 w-full p-6 sm:p-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
                    <div className="max-w-2xl">
                      <p className="text-xs font-semibold text-sky-300 mb-2">
                        {heroVideo.lastPosition > 3 ? t.resumeWatching : 'Featured Video'}
                      </p>
                      <h1 className="font-display font-bold text-2xl sm:text-4xl text-white tracking-tight leading-tight text-balance">
                        {heroVideo.title}
                      </h1>
                      <p className="mt-2 text-xs sm:text-sm text-slate-200/85 font-mono-tabular">
                        {heroVideo.format} · {heroVideo.resolution} · {formatDuration(heroVideo.duration)} · {heroVideo.folder}
                      </p>
                      {heroVideo.lastPosition > 3 && heroVideo.duration > 0 && (
                        <div className="mt-4 max-w-sm">
                          <div className="h-1.5 rounded-full bg-white/20 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, (heroVideo.lastPosition / heroVideo.duration) * 100)}%`,
                                background: 'linear-gradient(90deg, var(--app-btn-start), var(--app-accent))',
                              }}
                            />
                          </div>
                          <p className="mt-1.5 text-[11px] text-sky-200/90 font-mono-tabular">
                            Stopped at {formatDuration(heroVideo.lastPosition)}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <TactileButton
                        variant="primary"
                        size="lg"
                        onClick={() => handlePlayVideo(heroVideo, visibleVideos)}
                      >
                        <Play className="w-5 h-5 fill-current" />
                        {heroVideo.lastPosition > 3 ? 'Resume' : t.playNow}
                      </TactileButton>
                      <TactileButton
                        variant="secondary"
                        size="icon"
                        aria-label="Toggle favourite"
                        onClick={() => handleToggleFavourite(heroVideo.id)}
                      >
                        <Heart
                          className="w-5 h-5"
                          style={{
                            color: heroVideo.isFavourite ? '#fb7185' : 'var(--app-text)',
                            fill: heroVideo.isFavourite ? '#fb7185' : 'none',
                          }}
                        />
                      </TactileButton>
                    </div>
                  </div>
                </section>
              ) : (
                <section className="theme-hero-banner rounded-3xl p-8 sm:p-12 text-center flex flex-col items-center">
                  <div className="w-16 h-16 rounded-2xl icon-cube-3d flex items-center justify-center mb-5">
                    <ScanLine className="w-8 h-8 text-white" />
                  </div>
                  <h1 className="font-display font-bold text-2xl sm:text-3xl text-[var(--app-text)] mb-2 text-balance">
                    Your Library Is Empty
                  </h1>
                  <p className="text-sm text-[var(--app-text-muted)] max-w-md mb-6 leading-relaxed">
                    Scan a folder on your device or import videos to start watching offline with Siddhi Video Player. Drag and drop files anywhere to add them instantly.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <TactileButton
                      variant="primary"
                      size="lg"
                      onClick={() => setScannerOpen(true)}
                    >
                      <ScanLine className="w-5 h-5" />
                      {t.scanVideos}
                    </TactileButton>
                    <TactileButton
                      variant="secondary"
                      size="lg"
                      onClick={() => navigate('online')}
                    >
                      <Radio className="w-5 h-5" />
                      {t.onlineSongs}
                    </TactileButton>
                  </div>
                </section>
              )}

              {/* Online Songs 4-Category Showcase Card */}
              <section className="glass-card-3d rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl icon-cube-3d flex items-center justify-center shrink-0">
                      <Radio className="w-5 h-5 text-white" />
                    </span>
                    <div>
                      <h2 className="font-display font-bold text-lg text-[var(--app-text)]">
                        Online Video Songs (500+ Each)
                      </h2>
                      <p className="text-xs text-[var(--app-text-muted)]">
                        Stream latest HD songs or search 1M+ songs &amp; movie names
                      </p>
                    </div>
                  </div>
                  <TactileButton
                    variant="primary"
                    size="sm"
                    onClick={() => navigate('online')}
                  >
                    <Search className="w-4 h-4" />
                    Open &amp; Search
                  </TactileButton>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {(
                    [
                      { id: 'hindi', label: 'Hindi', native: 'हिन्दी', gradient: 'from-rose-500 to-orange-500' },
                      { id: 'bhojpuri', label: 'Bhojpuri', native: 'भोजपुरी', gradient: 'from-amber-500 to-pink-500' },
                      { id: 'punjabi', label: 'Punjabi', native: 'ਪੰਜਾਬੀ', gradient: 'from-sky-500 to-indigo-600' },
                      { id: 'haryanvi', label: 'Haryanvi', native: 'हरियाणवी', gradient: 'from-emerald-500 to-teal-600' },
                      { id: 'bhakti', label: 'Bhakti', native: 'भक्ति · HI/BH/PA', gradient: 'from-orange-500 via-amber-500 to-red-600' },
                      { id: 'hits90s', label: '90s Hits', native: '1990 के हिट्स', gradient: 'from-fuchsia-600 via-purple-600 to-indigo-700' },
                    ] as Array<{ id: OnlineCategory; label: string; native: string; gradient: string }>
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setOnlineCategory(cat.id);
                        navigate('online');
                      }}
                      className={`rounded-2xl p-4 text-left text-white bg-gradient-to-br ${cat.gradient} shadow-lg hover:scale-[1.03] active:scale-95 transition-transform cursor-pointer flex items-end justify-between min-h-[78px]`}
                    >
                      <div>
                        <p className="font-display font-extrabold text-base leading-tight">
                          {cat.label}
                        </p>
                        <p className="text-[11px] text-white/85">{cat.native} · 500+ Songs</p>
                      </div>
                      <Play className="w-5 h-5 fill-white shrink-0" />
                    </button>
                  ))}
                </div>
              </section>

              {/* Quick Library Section Shortcuts (Mobile & Tablet friendly) */}
              <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { id: 'continue' as ViewRoute, label: t.continueWatching, value: continueWatchingVideos.length, icon: Clock },
                  { id: 'favourites' as ViewRoute, label: t.favourites, value: favouriteVideos.length, icon: Heart },
                  { id: 'downloads' as ViewRoute, label: t.downloads, value: downloadedVideos.length, icon: Download },
                  { id: 'vault' as ViewRoute, label: t.privateVault, value: privateVideos.length, icon: Lock },
                ].map((tile) => {
                  const Icon = tile.icon;
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => navigate(tile.id)}
                      className="glass-card-3d glass-card-3d-hover rounded-2xl p-4 text-left flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs text-[var(--app-text-muted)] truncate">{tile.label}</p>
                        <p className="font-display font-bold text-xl font-mono-tabular text-[var(--app-text)] mt-0.5">
                          {tile.value}
                        </p>
                      </div>
                      <span className="w-10 h-10 rounded-xl icon-cube-3d flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4 text-white" />
                      </span>
                    </button>
                  );
                })}
              </section>

              {/* Continue Watching */}
              {continueWatchingVideos.length > 0 && (
                <section className="space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="font-display font-bold text-xl text-[var(--app-text)]">
                      {t.continueWatching}
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate('continue')}
                      className="text-xs font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                      style={{ color: 'var(--app-icon)' }}
                    >
                      View all <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {continueWatchingVideos.slice(0, 3).map((vid) => (
                      <VideoCard key={vid.id} video={vid} {...renderCardProps(continueWatchingVideos)} />
                    ))}
                  </div>
                </section>
              )}

              {/* Video Folders Preview */}
              {foldersSummary.length > 0 && (
                <section className="space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="font-display font-bold text-xl text-[var(--app-text)]">
                      {t.folders}
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate('folders')}
                      className="text-xs font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                      style={{ color: 'var(--app-icon)' }}
                    >
                      Manage folders <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                    {foldersSummary.slice(0, 5).map((folder) => (
                      <button
                        key={folder.name}
                        type="button"
                        onClick={() => {
                          setSelectedFolder(folder.name);
                          setActiveRoute('folders');
                        }}
                        className="glass-card-3d glass-card-3d-hover rounded-2xl p-4 text-left cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl icon-cube-3d flex items-center justify-center mb-3">
                          <Folder className="w-5 h-5 text-white" />
                        </div>
                        <p className="font-display font-semibold text-sm text-[var(--app-text)] truncate">
                          {folder.name}
                        </p>
                        <p className="text-xs text-[var(--app-text-muted)] font-mono-tabular mt-0.5">
                          {folder.count} {folder.count === 1 ? 'video' : 'videos'} · {formatBytes(folder.totalSize)}
                        </p>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Recently Played / All Videos Preview */}
              {visibleVideos.length > 0 && (
                <section className="space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="font-display font-bold text-xl text-[var(--app-text)]">
                      {t.recentlyPlayed}
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate('all')}
                      className="text-xs font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                      style={{ color: 'var(--app-icon)' }}
                    >
                      {t.allVideos} <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {(recentlyPlayedVideos.length ? recentlyPlayedVideos : visibleVideos)
                      .slice(0, 6)
                      .map((vid) => (
                        <VideoCard key={vid.id} video={vid} {...renderCardProps(visibleVideos)} />
                      ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* ALL VIDEOS */}
          {activeRoute === 'all' && (
            <section className="space-y-6 animate-view-enter">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="font-display font-bold text-2xl sm:text-3xl text-[var(--app-text)]">
                    {t.allVideos}
                  </h1>
                  <p className="text-sm text-[var(--app-text-muted)] mt-1">
                    Search, filter by format, and sort your complete offline library
                  </p>
                </div>
                <TactileButton variant="secondary" size="sm" onClick={() => setScannerOpen(true)}>
                  <Upload className="w-4 h-4" />
                  {t.importFiles}
                </TactileButton>
              </div>

              {renderFilterToolbar(filteredAllVideos.length)}

              {filteredAllVideos.length === 0 ? (
                <div className="glass-card-3d rounded-3xl p-12 text-center">
                  <p className="font-display font-semibold text-base text-[var(--app-text)] mb-1">
                    {visibleVideos.length === 0 ? 'No videos yet' : t.noVideosFound}
                  </p>
                  <p className="text-sm text-[var(--app-text-muted)] mb-5">
                    {visibleVideos.length === 0
                      ? 'Scan a folder or import videos from your device to build your offline library.'
                      : 'Try another search keyword, clear the format filter, or import videos from your device.'}
                  </p>
                  {visibleVideos.length === 0 ? (
                    <TactileButton
                      variant="primary"
                      size="sm"
                      onClick={() => setScannerOpen(true)}
                    >
                      <ScanLine className="w-4 h-4" />
                      {t.scanVideos}
                    </TactileButton>
                  ) : (
                    <TactileButton
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setSearchQuery('');
                        setFormatFilter('ALL');
                      }}
                    >
                      Clear Filters
                    </TactileButton>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredAllVideos.map((vid) => (
                    <VideoCard key={vid.id} video={vid} {...renderCardProps(filteredAllVideos)} />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* FOLDERS */}
          {activeRoute === 'folders' && (
            <section className="space-y-6 animate-view-enter">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {selectedFolder && (
                    <TactileButton
                      variant="secondary"
                      size="icon"
                      aria-label="Back to folders"
                      onClick={() => setSelectedFolder(null)}
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </TactileButton>
                  )}
                  <div>
                    <h1 className="font-display font-bold text-2xl sm:text-3xl text-[var(--app-text)]">
                      {selectedFolder ?? t.folders}
                    </h1>
                    <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
                      {selectedFolder
                        ? 'Videos organized inside this folder'
                        : 'Automatically grouped by folder name'}
                    </p>
                  </div>
                </div>
                <TactileButton variant="primary" size="sm" onClick={() => setScannerOpen(true)}>
                  <ScanLine className="w-4 h-4" />
                  {t.scanVideos}
                </TactileButton>
              </div>

              {selectedFolder ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filterAndSort(visibleVideos.filter((v) => v.folder === selectedFolder)).map((vid) => (
                    <VideoCard
                      key={vid.id}
                      video={vid}
                      {...renderCardProps(visibleVideos.filter((v) => v.folder === selectedFolder))}
                    />
                  ))}
                </div>
              ) : foldersSummary.length === 0 ? (
                <div className="glass-card-3d rounded-3xl p-12 text-center">
                  <FolderOpen className="w-10 h-10 mx-auto mb-3 opacity-60" style={{ color: 'var(--app-icon)' }} />
                  <p className="font-display font-semibold text-base text-[var(--app-text)] mb-1">
                    No folders yet
                  </p>
                  <p className="text-sm text-[var(--app-text-muted)] mb-5">
                    Scan a folder on your device to automatically organize your videos here.
                  </p>
                  <TactileButton variant="primary" size="sm" onClick={() => setScannerOpen(true)}>
                    <ScanLine className="w-4 h-4" />
                    {t.scanVideos}
                  </TactileButton>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {foldersSummary.map((folder) => (
                    <button
                      key={folder.name}
                      type="button"
                      onClick={() => setSelectedFolder(folder.name)}
                      className="glass-card-3d glass-card-3d-hover rounded-3xl p-5 text-left flex items-center gap-4 cursor-pointer"
                    >
                      <div className="w-14 h-14 rounded-2xl icon-cube-3d flex items-center justify-center shrink-0">
                        <FolderOpen className="w-7 h-7 text-white" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-display font-bold text-base text-[var(--app-text)] truncate">
                          {folder.name}
                        </h3>
                        <p className="text-xs text-[var(--app-text-muted)] font-mono-tabular mt-1">
                          {folder.count} {folder.count === 1 ? 'video' : 'videos'} · {formatBytes(folder.totalSize)}
                        </p>
                      </div>
                      <ChevronRight className="w-5 h-5 text-[var(--app-text-muted)] shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* FAVOURITES / CONTINUE / DOWNLOADS */}
          {(activeRoute === 'favourites' ||
            activeRoute === 'continue' ||
            activeRoute === 'downloads') && (() => {
            const list =
              activeRoute === 'favourites'
                ? favouriteVideos
                : activeRoute === 'continue'
                ? continueWatchingVideos
                : downloadedVideos;
            const title =
              activeRoute === 'favourites'
                ? t.favourites
                : activeRoute === 'continue'
                ? t.continueWatching
                : t.downloads;
            return (
              <section className="space-y-6 animate-view-enter">
                <h1 className="font-display font-bold text-2xl sm:text-3xl text-[var(--app-text)]">
                  {title}
                </h1>
                {list.length === 0 ? (
                  <div className="glass-card-3d rounded-3xl p-12 text-center">
                    <p className="text-sm text-[var(--app-text-muted)]">
                      No videos in {title.toLowerCase()} yet.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {list.map((vid) => (
                      <VideoCard key={vid.id} video={vid} {...renderCardProps(list)} />
                    ))}
                  </div>
                )}
              </section>
            );
          })()}

          {/* HISTORY */}
          {activeRoute === 'history' && (
            <section className="space-y-6 animate-view-enter">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display font-bold text-2xl sm:text-3xl text-[var(--app-text)]">
                    {t.history}
                  </h1>
                  <p className="text-sm text-[var(--app-text-muted)] mt-1">
                    Pick up where you stopped at any time
                  </p>
                </div>
                {history.length > 0 && (
                  <TactileButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setHistory([]);
                      notify('Playback history cleared', 'info');
                    }}
                  >
                    <Trash2 className="w-4 h-4" />
                    {t.clearHistory}
                  </TactileButton>
                )}
              </div>

              {history.length === 0 ? (
                <div className="glass-card-3d rounded-3xl p-12 text-center">
                  <p className="text-sm text-[var(--app-text-muted)]">
                    Your watch history is empty.
                  </p>
                </div>
              ) : (
                <div className="glass-card-3d rounded-3xl divide-y divide-[var(--app-border)] overflow-hidden">
                  {history.map((entry) => {
                    const matched = videos.find((v) => v.id === entry.videoId && !v.isDeleted);
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        disabled={!matched}
                        onClick={() => matched && handlePlayVideo(matched, visibleVideos)}
                        className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[var(--app-surface-hover)] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className="w-10 h-10 rounded-xl icon-cube-3d flex items-center justify-center shrink-0">
                            <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="font-display font-semibold text-sm text-[var(--app-text)] truncate">
                              {entry.videoTitle}
                            </p>
                            <p className="text-xs text-[var(--app-text-muted)] font-mono-tabular mt-0.5">
                              {formatRelativeDate(entry.watchedAt)} · Stopped at {formatDuration(entry.position)} / {formatDuration(entry.duration)}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[var(--app-text-muted)] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* PLAYLISTS */}
          {activeRoute === 'playlists' && (
            <section className="space-y-6 animate-view-enter">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {selectedPlaylistId && (
                    <TactileButton
                      variant="secondary"
                      size="icon"
                      aria-label="Back to playlists"
                      onClick={() => setSelectedPlaylistId(null)}
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </TactileButton>
                  )}
                  <div>
                    <h1 className="font-display font-bold text-2xl sm:text-3xl text-[var(--app-text)]">
                      {selectedPlaylistId
                        ? playlists.find((p) => p.id === selectedPlaylistId)?.name ?? t.playlists
                        : t.playlists}
                    </h1>
                    <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
                      Build custom watch queues for offline viewing
                    </p>
                  </div>
                </div>
                <TactileButton
                  variant="primary"
                  size="sm"
                  onClick={() => setCreatePlaylistOpen(true)}
                >
                  <Plus className="w-4 h-4" />
                  {t.createPlaylist}
                </TactileButton>
              </div>

              {selectedPlaylistId ? (() => {
                const pl = playlists.find((p) => p.id === selectedPlaylistId);
                const plVideos = pl
                  ? pl.videoIds
                      .map((id) => visibleVideos.find((v) => v.id === id))
                      .filter((v): v is VideoItem => Boolean(v))
                  : [];
                return plVideos.length === 0 ? (
                  <div className="glass-card-3d rounded-3xl p-12 text-center">
                    <p className="text-sm text-[var(--app-text-muted)]">
                      This playlist is empty. Open any video menu and choose “Add to Playlist”.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <TactileButton
                      variant="primary"
                      size="sm"
                      onClick={() => handlePlayVideo(plVideos[0], plVideos)}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      Play All ({plVideos.length})
                    </TactileButton>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                      {plVideos.map((vid) => (
                        <VideoCard key={vid.id} video={vid} {...renderCardProps(plVideos)} />
                      ))}
                    </div>
                  </div>
                );
              })() : playlists.length === 0 ? (
                <div className="glass-card-3d rounded-3xl p-12 text-center">
                  <ListVideo className="w-10 h-10 mx-auto mb-3 opacity-60" style={{ color: 'var(--app-icon)' }} />
                  <p className="font-display font-semibold text-base text-[var(--app-text)] mb-1">
                    No playlists yet
                  </p>
                  <p className="text-sm text-[var(--app-text-muted)] mb-5">
                    Create a playlist to organize your imported local videos.
                  </p>
                  <TactileButton
                    variant="primary"
                    size="sm"
                    onClick={() => setCreatePlaylistOpen(true)}
                  >
                    <Plus className="w-4 h-4" />
                    {t.createPlaylist}
                  </TactileButton>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {playlists.map((pl) => (
                    <div
                      key={pl.id}
                      className="glass-card-3d glass-card-3d-hover rounded-3xl p-5 flex flex-col justify-between gap-4"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedPlaylistId(pl.id)}
                        className="text-left flex items-start gap-3.5 cursor-pointer"
                      >
                        <span className="w-12 h-12 rounded-2xl icon-cube-3d flex items-center justify-center shrink-0">
                          <ListVideo className="w-6 h-6 text-white" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-display font-bold text-base text-[var(--app-text)] truncate">
                            {pl.name}
                          </h3>
                          {pl.description && (
                            <p className="text-xs text-[var(--app-text-muted)] mt-0.5 line-clamp-2">
                              {pl.description}
                            </p>
                          )}
                          <p className="text-xs font-mono-tabular text-[var(--app-text-muted)] mt-2">
                            {pl.videoIds.length} {pl.videoIds.length === 1 ? 'video' : 'videos'}
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center justify-between pt-3 border-t border-[var(--app-border)]">
                        <button
                          type="button"
                          onClick={() => setSelectedPlaylistId(pl.id)}
                          className="text-xs font-semibold cursor-pointer hover:underline"
                          style={{ color: 'var(--app-icon)' }}
                        >
                          Open Playlist
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPlaylists((prev) => prev.filter((item) => item.id !== pl.id));
                            notify(`Deleted playlist “${pl.name}”`, 'info');
                          }}
                          aria-label={`Delete playlist ${pl.name}`}
                          className="text-rose-400 hover:text-rose-300 p-1.5 rounded-lg hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* PRIVATE VAULT */}
          {activeRoute === 'vault' && (
            <VaultScreen
              vaultPinHash={settings.vaultPinHash}
              unlocked={vaultUnlocked}
              onUnlock={() => setVaultUnlocked(true)}
              onLock={() => setVaultUnlocked(false)}
              onSetPinHash={(hash) => handleUpdateSettings({ vaultPinHash: hash })}
              privateVideos={privateVideos}
              onPlay={(v) => handlePlayVideo(v, privateVideos)}
              onToggleFavourite={handleToggleFavourite}
              onUnhide={handleToggleVault}
              onNotify={notify}
            />
          )}

          {/* RECENTLY DELETED */}
          {activeRoute === 'trash' && (
            <section className="space-y-6 animate-view-enter">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display font-bold text-2xl sm:text-3xl text-[var(--app-text)]">
                    {t.recentlyDeleted}
                  </h1>
                  <p className="text-sm text-[var(--app-text-muted)] mt-1">
                    Restore videos or permanently remove them to free space
                  </p>
                </div>
                {trashedVideos.length > 0 && (
                  <TactileButton
                    variant="danger"
                    size="sm"
                    onClick={() => setConfirmEmptyTrash(true)}
                  >
                    <Trash2 className="w-4 h-4" />
                    {t.emptyTrash}
                  </TactileButton>
                )}
              </div>

              {trashedVideos.length === 0 ? (
                <div className="glass-card-3d rounded-3xl p-12 text-center">
                  <p className="text-sm text-[var(--app-text-muted)]">
                    No recently deleted videos.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {trashedVideos.map((vid) => (
                    <VideoCard
                      key={vid.id}
                      video={vid}
                      isTrashView
                      onPlay={() => {}}
                      onToggleFavourite={() => {}}
                      onRestore={handleRestoreVideo}
                      onPermanentDelete={(v) => setDeleteTarget({ video: v, permanent: true })}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ONLINE SONGS */}
          {activeRoute === 'online' && (
            <OnlineVideosScreen
              initialCategory={onlineCategory}
              favouriteIds={onlineFavouriteIds}
              favourites={onlineFavourites}
              onPlayOnline={handlePlayOnlineVideo}
              onToggleFavourite={handleToggleOnlineFavourite}
              onDownloadOnline={(vid) => setDownloadTarget(vid)}
              onNotify={notify}
            />
          )}

          {/* SETTINGS */}
          {activeRoute === 'settings' && (
            <SettingsScreen
              settings={settings}
              t={t}
              onUpdateSettings={handleUpdateSettings}
              onClearCache={handleClearCache}
              onResetLibrary={handleResetLibrary}
              onOpenScanner={() => setScannerOpen(true)}
              videoCount={videos.filter((v) => !v.isDeleted).length}
              localVideoCount={videos.filter((v) => v.source === 'local' && !v.isDeleted).length}
            />
          )}
          </div>
        </main>
      </div>

      {/* Advanced 3D Video Player Overlay */}
      <VideoPlayerModal
        video={activeVideo}
        queue={playerQueue}
        settings={settings}
        onClose={() => setActiveVideo(null)}
        onSelectVideo={(vid) => handlePlayVideo(vid, playerQueue)}
        onProgress={handleProgress}
        onToggleFavourite={handleToggleFavourite}
        onUpdateEqualizer={handleUpdateEqualizer}
        onUpdateSubtitleStyle={handleUpdateSubtitleStyle}
        onUpdateSettings={handleUpdateSettings}
        onAddSubtitleTrack={handleAddSubtitleTrack}
        onAddAudioTrack={handleAddAudioTrack}
        onDownload={handleDownloadVideo}
        onNotify={notify}
      />

      {/* Fullscreen Online Video Player Overlay */}
      <OnlinePlayerModal
        video={activeOnlineVideo}
        queue={onlineQueue}
        isFavourite={activeOnlineVideo ? onlineFavouriteIds.has(activeOnlineVideo.id) : false}
        autoRotate={settings.autoRotate ?? true}
        onClose={() => setActiveOnlineVideo(null)}
        onSelectVideo={(vid) => handlePlayOnlineVideo(vid, onlineQueue)}
        onToggleFavourite={handleToggleOnlineFavourite}
        onDownload={(vid) => setDownloadTarget(vid)}
        onToggleAutoRotate={() =>
          handleUpdateSettings({ autoRotate: !(settings.autoRotate ?? true) })
        }
        onNotify={notify}
      />

      {/* Honest Download & Save to Personal File Modal for Online Songs */}
      <OnlineDownloadModal
        video={downloadTarget}
        isFavourite={downloadTarget ? onlineFavouriteIds.has(downloadTarget.id) : false}
        onClose={() => setDownloadTarget(null)}
        onToggleFavourite={handleToggleOnlineFavourite}
        onNotify={notify}
      />

      {/* Scanner / Permissions Modal */}
      <ScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onPickFiles={handlePickFiles}
        onScanDirectory={handleScanDirectory}
        onRescanSavedFolder={handleRescanSavedFolder}
        savedFolderName={settings.savedFolderName}
        scanning={scanning}
        scanStatusText={scanStatusText}
        supportsDirectoryPicker={supportsDirectoryPicker}
      />

      {/* Action Dialogs */}
      <RenameVideoDialog
        video={renameTarget}
        onClose={() => setRenameTarget(null)}
        onConfirm={handleRenameVideo}
      />

      {deleteTarget && (
        <ConfirmDeleteDialog
          title={deleteTarget.permanent ? 'Delete Permanently?' : 'Move to Recently Deleted?'}
          message={
            deleteTarget.permanent
              ? `“${deleteTarget.video.title}” will be removed permanently and cannot be restored.`
              : `“${deleteTarget.video.title}” will move to Recently Deleted where you can restore it anytime.`
          }
          confirmLabel={deleteTarget.permanent ? 'Delete Permanently' : 'Delete'}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => {
            if (deleteTarget.permanent) {
              handlePermanentDelete(deleteTarget.video);
            } else {
              handleSoftDelete(deleteTarget.video.id);
            }
          }}
        />
      )}

      {confirmEmptyTrash && (
        <ConfirmDeleteDialog
          title="Empty Trash?"
          message={`Permanently delete all ${trashedVideos.length} videos in Recently Deleted?`}
          confirmLabel="Empty Trash"
          onClose={() => setConfirmEmptyTrash(false)}
          onConfirm={handleEmptyTrash}
        />
      )}

      <CreatePlaylistDialog
        open={createPlaylistOpen}
        onClose={() => setCreatePlaylistOpen(false)}
        onCreate={handleCreatePlaylist}
      />

      <AddToPlaylistDialog
        video={addToPlaylistTarget}
        playlists={playlists}
        onClose={() => setAddToPlaylistTarget(null)}
        onToggleVideo={handleToggleVideoInPlaylist}
        onCreateNew={() => {
          setAddToPlaylistTarget(null);
          setCreatePlaylistOpen(true);
        }}
      />

      <VideoDetailsDialog
        video={detailsTarget}
        onClose={() => setDetailsTarget(null)}
        onNotify={notify}
      />

      <OfflineBanner />
      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
      />
    </div>
  );
}

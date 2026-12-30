export type VideoFormat =
  | 'MP4'
  | 'MKV'
  | 'AVI'
  | 'MOV'
  | 'FLV'
  | 'WMV'
  | 'WEBM'
  | '3GP'
  | 'MPEG';

export type ViewRoute =
  | 'home'
  | 'all'
  | 'folders'
  | 'favourites'
  | 'continue'
  | 'downloads'
  | 'history'
  | 'playlists'
  | 'vault'
  | 'trash'
  | 'online'
  | 'settings';

export type SortOption = 'recent' | 'title' | 'duration' | 'size' | 'dateAdded';

export type ColorMode = 'dark' | 'light' | 'auto';

export type LanguageCode = 'en' | 'hi' | 'es' | 'fr';

export type AspectRatioMode = 'fit' | 'fill' | 'stretch' | 'crop' | '16:9' | '4:3';

export type EqualizerPreset = 'flat' | 'bass' | 'cinema' | 'vocal' | 'treble' | 'night';

export interface SubtitleCue {
  start: number; // seconds
  end: number; // seconds
  text: string;
}

export interface SubtitleTrack {
  id: string;
  label: string;
  language: string;
  cues: SubtitleCue[];
}

export interface AudioTrackOption {
  id: string;
  label: string;
  language: string;
  channels: string;
  external?: boolean;
  blobKey?: string;
}

export type ShowcaseSceneType = 'ocean' | 'aurora' | 'orbital' | 'monsoon' | 'canyon' | 'pulse' | 'prism';

export interface VideoItem {
  id: string;
  title: string;
  fileName: string;
  format: VideoFormat;
  folder: string;
  duration: number; // seconds
  sizeBytes: number;
  resolution: string;
  fps: number;
  addedAt: number;
  lastPlayedAt?: number;
  lastPosition: number; // seconds
  playCount: number;
  isFavourite: boolean;
  isDownloaded: boolean;
  isPrivate: boolean;
  isDeleted: boolean;
  deletedAt?: number;
  source: 'showcase' | 'local';
  showcaseScene?: ShowcaseSceneType;
  thumbnailUrl?: string;
  accentColor?: string;
  description?: string;
  hasLocalBlob?: boolean;
  mimeType?: string;
  audioTracks: AudioTrackOption[];
  subtitleTracks: SubtitleTrack[];
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  videoIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface HistoryEntry {
  id: string;
  videoId: string;
  videoTitle: string;
  watchedAt: number;
  position: number;
  duration: number;
}

export interface ThemeTokens {
  appBg: string;
  appBgElevated: string;
  appSurface: string;
  appSurfaceSolid: string;
  appSurfaceHover: string;
  appBorder: string;
  appBorderStrong: string;
  appText: string;
  appTextMuted: string;
  appAccent: string;
  appAccentSoft: string;
  appBtnStart: string;
  appBtnEnd: string;
  appBtnShadow: string;
  appBtnGlow: string;
  appIcon: string;
  appMeshA: string;
  appMeshB: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  tagline: string;
  swatch: [string, string, string];
  dark: ThemeTokens;
  light: ThemeTokens;
}

export interface CustomThemeOverrides {
  enabled: boolean;
  background?: string;
  card?: string;
  button?: string;
  icon?: string;
  accent?: string;
}

export interface EqualizerSettings {
  enabled: boolean;
  preset: EqualizerPreset;
  bands: [number, number, number, number, number]; // dB -12 to +12
  audioBoost: number; // 1.0 to 2.0
}

export interface SubtitleStyle {
  size: number; // px (14-34)
  color: string;
  backgroundOpacity: number; // 0 to 0.9
}

export interface AppSettings {
  themeId: string;
  colorMode: ColorMode;
  customTheme: CustomThemeOverrides;
  language: LanguageCode;
  defaultSpeed: number;
  autoResume: boolean;
  autoPlayNext: boolean;
  autoRefreshOnStart: boolean;
  gestureControls: boolean;
  doubleTapSeconds: number;
  rememberBrightness: boolean;
  hardwareAcceleration: boolean;
  lowEndMode: boolean;
  cloudUploadBlocked: boolean;
  subtitleStyle: SubtitleStyle;
  equalizer: EqualizerSettings;
  vaultPinHash: string | null;
  lastScanAt?: number;
  savedFolderName?: string;
  autoRotate: boolean;
  defaultVideoLanguage: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  kind: 'info' | 'success' | 'warning' | 'error';
}

export type OnlineCategory = 'hindi' | 'bhojpuri' | 'punjabi' | 'haryanvi' | 'bhakti' | 'hits90s';

export interface OnlineVideoItem {
  id: string;
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  published: string;
  thumbnailUrl: string;
  category: OnlineCategory | 'search';
  sourceType: 'youtube' | 'itunes';
  previewUrl?: string;
  album?: string;
}

export interface OnlineContinuation {
  token: string;
  key: string;
  ver: string;
}

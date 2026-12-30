import type { LanguageCode } from '../types/player';

export const LANGUAGE_LABELS: Record<LanguageCode, string> = {
  en: 'English',
  hi: 'हिन्दी (Hindi)',
  es: 'Español',
  fr: 'Français',
};

export interface Translations {
  home: string;
  onlineSongs: string;
  allVideos: string;
  folders: string;
  favourites: string;
  continueWatching: string;
  downloads: string;
  history: string;
  playlists: string;
  privateVault: string;
  recentlyDeleted: string;
  settings: string;
  scanVideos: string;
  importFiles: string;
  searchPlaceholder: string;
  recentlyPlayed: string;
  resumeWatching: string;
  playNow: string;
  noVideosFound: string;
  sortBy: string;
  allFormats: string;
  clearHistory: string;
  createPlaylist: string;
  emptyTrash: string;
  themeStudio: string;
  colorMode: string;
  language: string;
  playbackSettings: string;
  privacySettings: string;
  storageManagement: string;
  clearCache: string;
  about: string;
  offlineReady: string;
}

export const TRANSLATIONS: Record<LanguageCode, Translations> = {
  en: {
    home: 'Home',
    onlineSongs: 'Online Songs',
    allVideos: 'All Videos',
    folders: 'Folders',
    favourites: 'Favourites',
    continueWatching: 'Continue Watching',
    downloads: 'Downloads',
    history: 'History',
    playlists: 'Playlists',
    privateVault: 'Private Vault',
    recentlyDeleted: 'Recently Deleted',
    settings: 'Settings',
    scanVideos: 'Scan Videos',
    importFiles: 'Import Files',
    searchPlaceholder: 'Search videos, folders, or formats...',
    recentlyPlayed: 'Recently Played',
    resumeWatching: 'Resume Watching',
    playNow: 'Play Now',
    noVideosFound: 'No matching videos found',
    sortBy: 'Sort',
    allFormats: 'All Formats',
    clearHistory: 'Clear History',
    createPlaylist: 'New Playlist',
    emptyTrash: 'Empty Trash',
    themeStudio: 'Theme Studio',
    colorMode: 'Appearance Mode',
    language: 'Language',
    playbackSettings: 'Playback Settings',
    privacySettings: 'Privacy & Permissions',
    storageManagement: 'Storage Management',
    clearCache: 'Clear Cache',
    about: 'About Siddhi Video Player',
    offlineReady: 'Offline playback active',
  },
  hi: {
    home: 'होम',
    onlineSongs: 'ऑनलाइन गाने',
    allVideos: 'सभी वीडियो',
    folders: 'फ़ोल्डर',
    favourites: 'पसंदीदा',
    continueWatching: 'देखना जारी रखें',
    downloads: 'डाउनलोड',
    history: 'इतिहास',
    playlists: 'प्लेलिस्ट',
    privateVault: 'निजी वॉल्ट',
    recentlyDeleted: 'हाल ही में हटाए गए',
    settings: 'सेटिंग्स',
    scanVideos: 'वीडियो स्कैन करें',
    importFiles: 'फ़ाइल जोड़ें',
    searchPlaceholder: 'वीडियो, फ़ोल्डर या फ़ॉर्मेट खोजें...',
    recentlyPlayed: 'हाल ही में चलाए गए',
    resumeWatching: 'जहाँ से छोड़ा वहाँ से चलाएँ',
    playNow: 'अभी चलाएँ',
    noVideosFound: 'कोई वीडियो नहीं मिला',
    sortBy: 'क्रम',
    allFormats: 'सभी फ़ॉर्मेट',
    clearHistory: 'इतिहास साफ़ करें',
    createPlaylist: 'नई प्लेलिस्ट',
    emptyTrash: 'ट्रैश खाली करें',
    themeStudio: 'थीम स्टूडियो',
    colorMode: 'दिखावट मोड',
    language: 'भाषा',
    playbackSettings: 'प्लेबैक सेटिंग्स',
    privacySettings: 'गोपनीयता और अनुमतियाँ',
    storageManagement: 'स्टोरेज प्रबंधन',
    clearCache: 'कैश साफ़ करें',
    about: 'सिद्धि वीडियो प्लेयर के बारे में',
    offlineReady: 'ऑफ़लाइन प्लेबैक सक्रिय',
  },
  es: {
    home: 'Inicio',
    onlineSongs: 'Canciones Online',
    allVideos: 'Todos',
    folders: 'Carpetas',
    favourites: 'Favoritos',
    continueWatching: 'Seguir Viendo',
    downloads: 'Descargas',
    history: 'Historial',
    playlists: 'Listas',
    privateVault: 'Bóveda Privada',
    recentlyDeleted: 'Eliminados',
    settings: 'Ajustes',
    scanVideos: 'Escanear Videos',
    importFiles: 'Importar Archivos',
    searchPlaceholder: 'Buscar videos, carpetas o formatos...',
    recentlyPlayed: 'Reproducidos Recientemente',
    resumeWatching: 'Reanudar',
    playNow: 'Reproducir',
    noVideosFound: 'No se encontraron videos',
    sortBy: 'Ordenar',
    allFormats: 'Todos los formatos',
    clearHistory: 'Limpiar Historial',
    createPlaylist: 'Nueva Lista',
    emptyTrash: 'Vaciar Papelera',
    themeStudio: 'Estudio de Temas',
    colorMode: 'Apariencia',
    language: 'Idioma',
    playbackSettings: 'Reproducción',
    privacySettings: 'Privacidad y Permisos',
    storageManagement: 'Almacenamiento',
    clearCache: 'Limpiar Caché',
    about: 'Acerca de Siddhi Video Player',
    offlineReady: 'Reproducción sin conexión',
  },
  fr: {
    home: 'Accueil',
    onlineSongs: 'Chansons Online',
    allVideos: 'Vidéos',
    folders: 'Dossiers',
    favourites: 'Favoris',
    continueWatching: 'Reprendre',
    downloads: 'Téléchargements',
    history: 'Historique',
    playlists: 'Playlists',
    privateVault: 'Coffre Privé',
    recentlyDeleted: 'Corbeille',
    settings: 'Paramètres',
    scanVideos: 'Scanner Vidéos',
    importFiles: 'Importer',
    searchPlaceholder: 'Rechercher vidéos, dossiers ou formats...',
    recentlyPlayed: 'Lus Récemment',
    resumeWatching: 'Reprendre la lecture',
    playNow: 'Lire',
    noVideosFound: 'Aucune vidéo trouvée',
    sortBy: 'Trier',
    allFormats: 'Tous formats',
    clearHistory: 'Effacer Historique',
    createPlaylist: 'Nouvelle Playlist',
    emptyTrash: 'Vider Corbeille',
    themeStudio: 'Studio de Thèmes',
    colorMode: 'Apparence',
    language: 'Langue',
    playbackSettings: 'Lecture',
    privacySettings: 'Confidentialité',
    storageManagement: 'Stockage',
    clearCache: 'Vider le Cache',
    about: 'À propos de Siddhi Video Player',
    offlineReady: 'Lecture hors ligne active',
  },
};

import {
  Home,
  Film,
  Folder,
  Heart,
  Clock,
  Download,
  History,
  ListVideo,
  Lock,
  Trash2,
  Settings,
  ScanLine,
  Play,
  Radio,
} from 'lucide-react';
import type { ViewRoute } from '../types/player';
import type { Translations } from '../data/i18n';
import { TactileButton } from './TactileButton';

interface SidebarAndNavProps {
  activeRoute: ViewRoute;
  onNavigate: (route: ViewRoute) => void;
  onOpenScanner: () => void;
  t: Translations;
  counts: {
    all: number;
    folders: number;
    favourites: number;
    continue: number;
    downloads: number;
    playlists: number;
    vault: number;
    trash: number;
  };
}

export function SidebarAndNav({
  activeRoute,
  onNavigate,
  onOpenScanner,
  t,
  counts,
}: SidebarAndNavProps) {
  const primaryNav: Array<{ id: ViewRoute; label: string; icon: typeof Home; count?: number }> = [
    { id: 'home', label: t.home, icon: Home },
    { id: 'online', label: t.onlineSongs, icon: Radio },
    { id: 'all', label: t.allVideos, icon: Film, count: counts.all },
    { id: 'folders', label: t.folders, icon: Folder, count: counts.folders },
    { id: 'continue', label: t.continueWatching, icon: Clock, count: counts.continue },
    { id: 'favourites', label: t.favourites, icon: Heart, count: counts.favourites },
    { id: 'downloads', label: t.downloads, icon: Download, count: counts.downloads },
    { id: 'playlists', label: t.playlists, icon: ListVideo, count: counts.playlists },
    { id: 'history', label: t.history, icon: History },
  ];

  const utilityNav: Array<{ id: ViewRoute; label: string; icon: typeof Lock; count?: number }> = [
    { id: 'vault', label: t.privateVault, icon: Lock, count: counts.vault },
    { id: 'trash', label: t.recentlyDeleted, icon: Trash2, count: counts.trash },
    { id: 'settings', label: t.settings, icon: Settings },
  ];

  const mobileTabs: Array<{ id: ViewRoute; label: string; icon: typeof Home }> = [
    { id: 'home', label: t.home, icon: Home },
    { id: 'online', label: t.onlineSongs, icon: Radio },
    { id: 'all', label: t.allVideos, icon: Film },
    { id: 'folders', label: t.folders, icon: Folder },
    { id: 'settings', label: t.settings, icon: Settings },
  ];

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-[var(--app-border)] px-4 py-5 sticky top-0 h-screen"
        style={{ backgroundColor: 'var(--app-bg-elevated)' }}
      >
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-3 px-2 mb-6 text-left cursor-pointer group"
        >
          <span className="w-10 h-10 rounded-xl icon-cube-3d flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
            <Play className="w-5 h-5 text-white fill-white ml-0.5" />
          </span>
          <span className="font-display font-bold text-lg tracking-tight text-[var(--app-text)] whitespace-nowrap">
            Siddhi Player
          </span>
        </button>

        <nav className="flex-1 flex flex-col gap-1" aria-label="Primary navigation">
          {primaryNav.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'btn-3d-primary'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-surface-hover)]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className="w-4 h-4 shrink-0"
                    style={active ? undefined : { color: 'var(--app-icon)' }}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`text-xs font-mono-tabular ${
                      active ? 'text-white/85' : 'text-[var(--app-text-muted)]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}

          <div className="my-3 border-t border-[var(--app-border)]" />

          {utilityNav.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'btn-3d-primary'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-surface-hover)]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className="w-4 h-4 shrink-0"
                    style={active ? undefined : { color: 'var(--app-icon)' }}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`text-xs font-mono-tabular ${
                      active ? 'text-white/85' : 'text-[var(--app-text-muted)]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-5 pt-4 border-t border-[var(--app-border)]">
          <TactileButton
            onClick={onOpenScanner}
            variant="secondary"
            className="w-full"
          >
            <ScanLine className="w-4 h-4" style={{ color: 'var(--app-icon)' }} />
            {t.scanVideos}
          </TactileButton>
        </div>
      </aside>

      {/* Mobile Bottom Navigation Bar (compact <= 64px to stay under 15% mobile height cap) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--app-border)] backdrop-blur-xl pb-safe"
        style={{ backgroundColor: 'var(--app-surface)' }}
      >
        <div className="grid grid-cols-5 items-center h-14 px-1">
          {mobileTabs.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className="flex flex-col items-center justify-center min-h-[44px] gap-0.5 cursor-pointer transition-transform active:scale-95"
              >
                <Icon
                  className="w-5 h-5"
                  style={{ color: active ? 'var(--app-accent)' : 'var(--app-text-muted)' }}
                />
                <span
                  className="text-[10px] font-medium truncate max-w-[66px]"
                  style={{ color: active ? 'var(--app-text)' : 'var(--app-text-muted)' }}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}

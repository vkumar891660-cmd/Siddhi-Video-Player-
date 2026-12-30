import { useEffect, useState } from 'react';
import {
  Palette,
  Sun,
  Moon,
  Monitor,
  Globe,
  Sliders,
  Shield,
  HardDrive,
  Trash2,
  Info,
  RotateCcw,
  Download,
  Check,
  Play,
} from 'lucide-react';
import type { AppSettings, ColorMode, LanguageCode } from '../types/player';
import { THEME_PRESETS } from '../data/themes';
import { LANGUAGE_LABELS, type Translations } from '../data/i18n';
import { formatBytes } from '../utils/formatters';
import { getStorageUsageEstimate } from '../utils/mediaDb';
import { TactileButton } from './TactileButton';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface SettingsScreenProps {
  settings: AppSettings;
  t: Translations;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onClearCache: () => void;
  onResetLibrary: () => void;
  onOpenScanner: () => void;
  videoCount: number;
  localVideoCount: number;
}

export function SettingsScreen({
  settings,
  t,
  onUpdateSettings,
  onClearCache,
  onResetLibrary,
  onOpenScanner,
  videoCount,
  localVideoCount,
}: SettingsScreenProps) {
  const [storage, setStorage] = useState<{ usage: number; quota: number }>({ usage: 0, quota: 0 });
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    getStorageUsageEstimate().then(setStorage);
  }, [localVideoCount]);

  const usagePct =
    storage.quota > 0 ? Math.min(100, Math.max(1, (storage.usage / storage.quota) * 100)) : 2;

  return (
    <div className="space-y-8 max-w-5xl animate-view-enter pb-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[var(--app-text)]">
            {t.settings}
          </h1>
          <p className="text-sm text-[var(--app-text-muted)] mt-1">
            Personalize all 12 themes, playback behavior, language, privacy, and local storage.
          </p>
        </div>

        {!isInstalled && isInstallable && (
          <TactileButton variant="primary" size="sm" onClick={install}>
            <Download className="w-4 h-4" />
            Install App
          </TactileButton>
        )}
        {!isInstalled && !isInstallable && isIOS && (
          <TactileButton variant="secondary" size="sm" onClick={() => setShowIOSGuide(true)}>
            <Download className="w-4 h-4" />
            Install on iOS
          </TactileButton>
        )}
      </div>

      {/* 1. Theme Studio (12 Themes + Light/Dark/Auto + Custom Colors) */}
      <section className="glass-card-3d rounded-3xl p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl icon-cube-3d flex items-center justify-center shrink-0">
              <Palette className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[var(--app-text)]">
                {t.themeStudio}
              </h2>
              <p className="text-xs text-[var(--app-text-muted)]">
                12 curated themes plus custom background, card, button, icon, and accent colors
              </p>
            </div>
          </div>

          {/* Light / Dark / Auto Mode Switch */}
          <div className="flex items-center gap-1 p-1 rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)]">
            {(
              [
                { id: 'dark', label: 'Dark', icon: Moon },
                { id: 'light', label: 'Light', icon: Sun },
                { id: 'auto', label: 'Auto', icon: Monitor },
              ] as Array<{ id: ColorMode; label: string; icon: typeof Moon }>
            ).map((mode) => {
              const Icon = mode.icon;
              const active = settings.colorMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onUpdateSettings({ colorMode: mode.id })}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                    active
                      ? 'btn-3d-primary'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {mode.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 12 Themes Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {THEME_PRESETS.map((theme) => {
            const active = settings.themeId === theme.id && !settings.customTheme.enabled;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    themeId: theme.id,
                    customTheme: { ...settings.customTheme, enabled: false },
                  })
                }
                className={`relative rounded-2xl p-3 text-left border transition-all cursor-pointer active:scale-[0.98] ${
                  active
                    ? 'border-[var(--app-accent)] ring-2 ring-[var(--app-accent)]/40 bg-[var(--app-surface-hover)]'
                    : 'border-[var(--app-border)] bg-[var(--app-bg)]/50 hover:border-[var(--app-border-strong)]'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-2.5">
                  {theme.swatch.map((hex, i) => (
                    <span
                      key={i}
                      className="h-5 flex-1 rounded-lg border border-white/15 shadow-inner"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <p className="font-display font-semibold text-xs text-[var(--app-text)] truncate">
                  {theme.name}
                </p>
                <p className="text-[11px] text-[var(--app-text-muted)] truncate">{theme.tagline}</p>
                {active && (
                  <span className="absolute top-2 right-2 w-5 h-5 rounded-full btn-3d-primary flex items-center justify-center">
                    <Check className="w-3 h-3 text-white" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Custom Color Overrides */}
        <div className="pt-4 border-t border-[var(--app-border)]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-display font-semibold text-sm text-[var(--app-text)]">
                Custom Color Overrides
              </h3>
              <p className="text-xs text-[var(--app-text-muted)]">
                Fine-tune individual surface colors directly
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    customTheme: { ...settings.customTheme, enabled: !settings.customTheme.enabled },
                  })
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  settings.customTheme.enabled ? 'btn-3d-primary' : 'btn-3d-secondary'
                }`}
              >
                {settings.customTheme.enabled ? 'Custom Active' : 'Enable Custom'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    customTheme: {
                      enabled: false,
                      background: undefined,
                      card: undefined,
                      button: undefined,
                      icon: undefined,
                      accent: undefined,
                    },
                  })
                }
                className="px-3 py-1.5 rounded-xl text-xs font-medium text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-surface-hover)] flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {(
              [
                ['background', 'Background', '#050a18'],
                ['card', 'Card', '#0e1b3d'],
                ['button', 'Buttons', '#1e90ff'],
                ['icon', 'Icons', '#62c4ff'],
                ['accent', 'Accent', '#0ea5e9'],
              ] as const
            ).map(([key, label, fallback]) => (
              <label
                key={key}
                className="flex items-center gap-2.5 p-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)]/50 cursor-pointer hover:border-[var(--app-border-strong)]"
              >
                <input
                  type="color"
                  value={settings.customTheme[key] ?? fallback}
                  onChange={(e) =>
                    onUpdateSettings({
                      customTheme: {
                        ...settings.customTheme,
                        enabled: true,
                        [key]: e.target.value,
                      },
                    })
                  }
                  className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                />
                <div className="min-w-0">
                  <span className="block text-xs font-semibold text-[var(--app-text)]">{label}</span>
                  <span className="block text-[10px] font-mono-tabular text-[var(--app-text-muted)] truncate">
                    {settings.customTheme[key] ?? 'Theme'}
                  </span>
                </div>
              </label>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Language & Playback Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="glass-card-3d rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl icon-cube-3d flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[var(--app-text)]">
                {t.language}
              </h2>
              <p className="text-xs text-[var(--app-text-muted)]">Select interface language</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {(Object.keys(LANGUAGE_LABELS) as LanguageCode[]).map((code) => {
              const active = settings.language === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => onUpdateSettings({ language: code })}
                  className={`px-3.5 py-2.5 rounded-xl text-sm font-semibold border cursor-pointer text-left flex items-center justify-between ${
                    active
                      ? 'btn-3d-primary'
                      : 'border-[var(--app-border)] bg-[var(--app-bg)]/50 text-[var(--app-text)] hover:border-[var(--app-border-strong)]'
                  }`}
                >
                  <span>{LANGUAGE_LABELS[code]}</span>
                  {active && <Check className="w-4 h-4" />}
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-[var(--app-border)] flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[var(--app-text)]">Preferred video language</p>
              <p className="text-xs text-[var(--app-text-muted)]">Auto-select audio &amp; subtitle track</p>
            </div>
            <select
              value={settings.defaultVideoLanguage ?? 'auto'}
              onChange={(e) => onUpdateSettings({ defaultVideoLanguage: e.target.value })}
              className="rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-1.5 text-xs font-medium text-[var(--app-text)]"
            >
              <option value="auto">Auto (Default)</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="en">English</option>
              <option value="ta">Tamil (தமிழ்)</option>
              <option value="te">Telugu (తెలుగు)</option>
              <option value="bn">Bengali (বাংলা)</option>
              <option value="mr">Marathi (मराठी)</option>
              <option value="pa">Punjabi (ਪੰਜਾਬੀ)</option>
              <option value="es">Spanish (Español)</option>
              <option value="fr">French (Français)</option>
            </select>
          </div>
        </section>

        <section className="glass-card-3d rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl icon-cube-3d flex items-center justify-center shrink-0">
              <Sliders className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[var(--app-text)]">
                {t.playbackSettings}
              </h2>
              <p className="text-xs text-[var(--app-text-muted)]">Engine speed, gestures &amp; resume</p>
            </div>
          </div>

          <div className="divide-y divide-[var(--app-border)]">
            {[
              {
                label: 'Remember & auto-resume playback position',
                checked: settings.autoResume,
                onChange: (v: boolean) => onUpdateSettings({ autoResume: v }),
              },
              {
                label: 'Auto-play next video in queue',
                checked: settings.autoPlayNext,
                onChange: (v: boolean) => onUpdateSettings({ autoPlayNext: v }),
              },
              {
                label: 'Auto-rotate player with screen orientation',
                checked: settings.autoRotate ?? true,
                onChange: (v: boolean) => onUpdateSettings({ autoRotate: v }),
              },
              {
                label: 'Touch gesture controls (swipe & double-tap)',
                checked: settings.gestureControls,
                onChange: (v: boolean) => onUpdateSettings({ gestureControls: v }),
              },
              {
                label: 'Performance mode (reduced motion for low-end devices)',
                checked: settings.lowEndMode,
                onChange: (v: boolean) => onUpdateSettings({ lowEndMode: v }),
              },
            ].map((row) => (
              <label key={row.label} className="flex items-center justify-between gap-4 py-3 cursor-pointer">
                <span className="text-sm text-[var(--app-text)]">{row.label}</span>
                <input
                  type="checkbox"
                  checked={row.checked}
                  onChange={(e) => row.onChange(e.target.checked)}
                  className="w-5 h-5 accent-[var(--app-accent)] cursor-pointer shrink-0"
                />
              </label>
            ))}

            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-sm text-[var(--app-text)]">Double-tap seek interval</span>
              <select
                value={settings.doubleTapSeconds}
                onChange={(e) => onUpdateSettings({ doubleTapSeconds: Number(e.target.value) })}
                className="rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-1.5 text-xs font-mono-tabular text-[var(--app-text)]"
              >
                <option value={5}>5 sec</option>
                <option value={10}>10 sec</option>
                <option value={15}>15 sec</option>
                <option value={30}>30 sec</option>
              </select>
            </div>
          </div>
        </section>
      </div>

      {/* 3. Privacy & Storage Management */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="glass-card-3d rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl icon-cube-3d flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[var(--app-text)]">
                {t.privacySettings}
              </h2>
              <p className="text-xs text-[var(--app-text-muted)]">Zero cloud upload guarantee</p>
            </div>
          </div>

          <label className="flex items-center justify-between gap-4 py-2 cursor-pointer">
            <span className="text-sm text-[var(--app-text)]">
              Block all cloud uploads of private videos
            </span>
            <input
              type="checkbox"
              checked={settings.cloudUploadBlocked}
              onChange={(e) => onUpdateSettings({ cloudUploadBlocked: e.target.checked })}
              className="w-5 h-5 accent-[var(--app-accent)] cursor-pointer"
            />
          </label>

          <p className="text-xs text-[var(--app-text-muted)] leading-relaxed">
            Imported files stay strictly inside local device storage (IndexedDB). Playback, seeking, equalizer audio processing, subtitles, and your Private Vault PIN operate 100% offline.
          </p>

          <TactileButton variant="secondary" size="sm" onClick={onOpenScanner}>
            Manage Media Folder Permissions
          </TactileButton>
        </section>

        <section className="glass-card-3d rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl icon-cube-3d flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[var(--app-text)]">
                {t.storageManagement}
              </h2>
              <p className="text-xs text-[var(--app-text-muted)] font-mono-tabular">
                {videoCount} total videos · {localVideoCount} imported locally
              </p>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs text-[var(--app-text-muted)] mb-1.5 font-mono-tabular">
              <span>Cached: {formatBytes(storage.usage)}</span>
              <span>Quota: {storage.quota > 0 ? formatBytes(storage.quota) : 'Dynamic'}</span>
            </div>
            <div className="h-2.5 rounded-full bg-[var(--app-bg)] border border-[var(--app-border)] overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${usagePct}%`,
                  background: 'linear-gradient(90deg, var(--app-btn-start), var(--app-accent))',
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <TactileButton variant="secondary" size="sm" onClick={onClearCache}>
              <Trash2 className="w-4 h-4" />
              {t.clearCache}
            </TactileButton>
            <TactileButton variant="secondary" size="sm" onClick={onResetLibrary}>
              <RotateCcw className="w-4 h-4" />
              Restore Defaults
            </TactileButton>
          </div>
        </section>
      </div>

      {/* 4. About Siddhi Video Player */}
      <section className="glass-card-3d rounded-3xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl icon-cube-3d flex items-center justify-center shrink-0">
            <Play className="w-6 h-6 text-white fill-white ml-0.5" />
          </div>
          <div>
            <h2 className="font-display font-bold text-lg text-[var(--app-text)]">
              {t.about}
            </h2>
            <p className="text-xs text-[var(--app-text-muted)] font-mono-tabular mt-0.5">
              Release 1.0 · Offline-Ready PWA · Multi-Format Cinema Engine
            </p>
            <p className="text-xs text-[var(--app-text-muted)] mt-2 max-w-xl leading-relaxed">
              Crafted for smooth offline video playback across Android phones, tablets, and laptops with 12 glassmorphic themes, tactile 3D controls, Web Audio 5-band equalization, gesture seeking, custom subtitles, playlists, and a PIN-protected private vault.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-[var(--app-text-muted)] shrink-0">
          <Info className="w-4 h-4" style={{ color: 'var(--app-icon)' }} />
          <span>100% Local Privacy</span>
        </div>
      </section>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div
            className="w-full max-w-sm rounded-3xl glass-card-3d p-6 shadow-2xl"
            style={{ backgroundColor: 'var(--app-surface-solid)' }}
          >
            <h3 className="font-display font-bold text-lg text-[var(--app-text)] mb-2">
              Install on iPhone / iPad
            </h3>
            <p className="text-sm text-[var(--app-text-muted)] leading-relaxed mb-5">
              1. Tap the <strong className="text-[var(--app-text)]">Share</strong> button in Safari.
              <br />
              2. Scroll down and select <strong className="text-[var(--app-text)]">Add to Home Screen</strong>.
            </p>
            <TactileButton variant="primary" className="w-full" onClick={() => setShowIOSGuide(false)}>
              Got it
            </TactileButton>
          </div>
        </div>
      )}
    </div>
  );
}

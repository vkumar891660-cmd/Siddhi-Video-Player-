import { useState } from 'react';
import { Lock, Unlock, ShieldCheck, KeyRound } from 'lucide-react';
import type { VideoItem } from '../types/player';
import { hashPin } from '../utils/formatters';
import { TactileButton } from './TactileButton';
import { VideoCard } from './VideoCard';

interface VaultScreenProps {
  vaultPinHash: string | null;
  unlocked: boolean;
  onUnlock: () => void;
  onLock: () => void;
  onSetPinHash: (hash: string) => void;
  privateVideos: VideoItem[];
  onPlay: (video: VideoItem) => void;
  onToggleFavourite: (id: string) => void;
  onUnhide: (id: string) => void;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

export function VaultScreen({
  vaultPinHash,
  unlocked,
  onUnlock,
  onLock,
  onSetPinHash,
  privateVideos,
  onPlay,
  onToggleFavourite,
  onUnhide,
  onNotify,
}: VaultScreenProps) {
  const [pinInput, setPinInput] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');
  const [changingPin, setChangingPin] = useState(false);

  const handleSetNewPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^\d{4,8}$/.test(pinInput)) {
      setError('Enter a 4 to 8 digit numeric password.');
      return;
    }
    if (pinInput !== confirmPin) {
      setError('PIN entries do not match.');
      return;
    }
    const hashed = await hashPin(pinInput);
    onSetPinHash(hashed);
    setPinInput('');
    setConfirmPin('');
    setChangingPin(false);
    onUnlock();
    onNotify('Private Vault password saved securely on this device', 'success');
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const hashed = await hashPin(pinInput);
    if (hashed === vaultPinHash) {
      setPinInput('');
      onUnlock();
    } else {
      setError('Incorrect vault password. Try again.');
    }
  };

  if (!vaultPinHash || changingPin) {
    return (
      <section className="max-w-md mx-auto py-8 animate-view-enter">
        <div className="glass-card-3d rounded-3xl p-7 text-center">
          <div className="w-14 h-14 rounded-2xl icon-cube-3d flex items-center justify-center mx-auto mb-4">
            <KeyRound className="w-7 h-7 text-white" />
          </div>
          <h2 className="font-display font-bold text-2xl text-[var(--app-text)] mb-2">
            {vaultPinHash ? 'Change Vault Password' : 'Protect Private Folders'}
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mb-6">
            Create a 4–8 digit PIN to lock private videos locally. Your PIN is hashed on-device and never leaves your browser.
          </p>

          <form onSubmit={handleSetNewPin} className="space-y-3 text-left">
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="Enter new PIN (4–8 digits)"
              className="w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] px-4 py-3 text-sm font-mono-tabular text-center tracking-[0.4em] text-[var(--app-text)]"
            />
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Confirm PIN"
              className="w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] px-4 py-3 text-sm font-mono-tabular text-center tracking-[0.4em] text-[var(--app-text)]"
            />
            {error && <p className="text-xs text-rose-400 text-center">{error}</p>}
            <div className="flex gap-2 pt-2">
              {changingPin && (
                <TactileButton
                  variant="secondary"
                  className="flex-1"
                  onClick={() => {
                    setChangingPin(false);
                    setError('');
                    setPinInput('');
                    setConfirmPin('');
                  }}
                >
                  Cancel
                </TactileButton>
              )}
              <TactileButton type="submit" variant="primary" className="flex-1">
                <ShieldCheck className="w-4 h-4" />
                Save Vault PIN
              </TactileButton>
            </div>
          </form>
        </div>
      </section>
    );
  }

  if (!unlocked) {
    return (
      <section className="max-w-md mx-auto py-8 animate-view-enter">
        <div className="glass-card-3d rounded-3xl p-7 text-center">
          <div className="w-14 h-14 rounded-2xl icon-cube-3d flex items-center justify-center mx-auto mb-4">
            <Lock className="w-7 h-7 text-white" />
          </div>
          <h2 className="font-display font-bold text-2xl text-[var(--app-text)] mb-2">
            Private Vault Locked
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mb-6">
            Enter your password to view {privateVideos.length} hidden{' '}
            {privateVideos.length === 1 ? 'video' : 'videos'}.
          </p>

          <form onSubmit={handleVerifyPin} className="space-y-3">
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              className="w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] px-4 py-3 text-lg font-mono-tabular text-center tracking-[0.5em] text-[var(--app-text)]"
              autoFocus
            />
            {error && <p className="text-xs text-rose-400">{error}</p>}
            <TactileButton type="submit" variant="primary" className="w-full">
              <Unlock className="w-4 h-4" />
              Unlock Vault
            </TactileButton>
          </form>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6 animate-view-enter">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-[var(--app-text)]">Private Vault</h2>
          <p className="text-sm text-[var(--app-text-muted)]">
            {privateVideos.length} hidden local {privateVideos.length === 1 ? 'video' : 'videos'} protected by PIN
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <TactileButton variant="secondary" size="sm" onClick={() => setChangingPin(true)}>
            <KeyRound className="w-4 h-4" />
            Change PIN
          </TactileButton>
          <TactileButton variant="primary" size="sm" onClick={onLock}>
            <Lock className="w-4 h-4" />
            Lock Now
          </TactileButton>
        </div>
      </div>

      {privateVideos.length === 0 ? (
        <div className="glass-card-3d rounded-3xl p-10 text-center">
          <Lock className="w-10 h-10 mx-auto mb-3 opacity-60" style={{ color: 'var(--app-icon)' }} />
          <h3 className="font-display font-semibold text-base text-[var(--app-text)] mb-1">
            Your private vault is empty
          </h3>
          <p className="text-sm text-[var(--app-text-muted)] max-w-md mx-auto">
            Open any video menu and choose “Hide in Vault” to move it safely behind your PIN.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {privateVideos.map((vid) => (
            <VideoCard
              key={vid.id}
              video={vid}
              onPlay={onPlay}
              onToggleFavourite={onToggleFavourite}
              onToggleVault={onUnhide}
            />
          ))}
        </div>
      )}
    </section>
  );
}

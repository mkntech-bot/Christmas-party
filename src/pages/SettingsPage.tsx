import { useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  LogIn,
  LogOut,
  Music2,
  Snowflake,
  UserCircle2,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { usePlayerProgress } from '../contexts/PlayerProgressContext.tsx';
import { PlayerAvatarBadge } from '../components/PlayerAvatarBadge.tsx';
import { FIREBASE_PROJECT_INFO } from '../lib/firebase.ts';
import { sfx } from '../games/sfx.ts';

interface SettingsPageProps {
  snowEnabled: boolean;
  onToggleSnow: () => void;
  muted: boolean;
  onToggleMute: () => void;
  musicOn: boolean;
  onToggleMusic: () => void;
}

export function SettingsPage({
  snowEnabled,
  onToggleSnow,
  muted,
  onToggleMute,
  musicOn,
  onToggleMusic,
}: SettingsPageProps) {
  const { user, profile, authReady, profileError, openAuthModal, signOutUser } = useAuth();
  const { lastSyncError, clearSyncError } = usePlayerProgress();
  const [signingOut, setSigningOut] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);

  const handleSignOut = async () => {
    setSigningOut(true);
    setAccountError(null);
    try {
      await signOutUser();
      sfx.back();
    } catch (err) {
      setAccountError(
        err instanceof Error ? err.message : 'Unable to sign out right now. Please try again.'
      );
      sfx.error();
    } finally {
      setSigningOut(false);
    }
  };

  const setupLinks = [
    { label: 'Overview', url: FIREBASE_PROJECT_INFO.consoleUrl },
    { label: 'Auth Sign-In', url: FIREBASE_PROJECT_INFO.authConsoleUrl },
    { label: 'Realtime DB', url: FIREBASE_PROJECT_INFO.rtdbConsoleUrl },
    { label: 'Messaging', url: FIREBASE_PROJECT_INFO.messagingConsoleUrl },
    { label: 'Functions', url: FIREBASE_PROJECT_INFO.functionsConsoleUrl },
  ];

  return (
    <div className="relative z-10 max-w-3xl mx-auto px-4 sm:px-8 pt-[88px] pb-14 space-y-6 screen-enter">
      <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#FFD859] title-logo-bottom">
        Settings
      </h1>

      {/* Account Settings Section (uses existing Firebase AuthContext) */}
      <section className="game-shell-card rounded-[28px] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-bold text-[#FFD859] game-crest-heading">
            Account
          </h2>
          {user && (
            <span className="px-2.5 py-1 rounded-lg bg-[#0f3d2a] border border-[#5CE4A7]/50 text-[10px] font-black uppercase tracking-wider text-[#8CF5C4]">
              Signed In
            </span>
          )}
        </div>

        {(accountError || profileError || lastSyncError) && (
          <div className="p-3.5 rounded-2xl bg-[#4E161A]/90 border-2 border-[#FF7B7F]/60 flex items-start justify-between gap-3 text-xs font-bold text-[#FFD5D6]">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#FF8C90]" />
              <span>{accountError || profileError || lastSyncError}</span>
            </div>
            {(accountError || lastSyncError) && (
              <button
                type="button"
                onClick={() => {
                  setAccountError(null);
                  clearSyncError();
                }}
                className="text-white underline font-black uppercase tracking-wider whitespace-nowrap text-[10px]"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {!authReady ? (
          <div className="game-slot-card rounded-2xl px-5 py-4 text-xs font-bold text-[#A9BCD9]">
            Checking account session…
          </div>
        ) : user ? (
          <div className="game-slot-card rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <PlayerAvatarBadge
                name={profile?.displayName || user.displayName || 'Player'}
                avatarKey={profile?.avatarKey}
                size="md"
              />
              <div className="min-w-0">
                <p className="text-base font-black text-[#FFF8E8] truncate">
                  {profile?.displayName || user.displayName || 'Holiday Player'}
                </p>
                <p className="text-xs font-mono text-[#A9BCD9] truncate">
                  {user.email || 'Signed-in account'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={signingOut}
              onClick={handleSignOut}
              className="game-btn-slate px-5 py-2.5 rounded-xl inline-flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#FFE2E3] hover:border-[#FF7B7F] disabled:opacity-50"
            >
              <LogOut className="w-4 h-4" />
              {signingOut ? 'Signing Out…' : 'Sign Out'}
            </button>
          </div>
        ) : (
          <div className="game-slot-card rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-b from-[#45B8FF] to-[#1369CC] border-2 border-[#D9F3FF] shadow-[0_3px_0_#0B356B] flex items-center justify-center shrink-0">
                <UserCircle2 className="w-6 h-6 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-black uppercase tracking-wider text-[#FFF8E8]">
                  Guest Mode
                </p>
                <p className="text-xs text-[#A9BCD9]">
                  Sign in to sync coins, heroes, shields, and join live multiplayer rooms.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  openAuthModal('signin');
                }}
                className="game-btn-gold px-5 py-2.5 rounded-xl border-2 border-[#FFF4C4] inline-flex items-center gap-2 text-xs font-black uppercase tracking-wider"
              >
                <LogIn className="w-4 h-4" />
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  openAuthModal('signup');
                }}
                className="game-btn-blue px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-white"
              >
                Create Account
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Glossy Game Toggles */}
      <div className="game-shell-card rounded-[28px] p-5 sm:p-6 space-y-3.5">
        <div className="game-slot-card rounded-2xl px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-b from-[#49c2ff] to-[#1162bd] border-2 border-[#D9F3FF] shadow-[0_3px_0_#09356E] flex items-center justify-center shrink-0">
              <Snowflake className="w-5 h-5 text-white" />
            </div>
            <h2 className="text-base font-black uppercase tracking-wider text-[#FFF8E8]">
              Snowfall
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              sfx.click();
              onToggleSnow();
            }}
            className={
              snowEnabled
                ? 'game-btn-evergreen px-6 py-2.5 rounded-xl border-2 border-[#9BF5CB] text-xs font-black uppercase tracking-wider text-white party-stroke-text'
                : 'game-btn-slate px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-[#A9BCD9]'
            }
          >
            {snowEnabled ? 'On' : 'Off'}
          </button>
        </div>

        <div className="game-slot-card rounded-2xl px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-b from-[#ff6368] to-[#b51f25] border-2 border-[#FFD2B8] shadow-[0_3px_0_#6B1115] flex items-center justify-center shrink-0">
              <Volume2 className="w-5 h-5 text-white" />
            </div>
            <h2 className="text-base font-black uppercase tracking-wider text-[#FFF8E8]">
              Sound Effects
            </h2>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            className={
              !muted
                ? 'game-btn-evergreen px-6 py-2.5 rounded-xl border-2 border-[#9BF5CB] text-xs font-black uppercase tracking-wider text-white party-stroke-text'
                : 'game-btn-slate px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-[#A9BCD9]'
            }
          >
            {!muted ? 'On' : 'Off'}
          </button>
        </div>

        <div className="game-slot-card rounded-2xl px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-b from-[#FFDD68] to-[#C97E08] border-2 border-[#FFF4C4] shadow-[0_3px_0_#6B3A04] flex items-center justify-center shrink-0">
              <Music2 className="w-5 h-5 text-[#4A2500]" />
            </div>
            <h2 className="text-base font-black uppercase tracking-wider text-[#FFF8E8]">
              Music Box
            </h2>
          </div>
          <button
            type="button"
            onClick={onToggleMusic}
            className={
              musicOn
                ? 'game-btn-gold px-6 py-2.5 rounded-xl border-2 border-[#FFF4C4] text-xs font-black uppercase tracking-wider'
                : 'game-btn-slate px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-[#A9BCD9]'
            }
          >
            {musicOn ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      {/* Compact Firebase Service Console Tiles */}
      <section className="game-shell-card rounded-[28px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-bold text-[#FFD859] game-crest-heading">
            Services
          </h2>
          <span className="px-2.5 py-1 rounded-lg bg-[#091529] border border-white/10 text-[11px] font-mono text-[#A9BCD9]">
            {FIREBASE_PROJECT_INFO.projectId}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {setupLinks.map((item) => (
            <a
              key={item.label}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="game-slot-card rounded-xl px-4 py-3 flex items-center justify-between gap-2 text-xs font-black uppercase tracking-wider text-[#FFF8E8] hover:text-[#FFD859]"
            >
              <span className="truncate">{item.label}</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#FFD859] shrink-0" />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}

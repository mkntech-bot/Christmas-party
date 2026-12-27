import { useState, useEffect, type FormEvent } from 'react';
import {
  Coins,
  LogOut,
  Settings,
  CheckCircle2,
  AlertCircle,
  MailCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { updatePlayerProfile, resendVerificationEmail } from '../lib/firebase.ts';
import { PlayerAvatarBadge } from '../components/PlayerAvatarBadge.tsx';
import { sfx } from '../games/sfx.ts';
import type { AppRoute } from '../components/TopBar.tsx';

interface ProfilePageProps {
  onNavigate: (next: AppRoute) => void;
}

const AVATAR_CRESTS = [
  { key: 'pine-crest', label: 'Alpine Pine' },
  { key: 'crimson-star', label: 'Crimson Star' },
  { key: 'gold-bell', label: 'Holiday Gold' },
  { key: 'night-aurora', label: 'Midnight Navy' },
];

export function ProfilePage({ onNavigate }: ProfilePageProps) {
  const { user, profile, refreshProfile, signOutUser, openAuthModal } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.displayName || user?.displayName || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [avatarKey, setAvatarKey] = useState(profile?.avatarKey || 'pine-crest');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [sendingVerify, setSendingVerify] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || user?.displayName || '');
      setBio(profile.bio || '');
      setAvatarKey(profile.avatarKey || 'pine-crest');
    }
  }, [profile, user?.displayName]);

  if (!user) {
    return (
      <div className="relative z-10 max-w-lg mx-auto px-5 pt-[110px] pb-16 screen-enter">
        <div className="game-shell-card rounded-[28px] p-10 text-center">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#FFD859] title-logo-bottom mb-6">
            Player Card
          </h1>
          <button
            type="button"
            onClick={() => openAuthModal('signin')}
            className="game-btn-gold px-8 py-3.5 rounded-2xl border-2 border-[#FFF4C4] text-sm font-black uppercase tracking-[0.08em]"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      if (displayName.trim().length < 2) {
        setFeedback({ type: 'err', text: 'Display name must be at least 2 characters.' });
        return;
      }
      await updatePlayerProfile(user.uid, { displayName, bio, avatarKey });
      await refreshProfile();
      sfx.coin();
      setFeedback({ type: 'ok', text: 'Saved!' });
    } catch {
      sfx.error();
      setFeedback({
        type: 'err',
        text: 'Could not save profile changes. Please verify your email or retry.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResend = async () => {
    setSendingVerify(true);
    setFeedback(null);
    try {
      await resendVerificationEmail();
      setFeedback({ type: 'ok', text: 'Verification email sent.' });
    } catch {
      setFeedback({ type: 'err', text: 'Unable to send verification email right now.' });
    } finally {
      setSendingVerify(false);
    }
  };

  return (
    <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-8 pt-[88px] pb-14 space-y-6 screen-enter">
      {/* Player Crest Header */}
      <div className="game-shell-card rounded-[28px] p-5 sm:p-7 flex flex-wrap items-center justify-between gap-5">
        <div className="flex items-center gap-4 sm:gap-5 min-w-0">
          <PlayerAvatarBadge
            name={displayName || user.displayName || 'Player'}
            avatarKey={avatarKey}
            size="xl"
          />
          <div className="min-w-0">
            <span className="inline-block px-2.5 py-0.5 rounded-lg bg-[#FFD859]/20 border border-[#FFD859]/45 text-[10px] font-black uppercase tracking-[0.16em] text-[#FFD859] mb-1">
              Lv {profile?.level ?? 1}
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#FFF8E8] game-crest-heading truncate">
              {profile?.displayName || user.displayName || 'Player'}
            </h1>
            <p className="text-xs font-mono font-bold text-[#A9BCD9] tabular-nums mt-0.5">
              @{profile?.username || 'player'} · {profile?.xp ?? 0} XP
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate({ page: 'settings' })}
            className="game-btn-slate inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-[#FFF8E8]"
          >
            <Settings className="w-3.5 h-3.5 text-[#FFD859]" />
            Settings
          </button>
          <button
            type="button"
            onClick={async () => {
              await signOutUser();
              onNavigate({ page: 'home' });
            }}
            className="game-btn-slate inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-[#FFD5D6] hover:border-[#FF7B7F]"
          >
            <LogOut className="w-3.5 h-3.5" />
            Exit
          </button>
        </div>
      </div>

      {!user.emailVerified && (
        <div className="rounded-2xl bg-[#3B2B0C]/90 border-2 border-[#FFD859]/60 shadow-[0_5px_0_rgba(4,9,20,0.85)] px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-xs font-black uppercase tracking-wider text-[#FFF2CC]">
            <MailCheck className="w-5 h-5 text-[#FFD859] shrink-0" />
            <span>Verify Email</span>
          </div>
          <button
            type="button"
            disabled={sendingVerify}
            onClick={handleResend}
            className="game-btn-gold px-4 py-2 rounded-xl border-2 border-[#FFF4C4] text-xs font-black uppercase tracking-wider disabled:opacity-60 whitespace-nowrap"
          >
            {sendingVerify ? 'Sending…' : 'Resend'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form onSubmit={handleSave} className="lg:col-span-8 game-shell-card rounded-[28px] p-5 sm:p-7 space-y-5">
          <h2 className="font-display text-2xl font-bold text-[#FFD859] game-crest-heading">
            Avatar Crest
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {AVATAR_CRESTS.map((crest) => {
              const selected = avatarKey === crest.key;
              return (
                <button
                  key={crest.key}
                  type="button"
                  onClick={() => {
                    sfx.click();
                    setAvatarKey(crest.key);
                  }}
                  className={`p-3 rounded-2xl border-2 flex flex-col items-center gap-2 transition-transform ${
                    selected
                      ? 'border-[#FFD859] bg-gradient-to-b from-[#233B6B] to-[#132342] shadow-[0_5px_0_#0A1324] -translate-y-0.5'
                      : 'game-slot-card'
                  }`}
                >
                  <PlayerAvatarBadge name={displayName || 'P'} avatarKey={crest.key} size="md" />
                  <span className="text-[11px] font-black text-[#FFF8E8]">{crest.label}</span>
                </button>
              );
            })}
          </div>

          <label className="block">
            <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[#F2CE7E] mb-1.5 block">
              Player Name
            </span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={40}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="game-input w-full h-12 px-4 rounded-xl text-sm font-bold"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[#F2CE7E] mb-1.5 block">
              Motto
            </span>
            <textarea
              rows={2}
              maxLength={240}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Your holiday motto"
              className="game-input w-full p-3.5 rounded-xl text-sm font-semibold resize-none"
            />
          </label>

          {feedback && (
            <div
              className={`p-3 rounded-xl border-2 text-xs font-bold flex items-center gap-2 ${
                feedback.type === 'ok'
                  ? 'bg-[#11422F]/90 border-[#5CE4A7]/60 text-[#C2FFE3]'
                  : 'bg-[#4E161A]/90 border-[#FF7B7F]/60 text-[#FFD5D6]'
              }`}
            >
              {feedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#5CE4A7]" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 text-[#FF8C90]" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="game-btn-primary px-8 py-3.5 rounded-2xl border-2 border-[#FFD2B8] text-sm font-black uppercase tracking-[0.08em] text-white party-stroke-text disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'SAVE CARD'}
          </button>
        </form>

        <aside className="lg:col-span-4 space-y-5">
          <div className="game-shell-card rounded-[28px] p-6 border-[#FFD859]/55">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-[#FFD859] mb-2">
              <Coins className="w-4 h-4" />
              Coins
            </div>
            <p className="font-mono text-2xl sm:text-3xl font-black text-[#FFF8E8] tabular-nums game-crest-heading break-words">
              {(profile?.coins ?? 0).toLocaleString()}
            </p>
          </div>
          <div className="game-shell-card rounded-[28px] p-6 space-y-2.5 text-xs">
            <p className="font-black uppercase tracking-[0.16em] text-[#F2CE7E]">Account</p>
            <p className="font-mono text-[#DCE7F7] truncate">{user.email || 'None'}</p>
            <span
              className={`inline-block px-2.5 py-1 rounded-lg font-black uppercase tracking-wider text-[10px] ${
                user.emailVerified
                  ? 'bg-[#1C7C54]/45 text-[#8CF5C4]'
                  : 'bg-[#D9A441]/25 text-[#FFD859]'
              }`}
            >
              {user.emailVerified ? 'Verified' : 'Pending'}
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}

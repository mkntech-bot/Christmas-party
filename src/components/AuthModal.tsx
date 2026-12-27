import { useState, useEffect, type FormEvent } from 'react';
import { X, Mail, Lock, User as UserIcon, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  signInWithGoogle,
  signInWithEmail,
  registerWithEmail,
  resetPassword,
} from '../lib/firebase.ts';
import { useAuth } from '../contexts/AuthContext.tsx';

function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in window closed before completing.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email or password does not match our records.';
    case 'auth/email-already-in-use':
      return 'An account already exists for that email address.';
    case 'auth/weak-password':
      return 'Choose a password with at least 6 characters.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in needs to be enabled in Firebase Console (Authentication → Sign-in method). Google Sign-In is ready right now.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default: {
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string; path?: string | null };
          if (parsed.error) {
            return parsed.path ? `${parsed.error} (${parsed.path})` : parsed.error;
          }
        } catch {
          // Plain error message
        }
        return err.message;
      }
      return 'Unable to complete sign-in.';
    }
  }
}

export function AuthModal() {
  const { isAuthModalOpen, authModalTab, closeAuthModal } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>(authModalTab);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthModalOpen) {
      setMode(authModalTab);
      setError(null);
      setNotice(null);
    }
  }, [isAuthModalOpen, authModalTab]);

  if (!isAuthModalOpen) return null;

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      closeAuthModal();
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      if (mode === 'reset') {
        await resetPassword(email);
        setNotice('Password reset link sent. Check your inbox.');
      } else if (mode === 'signin') {
        await signInWithEmail(email, password);
        closeAuthModal();
      } else {
        if (displayName.trim().length < 2) {
          setError('Display name must be at least 2 characters.');
          setSubmitting(false);
          return;
        }
        await registerWithEmail(displayName, email, password);
        setNotice('Account created. Verify your email address to unlock team creation and room hosting.');
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[rgba(5,10,22,0.88)]"
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to Christmas Party"
    >
      <div className="relative w-full max-w-md game-shell-card rounded-[28px] p-6 sm:p-8 screen-enter">
        <button
          type="button"
          onClick={closeAuthModal}
          aria-label="Close sign in dialog"
          className="game-btn-slate absolute right-4 top-4 w-9 h-9 rounded-xl flex items-center justify-center text-[#DCE7F7] hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="mb-6 pr-10">
          <h2 className="font-display text-3xl font-bold text-[#FFD859] game-crest-heading leading-tight">
            {mode === 'signin' && 'Player Sign In'}
            {mode === 'signup' && 'Create Player'}
            {mode === 'reset' && 'Reset Key'}
          </h2>
        </div>

        {mode !== 'reset' && (
          <>
            <button
              type="button"
              onClick={handleGoogle}
              disabled={submitting}
              className="w-full h-12 rounded-2xl bg-gradient-to-b from-[#FFFFFF] to-[#E6EEF9] border-2 border-[#FFF8E8] shadow-[0_4px_0_#7F95B5] text-[#0B1426] text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2.5 transition-transform hover:-translate-y-0.5 active:translate-y-[2px] disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              Google Sign In
            </button>

            <div className="my-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.16em] text-[#7D94B5]">
              <span className="h-[2px] flex-1 bg-white/10 rounded-full" />
              <span>or</span>
              <span className="h-[2px] flex-1 bg-white/10 rounded-full" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <label className="block">
              <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[#F2CE7E] mb-1.5 block">
                Player Name
              </span>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[#7D94B5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Player name"
                  className="game-input w-full h-12 pl-10 pr-3.5 rounded-xl text-sm font-semibold"
                />
              </div>
            </label>
          )}

          <label className="block">
            <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[#F2CE7E] mb-1.5 block">
              Email
            </span>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#7D94B5] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="game-input w-full h-12 pl-10 pr-3.5 rounded-xl text-sm font-semibold"
              />
            </div>
          </label>

          {mode !== 'reset' && (
            <label className="block">
              <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[#F2CE7E] mb-1.5 block">
                Password
              </span>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#7D94B5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="6+ characters"
                  className="game-input w-full h-12 pl-10 pr-3.5 rounded-xl text-sm font-semibold"
                />
              </div>
            </label>
          )}

          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#4E161A]/90 border-2 border-[#FF7B7F]/60 text-xs font-semibold text-[#FFD5D6] leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#FF8C90]" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#11422F]/90 border-2 border-[#5CE4A7]/60 text-xs font-semibold text-[#C2FFE3] leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#5CE4A7]" />
              <span>{notice}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="game-btn-primary w-full h-12 rounded-2xl border-2 border-[#FFD2B8] text-white text-sm font-black uppercase tracking-[0.1em] party-stroke-text disabled:opacity-60"
          >
            {submitting
              ? 'Loading…'
              : mode === 'signin'
                ? 'SIGN IN'
                : mode === 'signup'
                  ? 'CREATE PLAYER'
                  : 'SEND RESET LINK'}
          </button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
          {mode === 'signin' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setNotice(null);
                }}
                className="text-[#79C7FF] hover:text-white uppercase tracking-wider"
              >
                New Player
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setError(null);
                  setNotice(null);
                }}
                className="text-[#A9BCD9] hover:text-[#FFD859] uppercase tracking-wider"
              >
                Forgot Key?
              </button>
            </>
          )}
          {mode === 'signup' && (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setNotice(null);
              }}
              className="text-[#79C7FF] hover:text-white uppercase tracking-wider"
            >
              Back to Sign In
            </button>
          )}
          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setNotice(null);
              }}
              className="text-[#79C7FF] hover:text-white uppercase tracking-wider"
            >
              Back to Sign In
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Synthesized Web Audio API sound effects + optional gentle holiday chime loop.
 * Defaults to sound ON for new users while respecting explicit saved mute preferences.
 * Includes clean first-gesture AudioContext unlocking and per-effect overlap throttling.
 */
const SFX_MUTED_KEY = 'cp_sfx_muted';
const MUSIC_ENABLED_KEY = 'cp_music_enabled';

function readStoredBool(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const val = window.localStorage.getItem(key);
    if (val === null) return fallback;
    return val === 'true';
  } catch {
    return fallback;
  }
}

function writeStoredBool(key: string, value: boolean) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage errors in restricted iframes
  }
}

let audioCtx: AudioContext | null = null;
let muted = readStoredBool(SFX_MUTED_KEY, false);
let musicTimer: ReturnType<typeof setInterval> | null = null;
let musicEnabled = readStoredBool(MUSIC_ENABLED_KEY, false);
let noteIdx = 0;
let unlockBound = false;
const lastPlayedAt = new Map<string, number>();

// Gentle festive music-box melody (Jingle Bells / winter carol motif)
const CHIME_NOTES = [
  659, 659, 659, 0,
  659, 659, 659, 0,
  659, 784, 523, 587,
  659, 0, 0, 0,
  698, 698, 698, 698,
  698, 659, 659, 659,
  659, 587, 587, 659,
  587, 0, 784, 0,
];

function ensureAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtor) {
      audioCtx = new AudioCtor();
    }
  }
  return audioCtx;
}

export function unlockAudioOnGesture() {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;
  const unlock = () => {
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (musicEnabled && !muted && !musicTimer) {
      startMusicLoop();
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

if (typeof window !== 'undefined') {
  unlockAudioOnGesture();
}

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  const ctx = ensureAudioContext();
  if (ctx?.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

function canPlay(key: string, minIntervalMs: number): boolean {
  const now = performance.now();
  const prev = lastPlayedAt.get(key) ?? 0;
  if (now - prev < minIntervalMs) return false;
  lastPlayedAt.set(key, now);
  return true;
}

export function setSfxMuted(next: boolean, persist = true) {
  muted = next;
  if (persist) writeStoredBool(SFX_MUTED_KEY, next);
  if (muted && musicTimer) {
    clearInterval(musicTimer);
    musicTimer = null;
  } else if (!muted && musicEnabled && !musicTimer) {
    startMusicLoop();
  }
}

export function isSfxMuted(): boolean {
  return muted;
}

export function isMusicEnabled(): boolean {
  return musicEnabled;
}

function startMusicLoop() {
  if (musicTimer || muted || !musicEnabled) return;
  musicTimer = setInterval(() => {
    if (audioCtx?.state === 'suspended') return;
    const freq = CHIME_NOTES[noteIdx % CHIME_NOTES.length];
    noteIdx += 1;
    if (freq > 0) {
      playTone(freq, 0.36, 'sine', 0.022);
      playTone(freq * 2, 0.18, 'triangle', 0.008);
    }
  }, 340);
}

export function setMusicEnabled(next: boolean, persist = true) {
  musicEnabled = next;
  if (persist) writeStoredBool(MUSIC_ENABLED_KEY, next);
  if (musicEnabled && !muted) {
    startMusicLoop();
  } else if (musicTimer) {
    clearInterval(musicTimer);
    musicTimer = null;
  }
}

export function playTone(
  freq: number,
  duration = 0.12,
  type: OscillatorType = 'sine',
  volume = 0.08,
  endFreq?: number
) {
  const ctx = getCtx();
  if (!ctx || ctx.state !== 'running') return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  const now = ctx.currentTime;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration);
}

export const sfx = {
  throwBall: () => {
    if (canPlay('throw', 85)) playTone(460, 0.09, 'triangle', 0.07, 210);
  },
  hit: () => {
    if (canPlay('hit', 90)) playTone(180, 0.12, 'square', 0.06, 75);
  },
  ko: () => {
    if (!canPlay('ko', 140)) return;
    playTone(280, 0.12, 'sawtooth', 0.06, 120);
    setTimeout(() => playTone(520, 0.16, 'triangle', 0.07, 660), 80);
  },
  coin: () => {
    if (!canPlay('coin', 90)) return;
    playTone(760, 0.08, 'sine', 0.07, 1020);
    setTimeout(() => playTone(1046, 0.14, 'sine', 0.06), 60);
  },
  bell: () => {
    if (!canPlay('bell', 180)) return;
    playTone(880, 0.25, 'sine', 0.09);
    playTone(1320, 0.35, 'triangle', 0.05);
  },
  win: () => {
    if (!canPlay('win', 400)) return;
    [523, 659, 784, 1046].forEach((f, i) =>
      setTimeout(() => playTone(f, 0.22, 'triangle', 0.08), i * 100)
    );
  },
  error: () => {
    if (canPlay('error', 150)) playTone(190, 0.18, 'sawtooth', 0.06, 130);
  },
  jump: () => {
    if (canPlay('jump', 100)) playTone(260, 0.12, 'sine', 0.06, 540);
  },
  flip: () => {
    if (canPlay('flip', 80)) playTone(420, 0.06, 'triangle', 0.04, 520);
  },
  hover: () => {
    if (canPlay('hover', 70)) playTone(740, 0.04, 'sine', 0.018, 860);
  },
  click: () => {
    if (canPlay('click', 65)) playTone(540, 0.07, 'triangle', 0.05, 720);
  },
  portal: () => {
    if (!canPlay('portal', 140)) return;
    playTone(440, 0.12, 'sine', 0.05, 660);
    setTimeout(() => playTone(880, 0.18, 'triangle', 0.045), 60);
  },
  lightning: () => {
    if (!canPlay('lightning', 220)) return;
    playTone(1240, 0.08, 'sawtooth', 0.09, 180);
    setTimeout(() => playTone(760, 0.14, 'square', 0.07, 90), 50);
    setTimeout(() => playTone(160, 0.24, 'sawtooth', 0.08, 52), 95);
  },
  blast: () => {
    if (!canPlay('blast', 160)) return;
    playTone(340, 0.14, 'sawtooth', 0.09, 68);
    setTimeout(() => playTone(620, 0.12, 'triangle', 0.06, 140), 30);
  },
  dash: () => {
    if (canPlay('dash', 120)) playTone(320, 0.12, 'triangle', 0.07, 780);
  },
  reload: () => {
    if (!canPlay('reload', 180)) return;
    playTone(520, 0.07, 'sine', 0.05, 780);
    setTimeout(() => playTone(880, 0.1, 'triangle', 0.05), 70);
  },
  blade: () => {
    if (canPlay('blade', 120)) playTone(980, 0.07, 'triangle', 0.05, 640);
  },
  shieldBreak: () => {
    if (!canPlay('shieldBreak', 180)) return;
    playTone(900, 0.1, 'square', 0.06, 300);
    setTimeout(() => playTone(320, 0.16, 'sawtooth', 0.06, 110), 50);
  },
  back: () => {
    if (canPlay('back', 80)) playTone(360, 0.08, 'triangle', 0.04, 240);
  },
  windGust: () => {
    if (!canPlay('windGust', 180)) return;
    playTone(320, 0.24, 'sine', 0.06, 680);
    setTimeout(() => playTone(540, 0.22, 'triangle', 0.045, 220), 60);
  },
  crystalBurst: () => {
    if (!canPlay('crystalBurst', 180)) return;
    playTone(980, 0.14, 'triangle', 0.08, 1480);
    setTimeout(() => playTone(680, 0.2, 'sawtooth', 0.06, 190), 40);
    setTimeout(() => playTone(1320, 0.18, 'sine', 0.055, 860), 90);
  },
  quake: () => {
    if (!canPlay('quake', 220)) return;
    playTone(135, 0.28, 'sawtooth', 0.1, 46);
    setTimeout(() => playTone(92, 0.22, 'square', 0.06, 42), 55);
  },
  heal: () => {
    if (!canPlay('heal', 220)) return;
    [523, 659, 784].forEach((f, i) =>
      setTimeout(() => playTone(f, 0.2, 'sine', 0.055, f * 1.12), i * 55)
    );
  },
  freeze: () => {
    if (!canPlay('freeze', 160)) return;
    playTone(1420, 0.12, 'triangle', 0.065, 920);
    setTimeout(() => playTone(1160, 0.16, 'sine', 0.055, 620), 45);
  },
  shieldUp: () => {
    if (!canPlay('shieldUp', 180)) return;
    playTone(420, 0.16, 'sine', 0.07, 840);
    setTimeout(() => playTone(960, 0.2, 'triangle', 0.05, 1180), 65);
  },
  fireStorm: () => {
    if (!canPlay('fireStorm', 220)) return;
    playTone(220, 0.28, 'sawtooth', 0.08, 95);
    setTimeout(() => playTone(480, 0.2, 'triangle', 0.055, 160), 50);
  },
  curse: () => {
    if (!canPlay('curse', 200)) return;
    playTone(440, 0.24, 'sawtooth', 0.055, 155);
    setTimeout(() => playTone(310, 0.2, 'triangle', 0.05, 110), 70);
  },
  trap: () => {
    if (canPlay('trap', 140)) playTone(620, 0.09, 'square', 0.045, 240);
  },
  speedTrail: () => {
    if (canPlay('speedTrail', 160)) playTone(680, 0.16, 'sine', 0.045, 1080);
  },
};

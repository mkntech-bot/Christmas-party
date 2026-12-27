/**
 * Synthesized Web Audio API sound effects + optional gentle holiday chime loop.
 * Zero external audio files required.
 */
let audioCtx: AudioContext | null = null;
let muted = false;
let musicTimer: ReturnType<typeof setInterval> | null = null;
let musicEnabled = false;
let noteIdx = 0;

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

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtor) audioCtx = new AudioCtor();
  }
  if (audioCtx?.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

export function setSfxMuted(next: boolean) {
  muted = next;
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

function startMusicLoop() {
  if (musicTimer || muted || !musicEnabled) return;
  musicTimer = setInterval(() => {
    const freq = CHIME_NOTES[noteIdx % CHIME_NOTES.length];
    noteIdx += 1;
    if (freq > 0) {
      playTone(freq, 0.36, 'sine', 0.022);
      playTone(freq * 2, 0.18, 'triangle', 0.008);
    }
  }, 340);
}

export function setMusicEnabled(next: boolean) {
  musicEnabled = next;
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
  if (!ctx) return;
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
  throwBall: () => playTone(460, 0.09, 'triangle', 0.07, 210),
  hit: () => playTone(180, 0.12, 'square', 0.06, 75),
  ko: () => {
    playTone(280, 0.12, 'sawtooth', 0.06, 120);
    setTimeout(() => playTone(520, 0.16, 'triangle', 0.07, 660), 80);
  },
  coin: () => {
    playTone(760, 0.08, 'sine', 0.07, 1020);
    setTimeout(() => playTone(1046, 0.14, 'sine', 0.06), 60);
  },
  bell: () => {
    playTone(880, 0.25, 'sine', 0.09);
    playTone(1320, 0.35, 'triangle', 0.05);
  },
  win: () => {
    [523, 659, 784, 1046].forEach((f, i) =>
      setTimeout(() => playTone(f, 0.22, 'triangle', 0.08), i * 100)
    );
  },
  error: () => playTone(190, 0.18, 'sawtooth', 0.06, 130),
  jump: () => playTone(260, 0.12, 'sine', 0.06, 540),
  flip: () => playTone(420, 0.06, 'triangle', 0.04, 520),
  hover: () => playTone(740, 0.04, 'sine', 0.018, 860),
  click: () => {
    playTone(540, 0.07, 'triangle', 0.05, 720);
  },
  portal: () => {
    playTone(440, 0.12, 'sine', 0.05, 660);
    setTimeout(() => playTone(880, 0.18, 'triangle', 0.045), 60);
  },
  lightning: () => {
    playTone(1240, 0.08, 'sawtooth', 0.09, 180);
    setTimeout(() => playTone(760, 0.14, 'square', 0.07, 90), 50);
    setTimeout(() => playTone(160, 0.24, 'sawtooth', 0.08, 52), 95);
  },
  blast: () => {
    playTone(340, 0.14, 'sawtooth', 0.09, 68);
    setTimeout(() => playTone(620, 0.12, 'triangle', 0.06, 140), 30);
  },
  dash: () => {
    playTone(320, 0.12, 'triangle', 0.07, 780);
  },
  back: () => playTone(360, 0.08, 'triangle', 0.04, 240),
};

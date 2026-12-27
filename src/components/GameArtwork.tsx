import { useState } from 'react';
import { Gamepad2, Snowflake } from 'lucide-react';
import type { GameDefinition } from '../../shared/types.ts';

interface GameArtworkProps {
  game: GameDefinition;
  className?: string;
}

/**
 * Custom inline SVG illustration for Christmas Party Mini-Games (slot 6)
 * so all 6 games showcase rich original art within the 6-image batch budget.
 */
function MiniGamesIllustration() {
  return (
    <div className="relative w-full h-full bg-gradient-to-br from-[#1C2A44] via-[#122238] to-[#261822] flex items-center justify-center overflow-hidden">
      <div
        className="absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            'radial-gradient(circle at 22% 24%, rgba(217,164,65,0.45), transparent 46%), radial-gradient(circle at 78% 72%, rgba(200,55,59,0.5), transparent 48%), radial-gradient(circle at 52% 88%, rgba(28,124,84,0.45), transparent 42%)',
        }}
      />
      <svg
        viewBox="0 0 320 240"
        className="relative w-full h-full max-w-[340px] max-h-[240px]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="goldArc" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F2CE7E" />
            <stop offset="100%" stopColor="#C48D2B" />
          </linearGradient>
        </defs>
        <circle cx="160" cy="120" r="82" fill="none" stroke="rgba(217,164,65,0.28)" strokeWidth="1.5" strokeDasharray="6 8" />
        <circle cx="160" cy="120" r="54" fill="rgba(15,24,41,0.72)" stroke="rgba(244,247,251,0.18)" strokeWidth="1.5" />

        {/* Quadrant festive tiles representing 4 quick party mini-games */}
        <g transform="translate(68, 42)">
          <rect width="78" height="64" rx="12" fill="#C8373B" fillOpacity="0.88" stroke="rgba(255,255,255,0.22)" />
          <path d="M22 44 L48 24 L58 34 L32 50 Z" fill="#F4F7FB" />
          <circle cx="24" cy="45" r="3" fill="#D9A441" />
          <circle cx="52" cy="45" r="3" fill="#D9A441" />
        </g>

        <g transform="translate(174, 42)">
          <rect width="78" height="64" rx="12" fill="#1C7C54" fillOpacity="0.9" stroke="rgba(255,255,255,0.22)" />
          <circle cx="39" cy="32" r="15" fill="none" stroke="#F2CE7E" strokeWidth="3" />
          <path d="M39 22 L39 33 L47 38" stroke="#F4F7FB" strokeWidth="2.8" strokeLinecap="round" fill="none" />
        </g>

        <g transform="translate(68, 134)">
          <rect width="78" height="64" rx="12" fill="#233759" stroke="rgba(217,164,65,0.45)" />
          <polygon points="39,14 44,28 59,28 47,36 51,50 39,42 27,50 31,36 19,28 34,28" fill="url(#goldArc)" />
        </g>

        <g transform="translate(174, 134)">
          <rect width="78" height="64" rx="12" fill="#2C1D2A" stroke="rgba(200,55,59,0.55)" />
          <rect x="24" y="23" width="30" height="24" rx="4" fill="#F4F7FB" fillOpacity="0.92" />
          <rect x="36" y="23" width="6" height="24" fill="#C8373B" />
          <rect x="24" y="32" width="30" height="6" fill="#C8373B" />
        </g>

        <circle cx="160" cy="120" r="16" fill="#D9A441" />
        <path d="M160 111 L163 117 L170 118 L165 123 L166 129 L160 126 L154 129 L155 123 L150 118 L157 117 Z" fill="#0B1220" />
      </svg>
    </div>
  );
}

export function GameArtwork({ game, className = '' }: GameArtworkProps) {
  const [failed, setFailed] = useState(false);

  if (!game.coverImageUrl) {
    return (
      <div className={`relative overflow-hidden ${className}`}>
        <MiniGamesIllustration />
      </div>
    );
  }

  if (failed) {
    return (
      <div
        className={`relative overflow-hidden bg-gradient-to-br from-[#162238] via-[#1C2A44] to-[#261822] flex flex-col items-center justify-center gap-2 text-[#C7D2E2] p-6 ${className}`}
      >
        {game.category === 'action' ? (
          <Snowflake className="w-8 h-8 text-[#D9A441]" />
        ) : (
          <Gamepad2 className="w-8 h-8 text-[#D9A441]" />
        )}
        <span className="font-display text-lg text-center">{game.title}</span>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#152035] ${className}`}>
      <img
        src={game.coverImageUrl}
        alt={game.title}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
      />
    </div>
  );
}

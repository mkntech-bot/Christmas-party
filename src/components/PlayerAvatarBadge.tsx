interface PlayerAvatarBadgeProps {
  name: string;
  avatarKey?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  teamAccent?: 'none' | 'a' | 'b';
}

const CREST_PALETTES: Record<string, { bg: string; coat: string; hat: string; scarf: string }> = {
  'pine-crest': { bg: 'linear-gradient(135deg, #1C7C54, #0C3A27)', coat: '#C8373B', hat: '#1C7C54', scarf: '#F2CE7E' },
  'crimson-star': { bg: 'linear-gradient(135deg, #C8373B, #601518)', coat: '#1C7C54', hat: '#C8373B', scarf: '#FFF2CC' },
  'gold-bell': { bg: 'linear-gradient(135deg, #D9A441, #7C5111)', coat: '#1F3A68', hat: '#D9A441', scarf: '#C8373B' },
  'night-aurora': { bg: 'linear-gradient(135deg, #2D4D87, #0F1A30)', coat: '#D9A441', hat: '#C8373B', scarf: '#E5F2FF' },
};

const FALLBACK_KEYS = Object.keys(CREST_PALETTES);

export function PlayerAvatarBadge({
  name,
  avatarKey,
  size = 'md',
  teamAccent = 'none',
}: PlayerAvatarBadgeProps) {
  const hash = name.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const palette =
    (avatarKey && CREST_PALETTES[avatarKey]) ||
    CREST_PALETTES[FALLBACK_KEYS[hash % FALLBACK_KEYS.length]];

  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 rounded-xl'
      : size === 'lg'
        ? 'w-16 h-16 rounded-2xl'
        : size === 'xl'
          ? 'w-20 h-20 rounded-2xl'
          : 'w-11 h-11 rounded-xl';

  const borderColor =
    teamAccent === 'a'
      ? '#EF5358'
      : teamAccent === 'b'
        ? '#39B57D'
        : 'rgba(242, 206, 126, 0.45)';

  return (
    <div
      className={`${sizeClass} relative overflow-hidden shrink-0 flex items-center justify-center`}
      style={{
        background: palette.bg,
        border: `2px solid ${borderColor}`,
        boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
      }}
    >
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        {/* Stylized winter villager bust */}
        <path d="M12 64 C12 46 22 40 32 40 C42 40 52 46 52 64 Z" fill={palette.coat} />
        <path d="M22 42 Q32 48 42 42 L40 48 Q32 53 24 48 Z" fill={palette.scarf} />
        <circle cx="32" cy="30" r="12" fill="#F4C7A1" />
        {/* Eyes & rosy cheeks */}
        <circle cx="28" cy="30" r="1.7" fill="#1C2230" />
        <circle cx="36" cy="30" r="1.7" fill="#1C2230" />
        <circle cx="25" cy="33.5" r="2.2" fill="rgba(220,80,90,0.35)" />
        <circle cx="39" cy="33.5" r="2.2" fill="rgba(220,80,90,0.35)" />
        <path d="M29.5 34.5 Q32 37 34.5 34.5" stroke="#5A3327" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        {/* Cozy winter hat + brim + pom-pom */}
        <path d="M18 24 C19 10 43 8 46 24 Z" fill={palette.hat} />
        <rect x="17" y="21" width="30" height="6" rx="3" fill="#F4F7FB" />
        <circle cx="44" cy="11" r="4.5" fill="#F4F7FB" />
      </svg>
    </div>
  );
}

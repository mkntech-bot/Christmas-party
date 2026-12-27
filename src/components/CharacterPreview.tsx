import type { SnowballCharacterDef } from '../../shared/snowballCharacters.ts';
import { CHARACTER_PORTRAITS } from './characterPortraits.ts';

interface CharacterPreviewProps {
  character: SnowballCharacterDef;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'portrait';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'w-12 h-12',
  md: 'w-16 h-16',
  lg: 'w-24 h-24',
  xl: 'w-32 h-32 sm:w-36 sm:h-36',
  portrait: 'w-full aspect-[3/4] max-w-[165px] sm:max-w-[190px]',
};

/**
 * Stylized cartoon 2.5D character portrait preview matching the Snowball Fight arena aesthetic.
 * Uses Vite-bundled generated artwork and uploaded portraits when available in CHARACTER_PORTRAITS.
 */
export function CharacterPreview({ character, size = 'md', className = '' }: CharacterPreviewProps) {
  const { visual, name, id } = character;
  const isThumb = size === 'sm' || size === 'md';
  const portrait = CHARACTER_PORTRAITS[id];
  const imgUrl = portrait?.src || visual.customImageUrl;
  const imgFit = portrait?.fit || visual.customImageFit || 'contain';
  const thumbPos = portrait?.thumbPosition || visual.customImagePosition || '50% 20%';

  if (imgUrl) {
    // Aketi uploaded artwork is a 768x1024 character sheet; crop cleanly to strictly the left full-body portrait
    // (hiding top Meta AI/status bar, right turnaround views, and bottom label/Edit button).
    if (imgFit === 'aketi-sheet') {
      return (
        <div
          className={`relative rounded-2xl overflow-hidden border-2 flex items-center justify-center select-none ${SIZE_CLASSES[size]} ${className}`}
          style={{
            borderColor: `${visual.secondaryColor}ee`,
            background: 'linear-gradient(180deg, #dfeefb 0%, #eef6fc 58%, #cde1f4 100%)',
          }}
        >
          {isThumb ? (
            // Crisp upper-body/face bust framing for small selector grid tiles (source 768x1024 -> x:22..362, y:99..439)
            <div className="relative w-full h-full overflow-hidden">
              <img
                src={imgUrl}
                alt={name}
                loading="lazy"
                draggable={false}
                referrerPolicy="no-referrer"
                className="absolute max-w-none pointer-events-none select-none"
                style={{
                  width: '225.9%',
                  height: '301.2%',
                  left: '-6.5%',
                  top: '-29.1%',
                }}
              />
            </div>
          ) : (
            // Full-body winter portrait framing (source 768x1024 -> x:0..360, y:99..939, ratio 360:840)
            <div
              className="relative h-full overflow-hidden"
              style={{ aspectRatio: '360 / 840' }}
            >
              <img
                src={imgUrl}
                alt={name}
                loading="lazy"
                draggable={false}
                referrerPolicy="no-referrer"
                className="absolute max-w-none pointer-events-none select-none"
                style={{
                  width: '213.3%',
                  height: '121.9%',
                  left: '0%',
                  top: '-11.8%',
                }}
              />
            </div>
          )}
        </div>
      );
    }

    // Standalone portraits (Chris Force, Adepa Baby, Jossy, Lia, Princess Frost, Girly Bee, Eddie, Sandy, Kweku Bonsam)
    const isContain = imgFit === 'contain' && !isThumb;
    return (
      <div
        className={`relative rounded-2xl overflow-hidden border-2 flex items-center justify-center select-none ${SIZE_CLASSES[size]} ${className}`}
        style={{
          borderColor: visual.hasFieryAura ? '#fb923c' : `${visual.accentColor}dd`,
          background: isContain
            ? portrait?.backdrop || '#ffffff'
            : portrait?.backdrop || '#ffffff',
        }}
      >
        <img
          src={imgUrl}
          alt={name}
          loading="lazy"
          draggable={false}
          referrerPolicy="no-referrer"
          className={
            isContain
              ? 'w-full h-full object-contain p-1 pointer-events-none select-none'
              : 'w-full h-full object-cover pointer-events-none select-none'
          }
          style={!isContain ? { objectPosition: thumbPos } : undefined}
        />
      </div>
    );
  }

  return (
    <div
      className={`relative rounded-2xl overflow-hidden border-2 flex items-center justify-center select-none ${SIZE_CLASSES[size]} ${className}`}
      style={{
        borderColor: visual.hasFieryAura ? '#fb923c' : `${visual.primaryColor}cc`,
        background: visual.hasFieryAura
          ? 'radial-gradient(circle at 50% 62%, #7c2d12 0%, #1c1124 72%)'
          : visual.hasHorns
            ? 'radial-gradient(circle at 50% 55%, #4c0519 0%, #0d1226 75%)'
            : `radial-gradient(circle at 50% 45%, ${visual.primaryColor}45 0%, #0b1830 78%)`,
      }}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full" aria-label={name}>
        {/* Ground contact shadow */}
        <ellipse cx="50" cy="87" rx="22" ry="6" fill="rgba(0,0,0,0.38)" />

        {/* Back Aura */}
        {visual.hasFieryAura && (
          <g opacity="0.9">
            <path
              d="M50 8 C66 24 84 40 76 70 C68 84 32 84 24 70 C16 40 34 24 50 8 Z"
              fill="#f97316"
              opacity="0.4"
            />
            <path
              d="M50 18 C62 32 74 46 68 68 C60 78 40 78 32 68 C26 46 38 32 50 18 Z"
              fill="#fde047"
              opacity="0.32"
            />
          </g>
        )}

        {/* Cape behind torso (Kweku / Chris Force) */}
        {visual.hasCape && (
          <path
            d="M32 52 L19 84 L50 78 L81 84 L68 52 Z"
            fill={visual.secondaryColor}
            stroke={visual.outlineColor}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        )}

        {/* Wings (Lia / Girly Bee) */}
        {visual.hasWings && visual.outfitStyle === 'wings' && (
          <g>
            <path
              d="M34 56 C10 42 8 24 22 26 C30 28 34 42 38 54 Z"
              fill="#bae6fd"
              stroke="#0284c7"
              strokeWidth="2.2"
            />
            <path
              d="M66 56 C90 42 92 24 78 26 C70 28 66 42 62 54 Z"
              fill="#bae6fd"
              stroke="#0284c7"
              strokeWidth="2.2"
            />
          </g>
        )}
        {visual.hasWings && visual.outfitStyle === 'bee' && (
          <g opacity="0.9">
            <ellipse cx="26" cy="52" rx="14" ry="8" transform="rotate(-24 26 52)" fill="#fef9c3" stroke="#ca8a04" strokeWidth="2" />
            <ellipse cx="74" cy="52" rx="14" ry="8" transform="rotate(24 74 52)" fill="#fef9c3" stroke="#ca8a04" strokeWidth="2" />
          </g>
        )}

        {/* Explorer backpack behind Jossy */}
        {visual.explorerGear && (
          <rect
            x="24"
            y="49"
            width="16"
            height="24"
            rx="5"
            fill={visual.backpackColor || '#7c4d2b'}
            stroke="#451a03"
            strokeWidth="2.2"
          />
        )}

        {/* Legs & Boots */}
        {visual.explorerGear ? (
          <>
            <rect x="38" y="68" width="10" height="12" rx="3" fill="#d6b47c" stroke="#451a03" strokeWidth="2" />
            <rect x="52" y="68" width="10" height="12" rx="3" fill="#d6b47c" stroke="#451a03" strokeWidth="2" />
            <rect x="36" y="78" width="13" height="8" rx="4" fill="#5c3317" stroke="#2d1607" strokeWidth="2" />
            <rect x="51" y="78" width="13" height="8" rx="4" fill="#5c3317" stroke="#2d1607" strokeWidth="2" />
          </>
        ) : (
          <>
            <rect x="37" y="72" width="11" height="13" rx="5" fill={visual.outlineColor} />
            <rect x="52" y="72" width="11" height="13" rx="5" fill={visual.outlineColor} />
          </>
        )}

        {/* Torso / Outfit */}
        <path
          d="M32 52 C32 45 68 45 68 52 L71 72 C71 76 29 76 29 72 Z"
          fill={visual.primaryColor}
          stroke={visual.outlineColor}
          strokeWidth="2.5"
        />

        {/* Outfit-specific chest details */}
        {visual.outfitStyle === 'bee' && (
          <>
            <rect x="31" y="56" width="38" height="5" fill="#1c1917" />
            <rect x="30" y="65" width="40" height="5" fill="#1c1917" />
          </>
        )}
        {visual.outfitStyle === 'blazing-hero' && (
          <path d="M50 51 L56 62 L50 71 L44 62 Z" fill="#fde047" stroke="#7c2d12" strokeWidth="1.5" />
        )}
        {visual.outfitStyle === 'princess' && (
          <path d="M36 52 L50 61 L64 52" fill="none" stroke="#e0f2fe" strokeWidth="3.5" strokeLinecap="round" />
        )}
        {visual.outfitStyle === 'aketi-base' && (
          <path d="M38 56 L50 68 L62 56" fill="none" stroke="#facc15" strokeWidth="3" strokeLinecap="round" />
        )}
        {visual.outfitStyle === 'devil' && (
          <circle cx="50" cy="61" r="4.5" fill="#f97316" stroke="#fde047" strokeWidth="1.2" />
        )}
        {visual.explorerGear && (
          <>
            {/* Khaki belt + buckle + compass */}
            <rect x="30" y="65" width="40" height="6" rx="2" fill="#d6b47c" stroke="#451a03" strokeWidth="1.8" />
            <rect x="46" y="65" width="8" height="6" rx="1.2" fill="#eab308" stroke="#451a03" strokeWidth="1.2" />
            {/* Collar & red shirt buttons */}
            <circle cx="50" cy="54" r="1.4" fill="#fef3c7" />
            <circle cx="50" cy="60" r="1.4" fill="#fef3c7" />
            {/* Compass hanging at hip */}
            <circle cx="37" cy="70" r="4.5" fill="#eab308" stroke="#451a03" strokeWidth="1.4" />
            <circle cx="37" cy="70" r="2.7" fill="#fef3c7" />
            <line x1="37" y1="68" x2="38.5" y2="71.5" stroke="#dc2626" strokeWidth="1.4" />
            {/* Rolled treasure map tucked in right hand */}
            <rect x="68" y="54" width="12" height="6" rx="2" transform="rotate(-18 74 57)" fill="#fef3c7" stroke="#78350f" strokeWidth="1.5" />
            <line x1="72" y1="53" x2="73" y2="60" stroke="#dc2626" strokeWidth="1.6" />
            {/* Magnifying glass held left-front */}
            <line x1="25" y1="63" x2="19" y2="70" stroke="#451a03" strokeWidth="2.8" strokeLinecap="round" />
            <circle cx="27" cy="59" r="5" fill="rgba(186,230,253,0.7)" stroke="#eab308" strokeWidth="2" />
          </>
        )}

        {/* Braided hair with gold accessories for Jossy */}
        {visual.explorerGear && (
          <g>
            <path d="M32 36 Q28 48 31 61" fill="none" stroke="#1f1612" strokeWidth="5.5" strokeLinecap="round" />
            <path d="M68 36 Q72 48 69 61" fill="none" stroke="#1f1612" strokeWidth="5.5" strokeLinecap="round" />
            <circle cx="30" cy="49" r="2.1" fill="#eab308" />
            <circle cx="30.5" cy="56" r="2.1" fill="#eab308" />
            <circle cx="70" cy="49" r="2.1" fill="#eab308" />
            <circle cx="69.5" cy="56" r="2.1" fill="#eab308" />
          </g>
        )}

        {/* Hair back for princess / eva / lia / sandy */}
        {!visual.explorerGear && (visual.outfitStyle === 'princess' || visual.outfitStyle === 'wings' || visual.outfitStyle === 'frost-girl' || visual.outfitStyle === 'ninja-ice') && (
          <ellipse cx="50" cy="42" rx="22" ry="18" fill={visual.hairColor} stroke={visual.outlineColor} strokeWidth="2" />
        )}

        {/* Head */}
        <circle cx="50" cy="36" r="17.5" fill={visual.skinTone} stroke={visual.outlineColor} strokeWidth="2.4" />

        {/* Hair cap / bangs */}
        {!visual.explorerGear && !visual.hasHorns && (
          <path
            d="M33 34 C33 20 67 20 67 34 C62 27 56 26 50 28 C44 26 38 27 33 34 Z"
            fill={visual.hairColor}
          />
        )}

        {/* Explorer Hat (Jossy) */}
        {visual.explorerGear && (
          <g>
            <ellipse cx="50" cy="24" rx="24" ry="5.5" fill="#6b4226" stroke="#3b200d" strokeWidth="2" />
            <path d="M35 23 C36 10 64 10 65 23 Z" fill="#7c4d2b" stroke="#3b200d" strokeWidth="2" />
            <rect x="36" y="19.5" width="28" height="3.8" rx="1.5" fill="#eab308" />
          </g>
        )}

        {/* Winter Beanie / Hat (Eddie / Lani) */}
        {!visual.explorerGear && visual.hatColor && (
          <g>
            <path d="M32 30 C32 14 68 14 68 30 Z" fill={visual.hatColor} stroke={visual.outlineColor} strokeWidth="2" />
            <rect x="31" y="27" width="38" height="6" rx="3" fill={visual.secondaryColor} stroke={visual.outlineColor} strokeWidth="1.8" />
            <circle cx="50" cy="12" r="4.5" fill={visual.accentColor} stroke={visual.outlineColor} strokeWidth="1.6" />
          </g>
        )}

        {/* Crown (Princess Frost / Adepa Baby) */}
        {visual.hasCrown && (
          <path
            d="M37 22 L40 12 L46 18 L50 10 L54 18 L60 12 L63 22 Z"
            fill="#fde047"
            stroke="#92400e"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        )}

        {/* Devil Horns (Kweku Bonsam) */}
        {visual.hasHorns && (
          <g>
            <path d="M37 24 Q28 12 31 6 Q40 12 43 21 Z" fill="#991b1b" stroke="#09090b" strokeWidth="2" />
            <path d="M63 24 Q72 12 69 6 Q60 12 57 21 Z" fill="#991b1b" stroke="#09090b" strokeWidth="2" />
          </g>
        )}

        {/* Eyes */}
        {visual.hasHorns ? (
          <>
            <ellipse cx="43.5" cy="37" rx="3.4" ry="2.6" fill="#fde047" />
            <ellipse cx="56.5" cy="37" rx="3.4" ry="2.6" fill="#fde047" />
            <circle cx="43.5" cy="37" r="1.2" fill="#ef4444" />
            <circle cx="56.5" cy="37" r="1.2" fill="#ef4444" />
          </>
        ) : (
          <>
            <circle cx="43.5" cy="36.5" r="2.8" fill="#1e293b" />
            <circle cx="56.5" cy="36.5" r="2.8" fill="#1e293b" />
            <circle cx="44.4" cy="35.6" r="1" fill="#ffffff" />
            <circle cx="57.4" cy="35.6" r="1" fill="#ffffff" />
          </>
        )}

        {/* Cheeks & Smile */}
        {!visual.hasHorns && (
          <>
            <circle cx="38.5" cy="40.5" r="2.2" fill="#fb7185" opacity="0.45" />
            <circle cx="61.5" cy="40.5" r="2.2" fill="#fb7185" opacity="0.45" />
          </>
        )}
        <path
          d={visual.hasHorns ? 'M43 44 Q50 47.5 57 44' : 'M45 43 Q50 47 55 43'}
          fill="none"
          stroke={visual.hasHorns ? '#fde047' : '#451a03'}
          strokeWidth="2"
          strokeLinecap="round"
        />

        {/* Aketi configurable image badge hint */}
        {visual.customImageNote && size !== 'sm' && (
          <g>
            <rect x="64" y="6" width="30" height="13" rx="6" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.2" />
            <text x="79" y="15.2" textAnchor="middle" fill="#7dd3fc" fontSize="6.5" fontWeight="900">
              BETA
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

import { Flame, Grid2x2, Heart, Shield, Zap } from 'lucide-react';
import {
  SNOWBALL_ABILITY_GROUPS,
  resolveAbilityIndexForGroup,
  type SnowballAbilityGroup,
} from '../../shared/snowball.ts';
import type { SnowballCharacterDef } from '../../shared/snowballCharacters.ts';
import { sfx } from '../games/sfx.ts';

interface AbilityGroupSelectorProps {
  value: SnowballAbilityGroup;
  onChange: (next: SnowballAbilityGroup) => void;
  character?: SnowballCharacterDef;
  compact?: boolean;
  label?: string;
}

export function AbilityGroupIcon({
  group,
  className = 'w-4 h-4',
}: {
  group: SnowballAbilityGroup;
  className?: string;
}) {
  switch (group) {
    case 'bolt':
      return <Zap className={className} />;
    case 'heal':
      return <Heart className={className} />;
    case 'blast':
      return <Flame className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'all':
    default:
      return <Grid2x2 className={className} />;
  }
}

export function AbilityGroupSelector({
  value,
  onChange,
  character,
  compact = false,
  label = 'Starting Ability Group',
}: AbilityGroupSelectorProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-black uppercase tracking-[0.16em] text-[#FFD859]">
          {label}
        </span>
        <span className="text-[10px] font-bold text-[#A9BCD9] truncate">
          {SNOWBALL_ABILITY_GROUPS.find((g) => g.id === value)?.description}
        </span>
      </div>

      <div className={`grid grid-cols-5 ${compact ? 'gap-1.5' : 'gap-2'}`}>
        {SNOWBALL_ABILITY_GROUPS.map((group) => {
          const selected = value === group.id;
          const mappedIdx =
            character && (group.id === 'bolt' || group.id === 'heal' || group.id === 'blast')
              ? resolveAbilityIndexForGroup(character.abilities, group.id)
              : -1;
          const hasHeroSkill =
            group.id === 'all' || group.id === 'shield' || !character || mappedIdx >= 0;
          const skillName =
            character && mappedIdx >= 0 ? character.abilities[mappedIdx]?.shortLabel : null;

          return (
            <button
              key={group.id}
              type="button"
              onClick={() => {
                sfx.click();
                onChange(group.id);
              }}
              aria-pressed={selected}
              title={
                skillName
                  ? `${group.label}: ${character?.abilities[mappedIdx]?.name}`
                  : group.description
              }
              className={`relative rounded-xl border-2 flex flex-col items-center justify-center transition-all active:scale-95 touch-manipulation ${
                compact ? 'py-1.5 px-1 min-h-[46px]' : 'py-2 px-1.5 min-h-[54px]'
              } ${
                selected
                  ? 'bg-[#173663] text-white shadow-[0_0_14px_rgba(255,216,89,0.28)] scale-[1.03]'
                  : hasHeroSkill
                    ? 'bg-[#091529]/90 text-[#DCE7F7] border-white/15 hover:border-white/40'
                    : 'bg-[#091529]/60 text-[#7d8fa8] border-white/10 hover:border-white/25'
              }`}
              style={{
                borderColor: selected ? group.color : undefined,
              }}
            >
              <span style={{ color: selected || hasHeroSkill ? group.color : '#64748b' }}>
                <AbilityGroupIcon group={group.id} className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              </span>
              <span
                className={`${
                  compact ? 'text-[9px]' : 'text-[10px]'
                } font-black uppercase tracking-tight leading-none mt-1`}
              >
                {group.label}
              </span>
              {skillName && (
                <span className="text-[7px] font-mono font-bold uppercase leading-none mt-0.5 text-[#A9BCD9] truncate max-w-full">
                  {skillName}
                </span>
              )}
              {!hasHeroSkill && (
                <span className="text-[7px] font-mono uppercase leading-none mt-0.5 text-[#64748b]">
                  N/A
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

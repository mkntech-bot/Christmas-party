// Client-only portrait registry using static ES imports for generated assets (bundled cleanly by Vite)
// and direct /public URLs for user-uploaded character artwork.
// Never import this file from server.ts or shared modules executed by tsx.
import liaPortrait from '../assets/images/lia_hero_portrait_1798333400786.jpg';
import princessFrostPortrait from '../assets/images/princess_frost_portrait_1798333404589.jpg';
import girlyBeePortrait from '../assets/images/girly_bee_portrait_1798333404954.jpg';
import eddiePortrait from '../assets/images/eddie_hero_portrait_1798333404504.jpg';
import evaPortrait from '../assets/images/eva_hero_portrait_1798337129776.jpg';
import laniPortrait from '../assets/images/lani_hero_portrait_1798337129865.jpg';
import sandyPortrait from '../assets/images/sandy_hero_portrait_1798333405755.jpg';
import kwekuBonsamPortrait from '../assets/images/kweku_bonsam_portrait_1798333406547.jpg';

export interface CharacterPortraitConfig {
  src: string;
  fit: 'contain' | 'cover' | 'aketi-sheet';
  thumbPosition?: string;
  backdrop?: string;
}

export const CHARACTER_PORTRAITS: Record<string, CharacterPortraitConfig> = {
  lia: {
    src: liaPortrait,
    fit: 'contain',
    thumbPosition: '50% 24%',
    backdrop: '#ffffff',
  },
  'princess-frost': {
    src: princessFrostPortrait,
    fit: 'contain',
    thumbPosition: '50% 22%',
    backdrop: '#ffffff',
  },
  'girly-bee': {
    src: girlyBeePortrait,
    fit: 'contain',
    thumbPosition: '50% 24%',
    backdrop: '#ffffff',
  },
  eddie: {
    src: eddiePortrait,
    fit: 'contain',
    thumbPosition: '50% 20%',
    backdrop: '#ffffff',
  },
  eva: {
    src: evaPortrait,
    fit: 'contain',
    thumbPosition: '50% 22%',
    backdrop: '#ffffff',
  },
  lani: {
    src: laniPortrait,
    fit: 'contain',
    thumbPosition: '50% 20%',
    backdrop: '#ffffff',
  },
  aketi: {
    src: '/assets/aistudio/IMG-20261226-WA0094_ddf8a8a7.jpg',
    fit: 'aketi-sheet',
  },
  jossy: {
    src: '/assets/aistudio/IMG-20261226-WA0142_036bc9a9.jpg',
    fit: 'contain',
    thumbPosition: '50% 14%',
    backdrop: '#ffffff',
  },
  sandy: {
    src: sandyPortrait,
    fit: 'contain',
    thumbPosition: '50% 22%',
    backdrop: '#ffffff',
  },
  'adepa-baby': {
    src: '/assets/aistudio/Winking_Winter_Queen_in_the_Snow_10088f58.png',
    fit: 'contain',
    thumbPosition: '50% 22%',
    backdrop: '#eef5fd',
  },
  'kweku-bonsam': {
    src: kwekuBonsamPortrait,
    fit: 'contain',
    thumbPosition: '50% 24%',
    backdrop: '#ffffff',
  },
  'chris-force': {
    src: '/assets/aistudio/Flamebound_Chris_Force_Hero_7314941a.png',
    fit: 'contain',
    thumbPosition: '50% 20%',
    backdrop: '#ffffff',
  },
};

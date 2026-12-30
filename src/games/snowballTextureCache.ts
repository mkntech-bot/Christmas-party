import * as THREE from 'three';
import type { PbrTextureSet } from './threePbrKit.ts';

interface CachedPbrSources {
  mapSource: HTMLCanvasElement;
  roughSource: HTMLCanvasElement;
  bumpSource: HTMLCanvasElement;
}

const pbrCanvasCache = new Map<string, CachedPbrSources>();
const singleCanvasCache = new Map<string, HTMLCanvasElement>();

function wrapCanvasTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAniso: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Reuses CPU-side procedural PBR canvas bitmaps across Snowball Fight matches while creating
 * fresh WebGL CanvasTexture wrappers for each active renderer (100% context-safe on replay).
 */
export function getCachedPbrTextures(
  key: string,
  repeatX: number,
  repeatY: number,
  maxAniso: number,
  createFresh: () => PbrTextureSet
): PbrTextureSet {
  const cached = pbrCanvasCache.get(key);
  if (cached) {
    const map = wrapCanvasTex(cached.mapSource, true, repeatX, repeatY, maxAniso);
    const roughnessMap = wrapCanvasTex(cached.roughSource, false, repeatX, repeatY, maxAniso);
    const bumpMap = wrapCanvasTex(cached.bumpSource, false, repeatX, repeatY, maxAniso);
    return {
      map,
      roughnessMap,
      bumpMap,
      dispose: () => {
        map.dispose();
        roughnessMap.dispose();
        bumpMap.dispose();
      },
    };
  }

  const fresh = createFresh();
  const mapSource = fresh.map.image as HTMLCanvasElement | undefined;
  const roughSource = fresh.roughnessMap.image as HTMLCanvasElement | undefined;
  const bumpSource = fresh.bumpMap.image as HTMLCanvasElement | undefined;
  if (mapSource && roughSource && bumpSource) {
    pbrCanvasCache.set(key, { mapSource, roughSource, bumpSource });
  }
  return fresh;
}

/** Caches a single procedural canvas texture source (such as the contact shadow decal). */
export function getCachedSingleTexture(
  key: string,
  isColor: boolean,
  createFresh: () => THREE.CanvasTexture
): THREE.CanvasTexture {
  const cached = singleCanvasCache.get(key);
  if (cached) {
    const tex = new THREE.CanvasTexture(cached);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const fresh = createFresh();
  const src = fresh.image as HTMLCanvasElement | undefined;
  if (src) {
    singleCanvasCache.set(key, src);
  }
  return fresh;
}

import * as THREE from 'three';
import manifest from '../../data/textures.generated.json';
import { FABRIC_CHOICES, WOOD_CHOICES } from '../../data/madeToMeasure';
import { assetUrl } from '../../utils/assets';
import type { Finish } from './geometry';

/**
 * Materials for the made-to-measure builders.
 *
 * Fabric, leather and wool use neutral scanned textures (see scripts/build-textures.mjs) tinted so the
 * AVERAGE colour equals the swatch the shopper picked, with real-world tile sizes. Everything is a
 * MeshStandardMaterial/MeshPhysicalMaterial, so USDZ (iOS) and glTF (Android) exports keep it.
 */
export interface FinishLibrary {
  fabric(choiceId: string): Promise<Finish>;
  wood(choiceId: string): Promise<Finish>;
  /** Wood ids or 'black-metal'. */
  legs(choiceId: string): Promise<Finish>;
  metal(): Promise<Finish>;
  marble(): Promise<Finish>;
  lacquer(hex: string): Promise<Finish>;
  /** Plain cotton for mattresses and bedding. */
  cotton(hex: string): Promise<Finish>;
  /** Rug top. Border styles add a pattern map on uv1 (0..1 across the footprint). */
  rug(style: string, footprint: { width: number; depth: number; round: boolean }): Promise<Finish>;
}

type TextureId = keyof typeof manifest;
interface TextureEntry {
  tile: number[];
  tinted: boolean;
  mean?: number;
  meanColor?: number[];
  roughMean?: number;
  roughness?: number;
  files: { color: string; normal?: string; rough?: string };
}
const TEXTURES = manifest as Record<TextureId, TextureEntry>;

const swatchOf = (choices: { id: string; swatch?: string }[], id: string, fallback: string) =>
  choices.find((c) => c.id === id)?.swatch ?? fallback;

// ── Texture cache ───────────────────────────────────────────────────────────

const loader = new THREE.TextureLoader();
const textureCache = new Map<string, Promise<THREE.Texture>>();

function loadTexture(path: string, srgb: boolean): Promise<THREE.Texture> {
  let p = textureCache.get(path);
  if (!p) {
    p = loader.loadAsync(assetUrl(path)).then((tex) => {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.userData.shared = true; // cached for the session; never disposed with a model
      // iPhone AR (USDZ export): store these photo textures as JPEG, several times smaller than PNG.
      tex.userData.mimeType = 'image/jpeg';
      return tex;
    });
    p.catch(() => textureCache.delete(path));
    textureCache.set(path, p);
  }
  return p;
}

interface TextureSet {
  entry: TextureEntry;
  map: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
}

async function textureSet(id: TextureId): Promise<TextureSet> {
  const entry = TEXTURES[id];
  const [map, normalMap, roughnessMap] = await Promise.all([
    loadTexture(entry.files.color, true),
    entry.files.normal ? loadTexture(entry.files.normal, false) : undefined,
    entry.files.rough ? loadTexture(entry.files.rough, false) : undefined,
  ]);
  return { entry, map, normalMap, roughnessMap };
}

/**
 * Swatch chips show the colour a fabric APPEARS in a lit room; surface reflectance (albedo) is lower.
 * Calibrated against the scanned furniture in the catalogue, which renders true to its photos.
 */
export const SWATCH_TO_ALBEDO = 0.78;

/** Tint so that tint × texture averages to the swatch's albedo. */
function tintFor(hex: string, mean: number): THREE.Color {
  const c = new THREE.Color(hex).multiplyScalar(SWATCH_TO_ALBEDO / Math.max(0.2, mean));
  const max = Math.max(c.r, c.g, c.b);
  if (max > 1.15) c.multiplyScalar(1.15 / max);
  return c;
}

/** Material roughness factor that gives `target` on average, given the map's mean value. */
const roughnessFactor = (set: TextureSet, target: number) =>
  set.roughnessMap && set.entry.roughMean ? target / set.entry.roughMean : target;

const tileOf = (entry: TextureEntry, scale = 1): [number, number] => [entry.tile[0] * scale, entry.tile[1] * scale];

// ── Families ────────────────────────────────────────────────────────────────

interface FabricLook {
  tex: TextureId;
  roughness: number;
  normalScale: number;
  sheen: number;
  sheenRoughness: number;
  /** How much the sheen colour is lifted towards white. */
  sheenLift: number;
  clearcoat?: number;
}

const FABRIC_LOOKS: Record<string, FabricLook> = {
  boucle: { tex: 'boucle', roughness: 0.95, normalScale: 1.3, sheen: 0.3, sheenRoughness: 0.75, sheenLift: 0.1 },
  velvet: { tex: 'velvet', roughness: 0.85, normalScale: 0.35, sheen: 1, sheenRoughness: 0.32, sheenLift: 0.15 },
  linen: { tex: 'linen', roughness: 0.92, normalScale: 0.9, sheen: 0.2, sheenRoughness: 0.7, sheenLift: 0.1 },
  leather: { tex: 'leather', roughness: 0.46, normalScale: 0.7, sheen: 0, sheenRoughness: 0.5, sheenLift: 0, clearcoat: 0.12 },
  wool: { tex: 'wool', roughness: 0.98, normalScale: 1, sheen: 0.25, sheenRoughness: 0.8, sheenLift: 0.1 },
};

async function fabricFinish(look: FabricLook, hex: string, tileScale = 1): Promise<Finish> {
  const set = await textureSet(look.tex);
  const color = tintFor(hex, set.entry.mean ?? 0.75);
  const material = new THREE.MeshPhysicalMaterial({
    color,
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(look.normalScale, look.normalScale),
    roughnessMap: set.roughnessMap,
    roughness: roughnessFactor(set, look.roughness),
    metalness: 0,
    sheen: look.sheen,
    sheenRoughness: look.sheenRoughness,
    sheenColor: new THREE.Color(hex).lerp(new THREE.Color(1, 1, 1), look.sheenLift),
    clearcoat: look.clearcoat ?? 0,
    clearcoatRoughness: 0.45,
  });
  return { material, tile: tileOf(set.entry, tileScale) };
}

const WOOD_LOOKS: Record<string, { tex: TextureId; tint: [number, number, number]; roughness: number }> = {
  oak: { tex: 'oak', tint: [1, 1, 1], roughness: 0.58 },
  // Raw veneer scans are lighter than oiled timber: darken a little.
  walnut: { tex: 'walnut', tint: [0.78, 0.74, 0.72], roughness: 0.5 },
  'black-oak': { tex: 'oak', tint: [0.1, 0.115, 0.15], roughness: 0.55 },
};

async function woodFinish(id: string): Promise<Finish> {
  const look = WOOD_LOOKS[id] ?? WOOD_LOOKS.oak;
  const set = await textureSet(look.tex);
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(...look.tint),
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: set.roughnessMap,
    roughness: roughnessFactor(set, look.roughness),
    metalness: 0,
  });
  return { material, tile: tileOf(set.entry) };
}

function metalFinish(): Finish {
  return {
    material: new THREE.MeshStandardMaterial({ color: '#1d1d1d', metalness: 0.55, roughness: 0.42 }),
    tile: null,
  };
}

// ── Rug patterns ────────────────────────────────────────────────────────────

const RUG_BORDERS: Record<string, { field: string; border: string; line: string }> = {
  'border-terracotta': { field: '#e7dccb', border: '#b8653f', line: '#7d3d22' },
  'border-indigo': { field: '#e4ded2', border: '#33416b', line: '#1e2847' },
};

/**
 * Pattern drawn in metres so the border is the same real width on every rug size.
 * Woven look comes from the wool normal map; this only carries colour.
 */
function rugPattern(style: { field: string; border: string; line: string }, width: number, depth: number, round: boolean) {
  const pxPerM = 360;
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(2048, Math.round(width * pxPerM));
  canvas.height = Math.min(2048, Math.round(depth * pxPerM));
  const ctx = canvas.getContext('2d')!;
  const sx = canvas.width / width;
  const sy = canvas.height / depth;
  ctx.scale(sx, sy); // draw in metres from here on
  ctx.fillStyle = style.field;
  ctx.fillRect(0, 0, width, depth);

  // Subtle "abrash": hand-dyed wool varies in tone.
  for (let i = 0; i < 140; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 12543.123) % 1;
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(80,60,40,0.04)';
    ctx.fillRect(Math.abs(x) * width, Math.abs(y) * depth, 0.35, 0.02);
  }

  const band = (inset: number, thickness: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    const o = inset + thickness / 2;
    if (round) {
      ctx.beginPath();
      ctx.arc(width / 2, depth / 2, width / 2 - o, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeRect(o, o, width - 2 * o, depth - 2 * o);
    }
  };
  band(0, 0.14, style.border); // 14 cm border
  band(0.17, 0.018, style.line); // fine inner line
  band(0.21, 0.006, style.border);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.channel = 1; // uses the footprint UVs (uv1), the weave uses real-scale uv
  tex.anisotropy = 8;
  return tex;
}

// ── Libraries ───────────────────────────────────────────────────────────────

/** Textured, true-scale materials (browser). */
export function textureLibrary(): FinishLibrary {
  const lib: FinishLibrary = {
    async fabric(id) {
      const family = id.split('-')[0];
      return fabricFinish(FABRIC_LOOKS[family] ?? FABRIC_LOOKS.linen, swatchOf(FABRIC_CHOICES, id, '#b7ac9c'));
    },
    wood: (id) => woodFinish(id),
    legs: (id) => (id === 'black-metal' ? lib.metal() : woodFinish(id)),
    metal: async () => metalFinish(),
    async marble() {
      const set = await textureSet('marble');
      const material = new THREE.MeshPhysicalMaterial({
        map: set.map,
        roughness: set.entry.roughness ?? 0.12,
        metalness: 0,
        clearcoat: 0.5,
        clearcoatRoughness: 0.06,
      });
      return { material, tile: tileOf(set.entry) };
    },
    lacquer: async (hex) => ({
      material: new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex).multiplyScalar(SWATCH_TO_ALBEDO),
        roughness: 0.42,
        metalness: 0,
      }),
      tile: null,
    }),
    cotton: (hex) => fabricFinish({ ...FABRIC_LOOKS.linen, normalScale: 0.5, sheen: 0.15 }, hex),
    async rug(style, footprint) {
      if (style === 'jute') {
        const set = await textureSet('jute');
        const material = new THREE.MeshStandardMaterial({
          map: set.map,
          normalMap: set.normalMap,
          normalScale: new THREE.Vector2(1.6, 1.6),
          roughnessMap: set.roughnessMap,
          roughness: roughnessFactor(set, 0.96),
        });
        // Rug jute is a much chunkier weave than sacking: scale the scan up.
        return { material, tile: tileOf(set.entry, 2.4) };
      }
      const border = RUG_BORDERS[style];
      if (!border) {
        const hex = style === 'wool-charcoal' ? '#3f4042' : '#e6dfd2';
        return fabricFinish(FABRIC_LOOKS.wool, hex, 1.6);
      }
      const set = await textureSet('wool');
      const material = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(1, 1, 1).multiplyScalar(SWATCH_TO_ALBEDO),
        map: rugPattern(border, footprint.width, footprint.depth, footprint.round),
        normalMap: set.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: set.roughnessMap,
        roughness: roughnessFactor(set, 0.98),
        sheen: 0.35,
        sheenRoughness: 0.8,
        sheenColor: new THREE.Color('#ffffff'),
      });
      return { material, tile: tileOf(set.entry, 1.6) };
    },
  };
  return lib;
}

/**
 * Untextured fallback with the same colours (used when textures can't load, e.g. offline, and in tests).
 */
export function plainLibrary(): FinishLibrary {
  const plain = (color: string, roughness: number, metalness = 0): Finish => ({
    material: new THREE.MeshStandardMaterial({
      color: new THREE.Color(color).multiplyScalar(SWATCH_TO_ALBEDO),
      roughness,
      metalness,
    }),
    tile: null,
  });
  return {
    fabric: async (id) => plain(swatchOf(FABRIC_CHOICES, id, '#b7ac9c'), id.startsWith('leather') ? 0.5 : 0.95),
    wood: async (id) => plain(swatchOf(WOOD_CHOICES, id, '#c49a6c'), 0.6),
    legs: async (id) => (id === 'black-metal' ? plain('#1d1d1d', 0.42, 0.55) : plain(swatchOf(WOOD_CHOICES, id, '#c49a6c'), 0.6)),
    metal: async () => plain('#1d1d1d', 0.42, 0.55),
    marble: async () => plain('#ecebe8', 0.15),
    lacquer: async (hex) => plain(hex, 0.42),
    cotton: async (hex) => plain(hex, 0.95),
    rug: async (style) =>
      plain(
        { jute: '#b59a6e', 'wool-cream': '#e6dfd2', 'wool-charcoal': '#3f4042', 'border-terracotta': '#b8653f', 'border-indigo': '#33416b' }[
          style
        ] ?? '#cbbda5',
        0.98,
      ),
  };
}

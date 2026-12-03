// Material library channel: preset material PBR "clean-stylized" yang dipakai semua adegan.
// Bentuk sederhana + material yang tepat = tampilan rapi.
//
// Pakai di adegan:
//   usePreloadMaterials(['kayu', 'logam-sikat']);           // WAJIB untuk preset bertekstur, di luar <Cinematic>
//   <mesh><boxGeometry /><Mat name="kuningan" /></mesh>     // komponen (paling praktis)
//   const m = useMat('krom');  <mesh material={m} />         // hook, kalau material dipakai di banyak mesh
//   <Mat name="tegel" color="#9fd3c7" repeat={4} />           // warna & ulangan tekstur bisa diubah
//
// Preset bertekstur memakai tekstur CC0 ambientCG di assets/textures/<nama>/ (color/normal/roughness.jpg).
// Tekstur dipakai HALUS (normal lemah, warna dari palet) supaya tetap clean, bukan fotorealis.
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import { continueRender, delayRender, staticFile } from 'remotion';
import * as THREE from 'three';
import { HOUSE } from './palette';

type TexSpec = {
  /** folder di assets/textures/ */
  dir: string;
  /** pakai color.jpg sebagai warna (kalau false, warna dari `color` preset; tekstur hanya memberi detail permukaan) */
  map?: boolean;
  /** kekuatan normal map (0 = tidak dipakai) */
  normal?: number;
  /** pakai roughness.jpg (dikalikan nilai roughness preset) */
  roughness?: boolean;
  /** ulangan tekstur default per sisi UV */
  repeat?: number;
};

export type MatPreset = {
  color: string;
  metalness: number;
  roughness: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  /** kaca/cairan bening */
  transmission?: number;
  ior?: number;
  thickness?: number;
  /** warna & jarak serapan cahaya di dalam benda bening (air makin dalam makin biru) */
  attenuation?: [string, number];
  /** kain: kilau lembut di tepi */
  sheen?: number;
  tex?: TexSpec;
  /** tekstur prosedural (dibuat di kanvas, tanpa file) */
  procedural?: 'tegel';
};

/** Preset material. Nama = istilah sehari-hari supaya mudah dipilih agent & owner. */
export const MATERIALS = {
  // ---- Logam ----
  krom: { color: '#e6e9ec', metalness: 1, roughness: 0.08 },
  'logam-sikat': { color: '#c9cdd2', metalness: 1, roughness: 0.32, tex: { dir: 'logam-sikat', normal: 0.25, roughness: true, repeat: 1 } },
  aluminium: { color: '#b9bec4', metalness: 1, roughness: 0.42 },
  kuningan: { color: '#d4a64a', metalness: 1, roughness: 0.22 },
  tembaga: { color: '#c8774d', metalness: 1, roughness: 0.26 },
  'besi-gelap': { color: '#3b3f45', metalness: 0.85, roughness: 0.45 },
  // ---- Plastik & karet ----
  plastik: { color: HOUSE.shell, metalness: 0, roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.5 },
  'plastik-glossy': { color: HOUSE.shell, metalness: 0, roughness: 0.18, clearcoat: 0.8, clearcoatRoughness: 0.12 },
  'plastik-gelap': { color: HOUSE.dark, metalness: 0, roughness: 0.4, clearcoat: 0.3, clearcoatRoughness: 0.4 },
  karet: { color: '#26282b', metalness: 0, roughness: 0.85 },
  /** rambut karakter: doff dengan kilau lembut di tepi (plastik mengkilap membuat rambut tampak seperti topi) */
  // tanpa sheen: sheen putih pada warna gelap membuat rambut tampak beruban (sudah diuji)
  rambut: { color: '#1d1a18', metalness: 0, roughness: 0.5, clearcoat: 0.2, clearcoatRoughness: 0.45 },
  // ---- Keramik & kaca ----
  porselen: { color: '#f4f2ee', metalness: 0, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06 },
  tegel: { color: '#a9d6c9', metalness: 0, roughness: 0.2, clearcoat: 0.7, clearcoatRoughness: 0.1, procedural: 'tegel' },
  kaca: { color: '#ffffff', metalness: 0, roughness: 0.03, transmission: 1, ior: 1.5, thickness: 0.2 },
  // air: makin dalam makin biru (attenuation), supaya air bening tetap terbaca di bak/ember
  air: { color: '#e6f6ff', metalness: 0, roughness: 0.02, transmission: 1, ior: 1.33, thickness: 2, attenuation: ['#4fb0d6', 2.5] },
  // ---- Bangunan & rumah ----
  kayu: { color: '#ffffff', metalness: 0, roughness: 0.6, clearcoat: 0.15, clearcoatRoughness: 0.5, tex: { dir: 'kayu', map: true, normal: 0.35, roughness: true, repeat: 1 } },
  plester: { color: '#ece6da', metalness: 0, roughness: 0.9, tex: { dir: 'plester', normal: 0.4, repeat: 2 } },
  beton: { color: '#a6a7a5', metalness: 0, roughness: 0.85, tex: { dir: 'beton', normal: 0.5, roughness: true, repeat: 1 } },
  cat: { color: HOUSE.shell, metalness: 0, roughness: 0.7 },
  kain: { color: '#7d8fb0', metalness: 0, roughness: 0.95, sheen: 0.6, tex: { dir: 'kain', normal: 0.5, repeat: 3 } },
} satisfies Record<string, MatPreset>;

export type MatName = keyof typeof MATERIALS;
export const MAT_NAMES = Object.keys(MATERIALS) as MatName[];

// ---- Pemuatan tekstur (dibagi semua adegan) -------------------------------------------------
type TexSet = { map?: THREE.Texture; normal?: THREE.Texture; roughness?: THREE.Texture };
const texCache = new Map<string, Promise<TexSet>>();
const texReady = new Map<string, TexSet>();
const loader = new THREE.TextureLoader();

function loadTex(file: string, srgb: boolean) {
  return loader.loadAsync(staticFile(file)).then((t) => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  });
}

function loadTexSet(spec: TexSpec): Promise<TexSet> {
  let p = texCache.get(spec.dir);
  if (!p) {
    const base = `textures/${spec.dir}`;
    p = Promise.all([
      spec.map ? loadTex(`${base}/color.jpg`, true) : undefined,
      spec.normal ? loadTex(`${base}/normal.jpg`, false) : undefined,
      spec.roughness ? loadTex(`${base}/roughness.jpg`, false) : undefined,
    ]).then(([map, normal, roughness]) => {
      const set = { map, normal, roughness };
      texReady.set(spec.dir, set);
      return set;
    });
    texCache.set(spec.dir, p);
  }
  return p;
}

/** Muat tekstur preset lebih dulu. WAJIB dipanggil di luar <Cinematic> (alasannya sama dengan usePreloadAssets). */
export function usePreloadMaterials(names: MatName[]) {
  const key = names.join('|');
  const [handle] = useState(() => delayRender(`Preload material ${key}`));
  useEffect(() => {
    const specs = key
      .split('|')
      .map((n) => (MATERIALS as Record<string, MatPreset>)[n]?.tex)
      .filter((s): s is TexSpec => !!s);
    Promise.all(specs.map(loadTexSet))
      .catch((e) => console.error('Preload material gagal', e))
      .then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      .finally(() => continueRender(handle));
  }, [key, handle]);
}

// ---- Tekstur prosedural ---------------------------------------------------------------------
let tegelTex: { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } | null = null;
/** Tegel persegi dengan nat: peta warna (nat lebih gelap) + peta roughness (nat kasar, tegel mengkilap). 1 ulangan = 4×4 tegel. */
function tegel() {
  if (tegelTex) return tegelTex;
  const N = 512;
  const n = 4;
  const grout = 6;
  const make = (tile: string, line: string) => {
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d')!;
    g.fillStyle = line;
    g.fillRect(0, 0, N, N);
    g.fillStyle = tile;
    const s = N / n;
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) g.fillRect(x * s + grout / 2, y * s + grout / 2, s - grout, s - grout);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  const map = make('#ffffff', '#c9c4ba'); // dikalikan warna material: nat jadi sedikit lebih gelap & hangat
  map.colorSpace = THREE.SRGBColorSpace;
  const rough = make('#404040', '#ffffff');
  tegelTex = { map, rough };
  return tegelTex;
}

// ---- Membuat material ------------------------------------------------------------------------
export type MatOptions = {
  /** ganti warna preset (mis. plastik merah, tegel biru) */
  color?: string;
  /** ulangan tekstur (default dari preset) */
  repeat?: number | [number, number];
  opacity?: number;
  side?: THREE.Side;
};

function applyTextures(m: THREE.MeshPhysicalMaterial, preset: MatPreset, set: TexSet, repeat: [number, number]) {
  const prep = (t?: THREE.Texture) => {
    if (!t) return null;
    const c = t.clone();
    c.repeat.set(repeat[0], repeat[1]);
    c.needsUpdate = true;
    return c;
  };
  const spec = preset.tex!;
  if (set.map) m.map = prep(set.map);
  if (set.normal && spec.normal) {
    m.normalMap = prep(set.normal);
    m.normalScale.set(spec.normal, spec.normal);
  }
  if (set.roughness) m.roughnessMap = prep(set.roughness);
  m.needsUpdate = true;
}

/** Buat material baru dari preset (tanpa hook). Tekstur ikut dipasang kalau sudah dimuat (usePreloadMaterials). */
export function createMaterial(name: MatName, opts: MatOptions = {}): THREE.MeshPhysicalMaterial {
  const p: MatPreset = MATERIALS[name];
  const m = new THREE.MeshPhysicalMaterial({
    color: opts.color ?? p.color,
    metalness: p.metalness,
    roughness: p.roughness,
    clearcoat: p.clearcoat ?? 0,
    clearcoatRoughness: p.clearcoatRoughness ?? 0,
    transmission: p.transmission ?? 0,
    ior: p.ior ?? 1.5,
    thickness: p.thickness ?? 0,
    sheen: p.sheen ?? 0,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color('#ffffff'),
    side: opts.side ?? THREE.FrontSide,
  });
  if (p.attenuation) {
    m.attenuationColor.set(p.attenuation[0]);
    m.attenuationDistance = p.attenuation[1];
  }
  if (opts.opacity !== undefined && opts.opacity < 1) {
    m.transparent = true;
    m.opacity = opts.opacity;
  }
  const r = opts.repeat ?? p.tex?.repeat ?? 1;
  const repeat: [number, number] = typeof r === 'number' ? [r, r] : r;
  if (p.procedural === 'tegel') {
    const t = tegel();
    m.map = t.map.clone();
    m.roughnessMap = t.rough.clone();
    for (const tx of [m.map, m.roughnessMap]) {
      tx.repeat.set(repeat[0], repeat[1]);
      tx.needsUpdate = true;
    }
  }
  if (p.tex) {
    const ready = texReady.get(p.tex.dir);
    if (ready) applyTextures(m, p, ready, repeat);
  }
  m.name = `mat:${name}`;
  return m;
}

/**
 * Material preset sebagai hook (di dalam <Cinematic>). Satu material per komponen, jadi aman diubah
 * (opacity, warna) tanpa mengenai adegan lain. Kalau teksturnya belum di-preload, dimuat di sini.
 */
export function useMat(name: MatName, opts: MatOptions = {}) {
  const { color, opacity, side } = opts;
  const rKey = JSON.stringify(opts.repeat ?? null);
  const m = useMemo(
    () => createMaterial(name, { color, opacity, side, repeat: JSON.parse(rKey) ?? undefined }),
    [name, color, opacity, side, rKey],
  );
  const advance = useThree((s) => s.advance);
  const spec = (MATERIALS[name] as MatPreset).tex;
  const needsLoad = !!spec && !texReady.has(spec.dir);
  const [handle] = useState(() => (needsLoad ? delayRender(`Material ${name}`) : null));
  useEffect(() => {
    if (!spec || handle === null) return;
    const r = JSON.parse(rKey) ?? spec.repeat ?? 1;
    loadTexSet(spec)
      .then((set) => {
        applyTextures(m, MATERIALS[name], set, typeof r === 'number' ? [r, r] : r);
        advance(performance.now());
      })
      .catch((e) => console.error(e))
      .finally(() => continueRender(handle));
  }, [spec, handle, m, name, rKey, advance]);
  useEffect(() => () => m.dispose(), [m]);
  return m;
}

/** Pasang material preset ke mesh induk: `<mesh><sphereGeometry /><Mat name="krom" /></mesh>`. */
export const Mat: React.FC<{ name: MatName } & MatOptions> = ({ name, ...opts }) => {
  const m = useMat(name, opts);
  return <primitive object={m} attach="material" />;
};

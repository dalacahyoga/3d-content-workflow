// Palet "clean explainer 3D" channel + stylize(): mewarnai ulang model dari sumber mana pun ke palet yang sama,
// supaya rumah, mobil, perabot, dan karakter dari paket berbeda tampil seragam.
import * as THREE from 'three';

/** Warna material (dipakai stylize & komponen library). Selaras dengan konvensi Cinematic. */
export const HOUSE = {
  shell: '#ece9e2', // putih hangat (bodi utama)
  light: '#cbc6bd',
  mid: '#8f949b',
  dark: '#2b2d31', // panel gelap
  counter: '#1a1d22', // meja/lantai
  chrome: '#d6dade',
  wood: '#a8835f',
  roof: '#9a5a47',
  glass: '#6f8fb0',
  leaf: '#6e9160',
  leafLight: '#9cc08a',
  skin: '#d8b598',
  road: '#555a68', // aspal (abu kebiruan)
} as const;

/** Warna aksen bercahaya (pakai toneMapped={false}); TIDAK dipakai stylize. */
export const ACCENT = {
  heat: '#ff8a1f',
  heatDeep: '#ff6a1a',
  electric: '#4fb3ff',
  electricSoft: '#5cc0ff',
  ok: '#3dff7a',
  water: '#5cc0ff',
} as const;

// ---- Pemetaan warna ke palet terdekat (ruang OKLab; bobot warna 3× supaya hijau tetap hijau, oranye → kayu) ----
type Lab = [number, number, number];
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function oklab(r: number, g: number, b: number): Lab {
  const [R, G, B] = [toLin(r), toLin(g), toLin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
// Baca hex langsung sebagai sRGB (THREE.Color menyimpan nilai linear, jadi jangan dipakai di sini).
const PALETTE = Object.values(HOUSE).map((hex) => {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as readonly [number, number, number];
  return { rgb, lab: oklab(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255) };
});
const memo = new Map<number, readonly [number, number, number]>();
/** sRGB 0–255 → warna palet terdekat (0–255). */
export function nearestHouse(r: number, g: number, b: number) {
  const key = (r << 16) | (g << 8) | b;
  const hit = memo.get(key);
  if (hit) return hit;
  const p = oklab(r / 255, g / 255, b / 255);
  let best = PALETTE[0];
  let bd = Infinity;
  for (const c of PALETTE) {
    const d = (p[0] - c.lab[0]) ** 2 + 3 * ((p[1] - c.lab[1]) ** 2 + (p[2] - c.lab[2]) ** 2);
    if (d < bd) [bd, best] = [d, c];
  }
  memo.set(key, best.rgb);
  return best.rgb;
}

// ---- Tekstur & material ---------------------------------------------------------------------
const texMemo = new WeakMap<object, THREE.Texture>();
function stylizeTexture(tex: THREE.Texture) {
  const img = tex.image as CanvasImageSource & { width: number; height: number };
  const cached = texMemo.get(img as object);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    const [r, gg, b] = nearestHouse(d.data[i], d.data[i + 1], d.data[i + 2]);
    d.data[i] = r;
    d.data[i + 1] = gg;
    d.data[i + 2] = b;
  }
  g.putImageData(d, 0, 0);
  const out = new THREE.CanvasTexture(c);
  out.flipY = tex.flipY;
  out.colorSpace = THREE.SRGBColorSpace;
  out.magFilter = THREE.NearestFilter; // atlas palet: jangan blur antar-petak warna
  out.minFilter = THREE.NearestFilter;
  out.generateMipmaps = false;
  out.wrapS = tex.wrapS;
  out.wrapT = tex.wrapT;
  texMemo.set(img as object, out);
  return out;
}

const matMemo = new WeakMap<THREE.Material, THREE.Material>();
/** Material sumber → material "clay satin" berpalet rumah. */
export function stylizeMaterial(src: THREE.Material, tint?: string): THREE.Material {
  if (!tint) {
    const hit = matMemo.get(src);
    if (hit) return hit;
  }
  const s = src as THREE.MeshStandardMaterial;
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.5, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.45 });
  if (tint) m.color.set(tint);
  else if (s.map?.image) m.map = stylizeTexture(s.map);
  else if (s.color) {
    const c = { r: 0, g: 0, b: 0 };
    s.color.getRGB(c, THREE.SRGBColorSpace);
    const [r, g, b] = nearestHouse(Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255));
    m.color.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
  }
  m.transparent = s.transparent;
  m.opacity = s.opacity;
  m.side = s.side;
  if (!tint) matMemo.set(src, m);
  return m;
}

/** Ganti semua material di objek (in place) + aktifkan bayangan. */
export function stylize(root: THREE.Object3D, tint?: string) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => stylizeMaterial(m, tint)) : stylizeMaterial(mesh.material, tint);
  });
  return root;
}

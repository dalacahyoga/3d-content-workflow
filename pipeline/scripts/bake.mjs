// Bengkel aset Blender: bake ambient occlusion ke model GLB/glTF di assets/ (Blender headless, Cycles GPU Metal).
// Contoh:
//   npm run bake -- models/<folder>/<nama>.glb
//   npm run bake -- models/<folder>/<nama>.glb --distance 0.3 --res 2048
// Hasil: assets/models/baked/<path yang sama>.glb (file asli tidak diubah). Pakai di adegan:
//   <GltfModel file="models/baked/<folder>/<nama>.glb" size={8} ao={1.8} />
// Butuh Blender (brew install --cask blender). Opsi lain diteruskan ke pipeline/blender/bake_ao.py
// (--samples, --blur, --no-ground, --smooth DEG, --bevel F, --cpu). Hanya model statis (tanpa animasi).
// Jangan jalankan bersamaan dengan render Remotion (RAM 8GB).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, run } from '../lib/util.mjs';

const [input, ...rest] = process.argv.slice(2);
if (!input) throw new Error('Isi path model relatif ke assets/, mis. models/<folder>/<nama>.glb');
const rel = input.replace(/^assets\//, '');
const src = path.join(ROOT, 'assets', rel);
if (!fs.existsSync(src)) throw new Error(`Model tidak ditemukan: assets/${rel}`);
if (rel.startsWith('models/baked/')) throw new Error('Model ini sudah hasil bake; bake dari file aslinya');

const outRel = path.join('models/baked', rel.replace(/^models\//, '')).replace(/\.gltf$/, '.glb');
const out = path.join(ROOT, 'assets', outRel);
fs.mkdirSync(path.dirname(out), { recursive: true });

const blender = ['/opt/homebrew/bin/blender', '/Applications/Blender.app/Contents/MacOS/Blender'].find((p) => fs.existsSync(p));
if (!blender) throw new Error('Blender belum terpasang: brew install --cask blender');

await run(blender, ['-b', '--factory-startup', '-P', path.join(ROOT, 'pipeline/blender/bake_ao.py'), '--', src, out, ...rest]);
if (!fs.existsSync(out)) throw new Error('Bake gagal (lihat log Blender di atas)');
console.log(`✓ assets/${outRel}  →  <GltfModel file="${outRel}" … ao={1.8} />`);

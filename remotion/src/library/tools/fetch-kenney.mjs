// Unduh paket CC0 Kenney (kenney.nl), salin model terpilih ke assets/library/kenney/, catat di CREDITS.json,
// dan tulis assets/library/manifest.json (dibaca komponen <Asset id="..."> dan agent storyboard).
// Jalankan dari folder remotion/:  node src/library/tools/fetch-kenney.mjs
// Menambah aset: tambah nama file ke SELECTION di bawah lalu jalankan ulang (paket yang sudah diunduh dipakai ulang).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const ASSETS = path.join(ROOT, 'assets');
const OUT = path.join(ASSETS, 'library/kenney');
const CACHE = path.join(os.homedir(), '.cache/mediaworkflow-kenney');

// kategori → { kit: [nama model] }. Nama tanpa ekstensi, persis seperti di paket Kenney.
export const SELECTION = {
  // mini-characters (manekin Kenney) sengaja dihapus: tokoh manusia dibuat sendiri di library/.
  buildings: {
    'city-kit-suburban': ['building-type-a', 'building-type-c', 'building-type-h', 'building-type-m', 'fence', 'tree-large'],
    'city-kit-commercial': ['building-a', 'building-c', 'building-skyscraper-a', 'building-skyscraper-c', 'low-detail-building-a'],
  },
  road: {
    'city-kit-roads': ['road-straight', 'road-crossroad', 'road-bend', 'road-intersection', 'road-crossing', 'light-square', 'light-curved',
      'electricity-pole', 'electricity-wires', 'construction-cone', 'construction-barrier', 'road-sign-stop'],
  },
  vehicles: { 'car-kit': ['sedan', 'suv', 'van', 'truck', 'taxi', 'ambulance', 'delivery', 'police'] },
  furniture: {
    'furniture-kit': ['table', 'tableRound', 'desk', 'chair', 'chairDesk', 'loungeSofa', 'bedDouble', 'kitchenFridge', 'kitchenStove',
      'kitchenMicrowave', 'kitchenSink', 'kitchenCabinet', 'washer', 'televisionModern', 'laptop', 'computerScreen', 'lampRoundTable', 'ceilingFan', 'pottedPlant'],
  },
  nature: { 'nature-kit': ['tree_default', 'tree_oak', 'tree_pineRoundA', 'plant_bushLarge', 'grass_large', 'rock_largeA'] },
  industry: { 'factory-kit': ['conveyor', 'conveyor-long', 'cog-a', 'cog-b', 'crane', 'hopper-round', 'box-large', 'lever-double'] },
};

function cookieFetch(jar) {
  return async (url, opts = {}) => {
    const res = await fetch(url, { ...opts, headers: { 'User-Agent': 'Mozilla/5.0', Cookie: [...jar].join('; '), ...(opts.headers ?? {}) }, redirect: 'follow' });
    for (const c of res.headers.getSetCookie?.() ?? []) jar.add(c.split(';')[0]);
    return res;
  };
}

async function downloadKit(kit) {
  const dir = path.join(CACHE, kit);
  if (fs.existsSync(path.join(dir, 'License.txt')) || fs.existsSync(path.join(dir, 'Models'))) return dir;
  const get = cookieFetch(new Set());
  const page = await (await get(`https://kenney.nl/assets/${kit}`)).text();
  const id = page.match(/data-download-id='([0-9a-f]+)'/)?.[1];
  if (!id) throw new Error(`download-id tidak ditemukan untuk ${kit}`);
  const { url } = await (await get(`https://kenney.nl/download-link/${id}`, { headers: { Referer: `https://kenney.nl/assets/${kit}` } })).json();
  if (!url) throw new Error(`link unduhan kosong untuk ${kit}`);
  const zip = path.join(CACHE, `${kit}.zip`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(zip, Buffer.from(await (await get(url)).arrayBuffer()));
  execFileSync('unzip', ['-qo', zip, '-d', dir]);
  fs.rmSync(zip);
  console.log(`↓ ${kit}`);
  return dir;
}

function findModel(kitDir, name) {
  for (const sub of ['GLB format', 'GLTF format']) {
    const p = path.join(kitDir, 'Models', sub, `${name}.glb`);
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Model tidak ditemukan: ${name} di ${kitDir}`);
}

/** Baca isi glb: animasi + apakah memakai tekstur eksternal. */
function inspectGlb(file) {
  const b = fs.readFileSync(file);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  return { animations: (json.animations ?? []).map((a) => a.name), images: (json.images ?? []).map((i) => i.uri).filter(Boolean) };
}

const manifest = { _note: 'Bank aset 3D (CC0, Kenney). Pakai <Asset id="..."/> dari remotion/src/library. Dibuat oleh tools/fetch-kenney.mjs — jangan edit manual.', assets: [] };
for (const [category, kits] of Object.entries(SELECTION)) {
  for (const [kit, names] of Object.entries(kits)) {
    const kitDir = await downloadKit(kit);
    const dest = path.join(OUT, kit);
    fs.mkdirSync(dest, { recursive: true });
    for (const name of names) {
      const src = findModel(kitDir, name);
      fs.copyFileSync(src, path.join(dest, `${name}.glb`));
      const info = inspectGlb(src);
      for (const img of info.images) {
        fs.mkdirSync(path.dirname(path.join(dest, img)), { recursive: true });
        fs.copyFileSync(path.join(path.dirname(src), img), path.join(dest, img));
      }
      manifest.assets.push({ id: `${kit}/${name}`, category, file: `library/kenney/${kit}/${name}.glb`, animations: info.animations });
    }
  }
}
fs.writeFileSync(path.join(ASSETS, 'library/manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
// Salinan TypeScript untuk komponen (impor sinkron: aset ikut render pertama, tanpa race dengan delayRender).
fs.writeFileSync(
  path.join(ROOT, 'remotion/src/library/manifest.ts'),
  `// Dibuat otomatis oleh tools/fetch-kenney.mjs — jangan edit manual.\nexport type LibraryAsset = { id: string; category: string; file: string; animations: string[] };\nexport const LIBRARY: LibraryAsset[] = ${JSON.stringify(manifest.assets, null, 2)};\n`,
);

// CREDITS.json: satu entri per paket (semua CC0), tidak menduplikasi entri lama.
const creditsFile = path.join(ASSETS, 'CREDITS.json');
const credits = JSON.parse(fs.readFileSync(creditsFile, 'utf8'));
for (const kit of new Set(Object.values(SELECTION).flatMap((k) => Object.keys(k)))) {
  const id = `kenney-${kit}`;
  if (credits.some((c) => c.id === id)) continue;
  credits.push({ id, type: 'model', source: `https://kenney.nl/assets/${kit}`, license: 'CC0', author: 'Kenney (kenney.nl)', path: `library/kenney/${kit}/` });
}
fs.writeFileSync(creditsFile, JSON.stringify(credits, null, 2) + '\n');
console.log(`✓ ${manifest.assets.length} model → assets/library/kenney, manifest.json & CREDITS.json diperbarui`);

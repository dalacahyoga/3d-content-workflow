// Cari & unduh model 3D CC0 dari Poly Haven dan Kenney (dipakai Scene Builder dan manusia).
//   npm run find-asset -- search kitchen sink       cari (pakai kata bahasa Inggris)
//   npm run find-asset -- get polyhaven <id>        unduh model Poly Haven → assets/models/<id>/
//   npm run find-asset -- get kenney <kit>/<nama>    salin model Kenney → assets/models/kenney/<kit>/
//   npm run find-asset -- kits                       daftar paket Kenney yang sudah ter-cache
// Paket Kenney baru diunduh otomatis saat `get kenney` kalau belum ada di cache (~/.cache/mediaworkflow-kenney).
// Semua model CC0; sumber & lisensi dicatat di assets/CREDITS.json. Pakai di adegan: <GltfModel file="<path>" size={...} />
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ASSETS, PIPELINE_DIR, readJson, writeJson } from '../lib/util.mjs';

const CACHE = path.join(os.homedir(), '.cache', 'mediaworkflow-kenney');
const [cmd, ...rest] = process.argv.slice(2);

function credit(entry) {
  const f = path.join(ASSETS, 'CREDITS.json');
  const list = fs.existsSync(f) ? readJson(f) : [];
  if (!list.some((c) => c.id === entry.id)) list.push(entry);
  writeJson(f, list);
}

// ---- Kenney ------------------------------------------------------------------------------
function kenneyModels() {
  if (!fs.existsSync(CACHE)) return [];
  // Paket Kenney menyimpan .glb di "GLB format" atau "GLTF format" (tergantung paket).
  return fs.readdirSync(CACHE).flatMap((kit) => {
    const names = new Set();
    for (const sub of ['GLB format', 'GLTF format']) {
      const dir = path.join(CACHE, kit, 'Models', sub);
      if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (f.endsWith('.glb')) names.add(f.replace(/\.glb$/, ''));
    }
    return [...names].map((name) => ({ kit, name }));
  });
}

async function downloadKit(kit) {
  const dir = path.join(CACHE, kit);
  if (fs.existsSync(path.join(dir, 'Models'))) return dir;
  const jar = new Set();
  const get = async (url, opts = {}) => {
    const res = await fetch(url, { ...opts, headers: { 'User-Agent': 'Mozilla/5.0', Cookie: [...jar].join('; '), ...(opts.headers ?? {}) }, redirect: 'follow' });
    for (const c of res.headers.getSetCookie?.() ?? []) jar.add(c.split(';')[0]);
    return res;
  };
  const page = await get(`https://kenney.nl/assets/${kit}`);
  if (!page.ok) throw new Error(`Paket Kenney "${kit}" tidak ditemukan (HTTP ${page.status}). Cek nama paket di https://kenney.nl/assets`);
  const id = (await page.text()).match(/data-download-id='([0-9a-f]+)'/)?.[1];
  if (!id) throw new Error(`Tidak bisa menemukan link unduhan untuk paket "${kit}"`);
  const { url } = await (await get(`https://kenney.nl/download-link/${id}`, { headers: { Referer: `https://kenney.nl/assets/${kit}` } })).json();
  const zip = path.join(CACHE, `${kit}.zip`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(zip, Buffer.from(await (await get(url)).arrayBuffer()));
  execFileSync('unzip', ['-qo', zip, '-d', dir]);
  fs.rmSync(zip);
  return dir;
}

async function getKenney(ref) {
  const [kit, name] = String(ref ?? '').split('/');
  if (!kit || !name) throw new Error('Format: get kenney <kit>/<nama>, misalnya furniture-kit/kitchenSink');
  const kitDir = await downloadKit(kit);
  const src = ['GLB format', 'GLTF format'].map((s) => path.join(kitDir, 'Models', s, `${name}.glb`)).find((p) => fs.existsSync(p));
  if (!src) throw new Error(`Model "${name}" tidak ada di paket ${kit}. Jalankan "search" dulu.`);
  const dest = path.join(ASSETS, 'models', 'kenney', kit);
  fs.mkdirSync(dest, { recursive: true });
  fs.copyFileSync(src, path.join(dest, `${name}.glb`));
  // Tekstur eksternal (kalau ada) ikut disalin.
  const b = fs.readFileSync(src);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  for (const img of (json.images ?? []).map((i) => i.uri).filter(Boolean)) {
    fs.mkdirSync(path.dirname(path.join(dest, img)), { recursive: true });
    fs.copyFileSync(path.join(path.dirname(src), img), path.join(dest, img));
  }
  credit({ id: `kenney-${kit}`, type: 'model', source: `https://kenney.nl/assets/${kit}`, license: 'CC0', author: 'Kenney (kenney.nl)', path: `models/kenney/${kit}/` });
  console.log(`✓ models/kenney/${kit}/${name}.glb  →  <GltfModel file="models/kenney/${kit}/${name}.glb" size={…} />`);
}

// ---- Poly Haven ----------------------------------------------------------------------------
async function polyhavenModels() {
  const res = await fetch('https://api.polyhaven.com/assets?t=models');
  if (!res.ok) throw new Error(`Poly Haven API ${res.status}`);
  const d = await res.json();
  return Object.entries(d).map(([id, v]) => ({ id, name: v.name, text: [id, v.name, ...(v.tags ?? []), ...(v.categories ?? [])].join(' ').toLowerCase(), categories: (v.categories ?? []).slice(0, 3) }));
}

async function getPolyhaven(id) {
  if (!id) throw new Error('Format: get polyhaven <id>');
  execFileSync('node', [path.join(PIPELINE_DIR, 'scripts', 'polyhaven.mjs'), '--model', id], { stdio: 'inherit' });
  console.log(`→ <GltfModel file="models/${id}/${id}.gltf" size={…} />`);
}

// ---- Perintah --------------------------------------------------------------------------------
if (cmd === 'search') {
  const words = rest.map((w) => w.toLowerCase()).filter(Boolean);
  if (!words.length) throw new Error('Isi kata kunci (bahasa Inggris), misalnya: search kitchen sink');
  const match = (t) => words.some((w) => t.includes(w));
  const kenney = kenneyModels().filter((m) => match(`${m.kit} ${m.name}`.toLowerCase().replace(/[-_]/g, ' ') + ' ' + m.name.toLowerCase()));
  let ph = [];
  try {
    ph = (await polyhavenModels()).filter((m) => match(m.text));
  } catch (e) {
    console.log(`(Poly Haven tidak bisa diakses: ${e.message})`);
  }
  const have = (p) => fs.existsSync(path.join(ASSETS, p));
  console.log(`Kenney (${kenney.length}, gaya low-poly rapi):`);
  for (const m of kenney.slice(0, 30)) console.log(`  kenney ${m.kit}/${m.name}${have(`models/kenney/${m.kit}/${m.name}.glb`) || have(`library/kenney/${m.kit}/${m.name}.glb`) ? '  [sudah ada]' : ''}`);
  console.log(`Poly Haven (${ph.length}, gaya realistis):`);
  for (const m of ph.slice(0, 20)) console.log(`  polyhaven ${m.id}  (${m.name}; ${m.categories.join(', ')})${have(`models/${m.id}`) ? '  [sudah ada]' : ''}`);
  if (!kenney.length && !ph.length) console.log('Tidak ketemu. Coba sinonim bahasa Inggris lain, atau buat dari bentuk dasar di kode.');
} else if (cmd === 'get' && rest[0] === 'kenney') {
  await getKenney(rest[1]);
} else if (cmd === 'get' && rest[0] === 'polyhaven') {
  await getPolyhaven(rest[1]);
} else if (cmd === 'kits') {
  const kits = fs.existsSync(CACHE) ? fs.readdirSync(CACHE).filter((k) => fs.existsSync(path.join(CACHE, k, 'Models'))) : [];
  console.log(kits.join('\n') || '(belum ada paket ter-cache)');
} else {
  console.log('Pakai: search <kata…> | get kenney <kit>/<nama> | get polyhaven <id> | kits');
}

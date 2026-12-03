// Download aset CC0 dari Poly Haven (tanpa login): model 3D (glTF + tekstur) atau HDRI (pencahayaan studio).
// Contoh: npm run polyhaven -- --model wooden_bowl_01 [--res 1k]
//         npm run polyhaven -- --hdri brown_photostudio_02
// Daftar aset: https://polyhaven.com/models  ·  https://polyhaven.com/hdris
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { ASSETS, readJson, writeJson } from '../lib/util.mjs';

const { values: o } = parseArgs({ options: { model: { type: 'string' }, hdri: { type: 'string' }, res: { type: 'string', default: '1k' } } });
if (!o.model && !o.hdri) throw new Error('Isi --model <id> atau --hdri <id>');

async function get(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}

const id = o.model ?? o.hdri;
const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
let saved;
if (o.model) {
  const g = files.gltf?.[o.res]?.gltf;
  if (!g) throw new Error(`Model ${id} tidak punya glTF ${o.res}`);
  const dir = path.join(ASSETS, 'models', id);
  await get(g.url, path.join(dir, `${id}.gltf`));
  for (const [rel, f] of Object.entries(g.include ?? {})) await get(f.url, path.join(dir, rel));
  saved = path.join(dir, `${id}.gltf`);
} else {
  const h = files.hdri?.[o.res]?.hdr;
  if (!h) throw new Error(`HDRI ${id} tidak punya resolusi ${o.res}`);
  saved = path.join(ASSETS, 'hdri', `${id}_${o.res}.hdr`);
  await get(h.url, saved);
}

// Catat sumber & lisensi (semua Poly Haven CC0, tanpa kewajiban atribusi)
const credits = path.join(ASSETS, 'CREDITS.json');
const list = fs.existsSync(credits) ? readJson(credits) : [];
if (!list.some((c) => c.id === id)) list.push({ id, type: o.model ? 'model' : 'hdri', source: `https://polyhaven.com/a/${id}`, license: 'CC0' });
writeJson(credits, list);
console.log(`✓ ${saved}`);

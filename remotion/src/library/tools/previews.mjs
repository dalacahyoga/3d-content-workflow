// Buat thumbnail untuk halaman Aset di dashboard → assets/previews/{scenes,library,models,hdri,showcase}/*
//   adegan   : still frame tengah tiap komposisi di catalog.json (props default)
//   library  : tiap aset bank via komposisi AssetThumb (palet rumah, sama persis dengan di video)
//   models   : glTF di assets/models via AssetThumb (warna asli)
//   hdri     : ffmpeg dari .hdr
//   showcase : etalase remotion/showcase.json (set kit, latar, ruangan) → klip <id>.mp4 4 detik + poster <id>.jpg
// Jalankan dari root: npm run previews  (default: hanya yang belum ada + adegan yang filenya berubah; `-- --force` = render ulang semua)
// Filter: `-- --only scenes,library` (scenes | library | models | hdri | showcase)
import { bundle } from '@remotion/bundler';
import { getCompositions, renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const ASSETS = path.join(ROOT, 'assets');
const OUT = path.join(ASSETS, 'previews');
const args = process.argv.slice(2);
const force = args.includes('--force');
const onlyArg = args[args.indexOf('--only') + 1];
const only = args.includes('--only') && onlyArg ? new Set(onlyArg.split(',')) : null;
const want = (k) => !only || only.has(k);

/** Nama file thumbnail aset: "car-kit/sedan" → "car-kit__sedan.jpg" (dipakai juga oleh dashboard). */
const fileName = (id) => `${id.replaceAll('/', '__')}.jpg`;
const todo = (file) => force || !fs.existsSync(file);

const jobs = [];
const SHOWCASE_SEC = 4; // panjang klip etalase (detik)
/** File sumber tiap komposisi, dibaca dari Root.tsx: id="X" component={Comp} + import { Comp } from './scenes/File'. */
function sceneSources() {
  const root = fs.readFileSync(path.join(ROOT, 'remotion/src/Root.tsx'), 'utf8');
  const imports = Object.fromEntries([...root.matchAll(/import\s*\{([^}]+)\}\s*from\s*'(\.[^']+)'/g)].flatMap(([, names, from]) =>
    names.split(',').map((n) => [n.trim(), path.join(ROOT, 'remotion/src', `${from}.tsx`)])));
  return Object.fromEntries([...root.matchAll(/id="([^"]+)"\s*component=\{(\w+)\}/g)].map(([, id, comp]) => [id, imports[comp]]));
}
/** File sumber + file lokal yang diimpornya langsung (mis. demo/DapurDemo.tsx → library/kit.tsx). */
function withImports(src) {
  if (!src || !fs.existsSync(src)) return [];
  const code = fs.readFileSync(src, 'utf8');
  const deps = [...code.matchAll(/from\s+'(\.[^']+)'/g)]
    .map(([, rel]) => ['.tsx', '.ts'].map((ext) => path.resolve(path.dirname(src), rel + ext)).find((f) => fs.existsSync(f)))
    .filter(Boolean);
  return [src, ...deps];
}
/** Belum ada preview, atau file adegannya (atau file yang diimpornya langsung) diubah setelah preview dibuat. */
const stale = (out, src) => todo(out) || withImports(src).some((f) => fs.statSync(f).mtimeMs > fs.statSync(out).mtimeMs);

if (want('scenes')) {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'remotion/catalog.json'), 'utf8'));
  const src = sceneSources();
  for (const c of catalog.compositions ?? []) {
    if (!src[c.id]) continue; // ada di katalog tapi belum terdaftar di Root.tsx
    const out = path.join(OUT, 'scenes', `${c.id}.jpg`);
    if (stale(out, src[c.id])) jobs.push({ comp: c.id, out, scale: 0.4, mid: true });
  }
  // Adegan manual (gaya realistis, sengaja tidak di catalog.json): yang dipakai storyboard video mana pun.
  const inCatalog = new Set((catalog.compositions ?? []).map((c) => c.id));
  const used = new Set();
  for (const v of fs.readdirSync(path.join(ROOT, 'videos'))) {
    const f = path.join(ROOT, 'videos', v, 'storyboard.json');
    if (!fs.existsSync(f)) continue;
    try { for (const sh of JSON.parse(fs.readFileSync(f, 'utf8')).shots ?? []) if (sh.remotion?.composition) used.add(sh.remotion.composition); } catch {}
  }
  for (const id of used) {
    if (inCatalog.has(id) || !src[id]) continue;
    const out = path.join(OUT, 'scenes', `${id}.jpg`);
    if (stale(out, src[id])) jobs.push({ comp: id, out, scale: 0.4, mid: true });
  }
}
if (want('library')) {
  const manifest = JSON.parse(fs.readFileSync(path.join(ASSETS, 'library/manifest.json'), 'utf8'));
  for (const a of manifest.assets ?? []) {
    const out = path.join(OUT, 'library', fileName(a.id));
    if (todo(out)) jobs.push({ comp: 'AssetThumb', out, scale: 0.5, props: { id: a.id, anim: a.animations?.includes('idle') ? 'idle' : undefined } });
  }
}
if (want('models') && fs.existsSync(path.join(ASSETS, 'models'))) {
  for (const dir of fs.readdirSync(path.join(ASSETS, 'models')).filter((d) => !d.startsWith('.'))) {
    const gltf = fs.readdirSync(path.join(ASSETS, 'models', dir)).find((f) => /\.(gltf|glb)$/i.test(f));
    const out = path.join(OUT, 'models', `${dir}.jpg`);
    if (gltf && todo(out)) jobs.push({ comp: 'AssetThumb', out, scale: 0.5, props: { model: `models/${dir}/${gltf}` } });
  }
}

// Etalase (remotion/showcase.json): set kit, latar, ruangan → klip mp4 pendek (loop) + poster jpg.
if (want('showcase')) {
  const showcaseFile = path.join(ROOT, 'remotion/showcase.json');
  const showcase = fs.existsSync(showcaseFile) ? JSON.parse(fs.readFileSync(showcaseFile, 'utf8')) : { items: [] };
  const src = sceneSources();
  for (const it of showcase.items ?? []) {
    if (!src[it.comp]) continue;
    const out = path.join(OUT, 'showcase', `${it.id}.mp4`);
    const props = { durationSec: SHOWCASE_SEC, ...it.props };
    // render ulang kalau klip belum ada, file komponennya lebih baru, atau props item berubah (dicatat di <id>.props.json)
    const sidecar = out.replace(/\.mp4$/, '.props.json');
    const sig = JSON.stringify({ comp: it.comp, props });
    const propsBerubah = !fs.existsSync(sidecar) || fs.readFileSync(sidecar, 'utf8') !== sig;
    if (stale(out, src[it.comp]) || propsBerubah) {
      jobs.push({ comp: it.comp, out, scale: 0.3, video: true, props, sidecar, sig });
    }
  }
}

if (want('hdri') && fs.existsSync(path.join(ASSETS, 'hdri'))) {
  for (const f of fs.readdirSync(path.join(ASSETS, 'hdri')).filter((x) => /\.hdr$/i.test(x))) {
    const out = path.join(OUT, 'hdri', `${f.replace(/\.hdr$/i, '')}.jpg`);
    if (!todo(out)) continue;
    fs.mkdirSync(path.dirname(out), { recursive: true });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(ASSETS, 'hdri', f), '-vf', 'scale=640:-2,format=yuvj420p', '-q:v', '4', out]);
    console.log(`✓ hdri/${path.basename(out)}`);
  }
}

if (!jobs.length) {
  console.log('Semua thumbnail sudah ada. Pakai --force untuk render ulang.');
  process.exit(0);
}

console.log(`Bundling Remotion… (${jobs.length} thumbnail)`);
const serveUrl = await bundle({ entryPoint: path.join(ROOT, 'remotion/src/index.ts'), publicDir: ASSETS });
const chromiumOptions = { gl: 'angle' };
const comps = await getCompositions(serveUrl, { chromiumOptions });
let ok = 0;
for (const [i, j] of jobs.entries()) {
  try {
    const composition = j.props ? await selectComposition({ serveUrl, id: j.comp, inputProps: j.props, chromiumOptions }) : comps.find((c) => c.id === j.comp);
    if (!composition) throw new Error(`komposisi ${j.comp} tidak ada di Root.tsx`);
    fs.mkdirSync(path.dirname(j.out), { recursive: true });
    const inputProps = j.props ?? composition.defaultProps;
    if (j.video) {
      // klip ditulis ke file sementara dulu supaya klip lama tetap utuh kalau render gagal
      const tmp = j.out.replace(/\.mp4$/, '.tmp.mp4');
      await renderMedia({ serveUrl, composition, inputProps, codec: 'h264', crf: 30, muted: true, scale: j.scale, outputLocation: tmp, chromiumOptions, concurrency: 2, overwrite: true });
      fs.renameSync(tmp, j.out);
    }
    await renderStill({
      serveUrl,
      composition,
      inputProps,
      output: j.video ? j.out.replace(/\.mp4$/, '.jpg') : j.out,
      frame: j.mid || j.video ? Math.floor(composition.durationInFrames / 2) : 0,
      imageFormat: 'jpeg',
      jpegQuality: 82,
      scale: j.scale,
      chromiumOptions,
      overwrite: true,
    });
    if (j.sidecar) fs.writeFileSync(j.sidecar, j.sig);
    ok++;
    console.log(`✓ [${i + 1}/${jobs.length}] ${path.relative(OUT, j.out)}`);
  } catch (e) {
    console.error(`✗ [${i + 1}/${jobs.length}] ${path.relative(OUT, j.out)}: ${e.message}`);
  }
}
console.log(`Selesai: ${ok}/${jobs.length} thumbnail di assets/previews/`);

// Library aset: adegan Remotion (catalog.json), etalase karakter & set (showcase.json), model 3D, HDRI, SFX, sampel suara, kredit lisensi.
import fs from 'node:fs';
import path from 'node:path';
import { gayaOf } from '@/lib/gaya';
import { ROOT, listVideos, readJson } from '@/lib/store';

const A = path.join(ROOT, 'assets');

function dirSize(p: string): number {
  if (!fs.existsSync(p)) return 0;
  const st = fs.statSync(p);
  if (st.isFile()) return st.size;
  return fs.readdirSync(p).reduce((s, f) => s + dirSize(path.join(p, f)), 0);
}
const list = (sub: string, filter: (f: string) => boolean = () => true) => {
  const d = path.join(A, sub);
  return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => !f.startsWith('.') && filter(f)).map((name) => ({ name, path: `${sub}/${name}`, size: dirSize(path.join(d, name)) })) : [];
};

/** Thumbnail di assets/previews/<kind>/<nama>.jpg (dibuat `npm run previews`), atau null kalau belum ada. */
const preview = (kind: string, name: string) => {
  const rel = `previews/${kind}/${name.replaceAll('/', '__')}.jpg`;
  return fs.existsSync(path.join(A, rel)) ? rel : null;
};

type ShowcaseItem = { id: string; group: string; title: string; subtitle?: string; comp: string; props: Record<string, unknown>; usage?: string };

/** Etalase remotion/showcase.json (karakter, gerak, set kit, latar): klip previews/showcase/<id>.mp4 + poster .jpg. */
function showcase() {
  const items = readJson<{ items?: ShowcaseItem[] }>(path.join(ROOT, 'remotion', 'showcase.json'), {}).items ?? [];
  return items.map((x) => {
    const video = `previews/showcase/${x.id}.mp4`;
    return { ...x, preview: preview('showcase', x.id), video: fs.existsSync(path.join(A, video)) ? video : null };
  });
}

type Pakai = { id: string; gaya: string };
type Sb = { shots?: { remotion?: { composition?: string } }[]; sfx?: { name?: string; file?: string }[]; ambience?: { file?: string } | { file?: string }[] | null };

/** Pemakaian aset per video dari storyboard: adegan (composition), SFX (name/file), suasana (ambience). */
function pemakaian() {
  const scenes: Record<string, Pakai[]> = {};
  const sfx: Record<string, Pakai[]> = {};
  const ambience = new Set<string>();
  const add = (m: Record<string, Pakai[]>, k: string, v: Pakai) => { if (!(m[k] ??= []).some((x) => x.id === v.id)) m[k].push(v); };
  for (const v of listVideos()) {
    const sb = readJson<Sb | null>(path.join(ROOT, 'videos', v.id, 'storyboard.json'), null);
    if (!sb) continue;
    const pk = { id: v.id, gaya: gayaOf(v) };
    for (const sh of sb.shots ?? []) if (sh.remotion?.composition) add(scenes, sh.remotion.composition, pk);
    for (const x of sb.sfx ?? []) { const n = x.file ? path.basename(x.file) : x.name ? `${x.name}.mp3` : ''; if (n) add(sfx, n, pk); }
    const amb = Array.isArray(sb.ambience) ? sb.ambience : sb.ambience ? [sb.ambience] : [];
    for (const x of amb) if (x.file) { const n = path.basename(x.file); ambience.add(n); add(sfx, n, pk); }
  }
  return { scenes, sfx, ambience };
}

export async function GET() {
  const catalog = readJson<{ compositions?: unknown[]; reusableParts?: string[] }>(path.join(ROOT, 'remotion', 'catalog.json'), {});
  const scenes = fs.existsSync(path.join(ROOT, 'remotion', 'src', 'scenes')) ? fs.readdirSync(path.join(ROOT, 'remotion', 'src', 'scenes')).filter((f) => f.endsWith('.tsx')) : [];
  const library = fs.existsSync(path.join(ROOT, 'remotion', 'src', 'library')) ? fs.readdirSync(path.join(ROOT, 'remotion', 'src', 'library')).filter((f) => /\.tsx?$/.test(f)) : [];
  const pakai = pemakaian();
  const inCatalog = new Set(((catalog.compositions ?? []) as { id: string }[]).map((c) => c.id));
  return Response.json({
    compositions: [
      ...((catalog.compositions ?? []) as { id: string }[]).map((c) => ({ ...c, preview: preview('scenes', c.id), dipakai: pakai.scenes[c.id] ?? [] })),
      // adegan manual (gaya realistis, tidak di catalog.json supaya tidak dipilih agent) tetap ditampilkan
      ...Object.entries(pakai.scenes)
        .filter(([id]) => !inCatalog.has(id))
        .map(([id, vids]) => ({ id, topic: listVideos().find((v) => v.id === vids[0].id)?.topic ?? vids[0].id, description: 'Adegan manual (ditulis lewat sesi Claude Code, tidak ada di catalog.json sehingga tidak dipilih agent).', props: {}, manual: true, preview: preview('scenes', id), dipakai: vids })),
    ],
    parts: catalog.reusableParts ?? [],
    sceneFiles: scenes,
    libraryFiles: library,
    models: list('models').map((m) => ({ ...m, preview: preview('models', m.name) })),
    library: (readJson<{ assets?: { id: string; category: string; file: string; animations?: string[] }[] }>(path.join(A, 'library', 'manifest.json'), {}).assets ?? []).map((x) => ({ ...x, preview: preview('library', x.id) })),
    showcase: showcase(),
    hdri: list('hdri').map((h) => ({ ...h, preview: preview('hdri', h.name.replace(/\.hdr$/i, '')) })),
    sfx: list('sfx', (f) => /\.(mp3|wav)$/i.test(f)).map((f) => ({ ...f, dipakai: pakai.sfx[f.name] ?? [], suasana: pakai.ambience.has(f.name) || /ambience|room-tone/i.test(f.name) })),
    voices: list('voice-samples', (f) => /\.(mp3|wav)$/i.test(f)),
    credits: readJson<unknown[]>(path.join(A, 'CREDITS.json'), []),
  });
}

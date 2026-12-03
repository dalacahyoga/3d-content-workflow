// Status efek suara (SFX) sebuah video: file ada? kata pemicu ada di narasi?
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './store';

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').replace(/(.)\1+/g, '$1');
/** Sama dengan matchWord di pipeline/lib/text.mjs (toleran huruf berulang & akhiran). */
export function matchWord(token: string, wanted: string) {
  const a = norm(token);
  const b = norm(wanted);
  if (!a || !b) return false;
  if (a === b) return true;
  return b.length >= 4 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 3;
}

export type SfxEntry = { name: string; file: string; segment: string; word: string; prompt?: string; duration?: number; volume?: number };
export type SfxStatus = SfxEntry & { exists: boolean; triggerOk: boolean; url: string };

export function sfxStatus(sb: { sfx?: SfxEntry[]; segments?: { id: string; text: string }[] } | null): SfxStatus[] {
  const segs = Object.fromEntries((sb?.segments ?? []).map((s) => [s.id, s.text]));
  return (sb?.sfx ?? []).map((fx) => {
    const name = fx.name ?? path.basename(fx.file ?? '', '.mp3');
    const file = fx.file ?? `assets/sfx/${name}.mp3`;
    return {
      ...fx,
      name,
      file,
      exists: fs.existsSync(path.join(ROOT, file)),
      triggerOk: (segs[fx.segment] ?? '').split(/\s+/).some((t) => matchWord(t, fx.word)),
      url: `/api/assets-file/${file.replace(/^assets\//, '')}`,
    };
  });
}

export const freesoundReady = () => {
  const f = path.join(ROOT, 'pipeline', '.env');
  return fs.existsSync(f) && /^FREESOUND_API_KEY=.+$/m.test(fs.readFileSync(f, 'utf8'));
};

const normText = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/**
 * Segmen yang audio importnya (output/audio/<seg>.json → `text`) tidak sama lagi dengan teks segmen di storyboard,
 * biasanya karena script diubah setelah narasi diupload. Segmen tanpa audio import tidak dihitung.
 */
export function staleVoSegments(id: string, sb: { segments?: { id: string; text: string }[] } | null): string[] {
  return (sb?.segments ?? []).filter((s) => {
    const f = path.join(ROOT, 'videos', id, 'output', 'audio', `${s.id}.json`);
    if (!fs.existsSync(f)) return false;
    try {
      const meta = JSON.parse(fs.readFileSync(f, 'utf8')) as { text?: string };
      return typeof meta.text === 'string' && normText(meta.text) !== normText(s.text);
    } catch {
      return false;
    }
  }).map((s) => s.id);
}

/** Shot yang segmennya tidak ada lagi & segmen tanpa shot (script direvisi setelah storyboard dibuat). motion/assemble butuh keduanya cocok. */
export function shotSegmentGaps(sb: { shots?: { id: string; segment?: string }[]; segments?: { id: string }[] } | null) {
  const segIds = new Set((sb?.segments ?? []).map((s) => s.id));
  const shots = sb?.shots ?? [];
  if (!shots.length) return { orphanShots: [] as string[], emptySegments: [] as string[] };
  const used = new Set(shots.map((sh) => sh.segment));
  return {
    orphanShots: shots.filter((sh) => !segIds.has(sh.segment ?? '')).map((sh) => `${sh.id} (${sh.segment ?? '-'})`),
    emptySegments: [...segIds].filter((id) => !used.has(id)),
  };
}

export type ShotWord = { shot: string; prop: string; segment: string; word: string };
/** Sinkron animasi shot (`props.<x> = {"$word": {segment, word}}`) yang katanya tidak ada lagi di narasi segmen itu. motion gagal kalau ada. */
export function staleShotWords(sb: { shots?: { id: string; remotion?: { props?: Record<string, unknown> } }[]; segments?: { id: string; text: string }[] } | null): ShotWord[] {
  const segs = Object.fromEntries((sb?.segments ?? []).map((s) => [s.id, s.text]));
  const out: ShotWord[] = [];
  for (const sh of sb?.shots ?? []) {
    for (const [prop, v] of Object.entries(sh.remotion?.props ?? {})) {
      const w = (v as { $word?: { segment: string; word: string } } | null)?.$word;
      if (w && !(segs[w.segment] ?? '').split(/\s+/).some((t) => matchWord(t, w.word))) out.push({ shot: sh.id, prop, segment: w.segment, word: w.word });
    }
  }
  return out;
}

// Library efek suara (SFX): cari di internet (Freesound, CC0), generate AI (ElevenLabs) sebagai cadangan,
// dan siapkan semua SFX yang dibutuhkan sebuah video.
//
//   npm run sound -- search "water pouring"                     cari di Freesound (butuh FREESOUND_API_KEY)
//   npm run sound -- search "rain ambience" --min 20 --max 90  suasana panjang (untuk storyboard.ambience); get ... --max 90 juga
//   npm run sound -- get <freesoundId> --name flush             unduh dari Freesound → assets/sfx/flush.mp3
//   npm run sound -- gen pour --prompt "water pouring into glass" [--duration 2]   generate AI
//   npm run sound -- ensure --video <id>                        siapkan semua SFX di storyboard video:
//        cek kata pemicu (otomatis dibetulkan kalau ada kata mirip), lalu file yang belum ada → Freesound dulu, kalau gagal → ElevenLabs
//   npm run sound -- status --video <id>                        hanya laporan (tanpa mengunduh)
//
// Semua file dirapikan (potong hening di awal, maks durasi, normalisasi volume) & lisensinya dicatat di assets/CREDITS.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { soundEffect } from '../lib/eleven.mjs';
import { matchWord } from '../lib/text.mjs';
import { ASSETS, ROOT, loadEnv, loadStoryboard, readJson, run, videoDir, writeJson } from '../lib/util.mjs';

loadEnv();
const { positionals, values: o } = parseArgs({
  allowPositionals: true,
  options: {
    video: { type: 'string' },
    name: { type: 'string' },
    prompt: { type: 'string' },
    duration: { type: 'string' },
    min: { type: 'string' }, // search/get: durasi minimum (detik), mis. suasana/ambience panjang
    max: { type: 'string' }, // search/get: durasi maksimum (detik); default 8 (efek pendek)
    source: { type: 'string', default: 'auto' }, // auto | freesound | eleven
    force: { type: 'boolean', default: false },
    soft: { type: 'boolean', default: false }, // jangan exit 1 walau ada masalah (dipakai job render)
  },
});
const [cmd, ...args] = positionals;
const SFX_DIR = path.join(ASSETS, 'sfx');
const FS_KEY = process.env.FREESOUND_API_KEY;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

function credit(entry) {
  const f = path.join(ASSETS, 'CREDITS.json');
  const list = fs.existsSync(f) ? readJson(f).filter((c) => c.id !== entry.id) : [];
  list.push(entry);
  writeJson(f, list);
}

/** Rapikan audio mentah → mp3 stereo 44.1k: potong hening di awal, batasi durasi, fade out, normalisasi. */
async function polish(src, dest, maxSec = 4) {
  await run('ffmpeg', [
    '-y', '-i', src,
    '-af', `silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,atrim=0:${maxSec},afade=t=out:st=${Math.max(0, maxSec - 0.25)}:d=0.25,loudnorm=I=-16:TP=-1.5:LRA=11`,
    '-ar', '44100', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '192k', dest,
  ]);
}

// ---- Freesound ------------------------------------------------------------------------------
async function freesoundSearch(query, n = 8) {
  if (!FS_KEY) throw new Error('FREESOUND_API_KEY belum di-set di pipeline/.env (daftar gratis: https://freesound.org/apiv2/apply)');
  const url = new URL('https://freesound.org/apiv2/search/text/');
  url.search = new URLSearchParams({
    query,
    filter: `license:"Creative Commons 0" duration:[${o.min ?? 0.2} TO ${o.max ?? 8}]`,
    fields: 'id,name,duration,previews,license,username,avg_rating,num_downloads,url',
    sort: 'score',
    page_size: String(n),
    token: FS_KEY,
  });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Freesound ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).results ?? [];
}

async function freesoundGet(sound, name) {
  const preview = sound.previews?.['preview-hq-mp3'];
  if (!preview) throw new Error(`Freesound ${sound.id}: tidak ada preview`);
  const tmp = path.join(os.tmpdir(), `fs-${sound.id}.mp3`);
  fs.writeFileSync(tmp, Buffer.from(await (await fetch(preview)).arrayBuffer()));
  const dest = path.join(SFX_DIR, `${name}.mp3`);
  await polish(tmp, dest, Math.min(o.max ? parseFloat(o.max) : 4, Math.max(0.5, sound.duration)));
  fs.rmSync(tmp, { force: true });
  credit({ id: `sfx-${name}`, type: 'sfx', path: `sfx/${name}.mp3`, source: sound.url ?? `https://freesound.org/s/${sound.id}/`, license: 'CC0', author: `${sound.username} (Freesound)`, title: sound.name });
  return dest;
}

async function freesoundById(id) {
  const res = await fetch(`https://freesound.org/apiv2/sounds/${id}/?fields=id,name,duration,previews,license,username,url&token=${FS_KEY}`);
  if (!res.ok) throw new Error(`Freesound ${res.status}`);
  return res.json();
}

/** Pilih hasil terbaik: rating & jumlah unduhan tinggi, durasi pendek (efek, bukan rekaman panjang). */
function pickBest(results) {
  const score = (r) => (r.avg_rating ?? 0) * 2 + Math.log10((r.num_downloads ?? 0) + 1) - Math.max(0, r.duration - 3) * 0.5;
  return [...results].sort((a, b) => score(b) - score(a))[0];
}

// ---- ElevenLabs ---------------------------------------------------------------------------------
async function elevenGen(name, prompt, duration) {
  const tmp = path.join(os.tmpdir(), `el-${name}.mp3`);
  fs.writeFileSync(tmp, await soundEffect({ text: prompt, durationSeconds: duration }));
  const dest = path.join(SFX_DIR, `${name}.mp3`);
  await polish(tmp, dest, Math.min(4, duration + 0.5));
  fs.rmSync(tmp, { force: true });
  credit({ id: `sfx-${name}`, type: 'sfx', path: `sfx/${name}.mp3`, source: 'ElevenLabs Sound Effects (AI)', license: 'ElevenLabs: akun gratis = non-komersial; berbayar = komersial', prompt });
  return dest;
}

/** Siapkan satu SFX: Freesound dulu (kalau ada key), lalu ElevenLabs. */
async function obtain(name, prompt, { source = 'auto', duration = 1.5 } = {}) {
  fs.mkdirSync(SFX_DIR, { recursive: true });
  const errors = [];
  if (source !== 'eleven' && FS_KEY) {
    try {
      // Pencarian Freesound mewajibkan semua kata cocok, jadi coba dari kueri paling spesifik ke paling umum.
      const STOP = new Set(['close', 'up', 'closeup', 'short', 'single', 'loud', 'soft', 'a', 'an', 'the', 'of', 'at', 'in', 'on', 'as', 'down', 'sound', 'effect']);
      const firstPhrase = prompt.split(',')[0].trim();
      const keywords = firstPhrase.toLowerCase().split(/\s+/).filter((w) => !STOP.has(w));
      const queries = [...new Set([prompt, firstPhrase, keywords.slice(0, 3).join(' '), keywords.slice(0, 2).join(' '), name.replace(/-/g, ' ')].filter(Boolean))];
      for (const q of queries) {
        const best = pickBest(await freesoundSearch(q));
        if (best) {
          await freesoundGet(best, name);
          return `Freesound #${best.id} "${best.name}" oleh ${best.username} (CC0, kueri "${q}")`;
        }
      }
      errors.push(`Freesound: tidak ada hasil CC0 (dicoba: ${queries.map((q) => `"${q}"`).join(', ')})`);
    } catch (e) {
      errors.push(e.message);
    }
  } else if (source !== 'eleven') errors.push('Freesound dilewati (FREESOUND_API_KEY belum ada)');
  if (source !== 'freesound') {
    await elevenGen(name, prompt, duration);
    return `ElevenLabs AI ("${prompt}")${errors.length ? ` — ${errors.join('; ')}` : ''}`;
  }
  throw new Error(errors.join('; '));
}

// ---- Validasi pemicu di storyboard ------------------------------------------------------------
function tokens(text) {
  return text.split(/\s+/).filter(Boolean);
}

/** Pastikan kata pemicu ada di segmennya; kalau tidak, cari kata mirip di segmen itu lalu di segmen lain. */
function checkTrigger(sb, fx) {
  const segs = sb.segments ?? [];
  const inSeg = (seg) => tokens(seg.text).find((t) => matchWord(t, fx.word));
  const own = segs.find((s) => s.id === fx.segment);
  if (own && inSeg(own)) return { ok: true };
  for (const s of segs) {
    const t = inSeg(s);
    if (t) return { ok: true, fixed: { segment: s.id, word: t.replace(/[^\p{L}\p{N}-]+/gu, '') } };
  }
  return { ok: false };
}

function sfxEntries(sb) {
  return (sb.sfx ?? []).map((fx) => {
    const name = fx.name ?? path.basename(fx.file ?? '', '.mp3');
    return { fx, name, file: path.join(ROOT, fx.file ?? `assets/sfx/${name}.mp3`) };
  });
}

// ---- Perintah --------------------------------------------------------------------------------------
if (cmd === 'search') {
  const q = args.join(' ');
  for (const r of await freesoundSearch(q, 12)) console.log(`${r.id}\t${r.duration.toFixed(1)}s\t★${(r.avg_rating ?? 0).toFixed(1)}\t${r.num_downloads}↓\t${r.name}  (oleh ${r.username})`);
} else if (cmd === 'get') {
  if (!args[0] || !o.name) throw new Error('Pakai: get <freesoundId> --name <nama>');
  const dest = await freesoundGet(await freesoundById(args[0]), slug(o.name));
  console.log(`✓ ${path.relative(ROOT, dest)}`);
} else if (cmd === 'gen') {
  if (!args[0] || !o.prompt) throw new Error('Pakai: gen <nama> --prompt "<deskripsi bahasa Inggris>" [--duration 1.5]');
  const dest = await elevenGen(slug(args[0]), o.prompt, parseFloat(o.duration ?? '1.5'));
  console.log(`✓ ${path.relative(ROOT, dest)}`);
} else if (cmd === 'ensure' || cmd === 'status') {
  if (!o.video) throw new Error('Isi --video <id>');
  const sbPath = path.join(videoDir(o.video), 'storyboard.json');
  const sb = loadStoryboard(o.video);
  let changed = false;
  let problems = 0;
  for (const { fx, name, file } of sfxEntries(sb)) {
    const t = checkTrigger(sb, fx);
    let line = `• ${name.padEnd(16)} pemicu "${fx.word}" (${fx.segment})`;
    if (t.fixed) {
      line += ` → dibetulkan ke "${t.fixed.word}" (${t.fixed.segment})`;
      if (cmd === 'ensure') {
        Object.assign(fx, t.fixed);
        changed = true;
      }
    } else if (!t.ok) {
      // Bukan kegagalan job: file SFX tetap disiapkan, kata pemicunya dipilih ulang owner di dashboard.
      line += ' ⚠ kata tidak ada di narasi, SFX akan dilewati saat render';
    }
    if (!fx.name) {
      fx.name = name;
      changed = true;
    }
    if (fs.existsSync(file) && !o.force) {
      console.log(`${line}  ✓ file ada`);
      continue;
    }
    if (cmd === 'status') {
      console.log(`${line}  ✗ file belum ada`);
      problems++;
      continue;
    }
    const prompt = fx.prompt || `${name.replace(/-/g, ' ')} sound effect`;
    try {
      const how = await obtain(name, prompt, { source: o.source, duration: fx.duration ?? 1.5 });
      fx.file = `assets/sfx/${name}.mp3`;
      changed = true;
      console.log(`${line}  ✓ ${how}`);
    } catch (e) {
      console.log(`${line}  ✗ gagal: ${e.message}`);
      problems++;
    }
  }
  if (!(sb.sfx ?? []).length) console.log('(storyboard belum punya SFX)');
  if (changed && cmd === 'ensure') writeJson(sbPath, sb);
  const badWords = (sb.sfx ?? []).filter((fx) => !checkTrigger(sb, fx).ok).length;
  if (badWords) console.log(`\n⚠ ${badWords} kata pemicu tidak ada di narasi (biasanya karena script diubah setelah SFX dibuat). Pilih kata baru di kartu peringatan di atas halaman video atau menu "Ganti kata pemicu" di bagian Efek suara (SFX).`);
  if (problems && !o.soft) process.exitCode = 1;
} else {
  console.log('Pakai: search <kata> | get <id> --name <nama> | gen <nama> --prompt "<deskripsi>" | ensure --video <id> | status --video <id>');
}

// "Pegawai AI": prompt + skema output untuk tiap tahap. Aturan konten diambil dari docs/konten/panduan.md
// supaya dashboard dan dokumentasi selalu sama.
import fs from 'node:fs';
import path from 'node:path';
import { AGENT_MODEL } from './agentSpecs';
import { claudeJson } from './claude';
import { GAYA, GAYA_INFO, gayaOf, isGaya, type Gaya } from './gaya';
import { JUDUL_LESSONS_LAIN, catalogFor, feedbackLessons, feedbackLessonsLain, ideaExamples, sceneReferences, scriptExamples, storyboardExamples } from './learning';
import { ROOT, Script, getScript, getState, listIdeas, listVideos, readText } from './store';

const panduan = () => readText(path.join(ROOT, 'docs', 'konten', 'panduan.md'));
/** Pelajaran dari revisi owner (kosong = tidak ditampilkan). */
const lessons = (title: string, text: string) => (text ? `\n${title}\n${text}\n` : '');
const catalog = () => readText(path.join(ROOT, 'remotion', 'catalog.json'));
/** Penjelasan gaya video untuk prompt (aturan lengkap di panduan.md bagian "Gaya video" & SCENE_GUIDE.md). */
const gayaLine = (g: Gaya) => `GAYA VIDEO INI: **${g}**. ${GAYA_INFO[g]}`;
const sfxLibrary = () => {
  const dir = path.join(ROOT, 'assets', 'sfx');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.mp3')).map((f) => f.replace('.mp3', '')).join(', ') || '(kosong)' : '(kosong)';
};
// ---- 1. Ide -------------------------------------------------------------------------------
export type IdeaDraft = { topic: string; hook: string; wow: string; reuse: string; why: string; gaya: Gaya; gayaWhy: string };

export async function generateIdeas(count = 6, focus = '') {
  const existing = [...listIdeas().map((i) => i.topic), ...listVideos().map((v) => v.topic)];
  const ideas = ideaExamples();
  const prompt = `Kamu adalah Idea Scout untuk channel YouTube Shorts "how things work" berbahasa Indonesia.

PANDUAN KONTEN:
${panduan()}

KATALOG ANIMASI YANG SUDAH ADA (prioritaskan ide yang bisa memakai ulang):
${catalog()}

TOPIK YANG SUDAH ADA (jangan diulang):
${existing.map((t) => `- ${t}`).join('\n')}

IDE YANG SUDAH DIPRODUKSI OWNER (contoh ide yang lolos seleksi; pelajari jenis pertanyaan, hook, dan momen wow-nya, jangan ulang topiknya):
${ideas.made}

IDE YANG DITOLAK OWNER (hindari pola serupa):
${ideas.rejected}

${focus ? `FOKUS PERMINTAAN OWNER: ${focus}\n` : ''}Buat ${count} ide video baru yang memenuhi kriteria ide di panduan. Tulis SINGKAT, gaya catatan (bukan paragraf):
- topic: nama topik, maks 6 kata
- hook: draft hook maks 12 kata sesuai rumus hook
- wow: momen "wow"/twist, satu kalimat maks 12 kata (faktual)
- reuse: maks 6 kata, daftar komponen yang dipakai ulang dipisah koma (atau "baru: <objek>" kalau perlu adegan baru)
- why: alasan populer bagi penonton Indonesia, satu kalimat maks 15 kata
- gaya: gaya visual yang paling cocok, "${GAYA.join('" atau "')}" (lihat bagian "Gaya video" di panduan). realistis = cerita yang bertumpu pada manusia (wajah, ekspresi, tubuh, perilaku, psikologi, kebiasaan); kartun = cara kerja benda/alat/alam (tokoh hanya figuran)
- gayaWhy: alasan pilihan gaya, maks 10 kata`;
  const schema = {
    type: 'object',
    properties: {
      ideas: {
        type: 'array',
        items: { type: 'object', properties: { topic: { type: 'string' }, hook: { type: 'string' }, wow: { type: 'string' }, reuse: { type: 'string' }, why: { type: 'string' }, gaya: { type: 'string', enum: [...GAYA] }, gayaWhy: { type: 'string' } }, required: ['topic', 'hook', 'wow', 'reuse', 'why', 'gaya', 'gayaWhy'] },
      },
    },
    required: ['ideas'],
  };
  const res = await claudeJson<{ ideas: IdeaDraft[] }>(prompt, schema, { ...AGENT_MODEL['idea-scout'], track: { agent: 'idea-scout' } });
  return res.ideas.map((i) => ({ ...i, gaya: isGaya(i.gaya) ? i.gaya : 'kartun' }));
}

// ---- 2. Script ----------------------------------------------------------------------------
export async function generateScript(topic: string, hint: string, revision = '', id?: string) {
  const gaya = gayaOf(id ? getState(id) : null);
  const ex = scriptExamples(gaya, id);
  const prompt = `Kamu adalah Script Writer untuk channel YouTube Shorts "how things work" berbahasa Indonesia.

PANDUAN KONTEN (WAJIB DIIKUTI):
${panduan()}

SCRIPT GAYA ${gaya.toUpperCase()} YANG SUDAH DISETUJUI OWNER (contoh utama, terbaru dulu). Pelajari pola hook, ritme kalimat, panjang, gaya bahasa, dan cara narasi menghadirkan tokoh; jangan meniru topik atau kalimatnya:
${ex.same}

SCRIPT GAYA LAIN (${gaya === 'kartun' ? 'realistis' : 'kartun'}) — HANYA untuk pola bahasa & ritme. Cara menghadirkan tokohnya beda gaya, JANGAN ditiru:
${ex.other}
${lessons('PELAJARAN DARI REVISI OWNER DI VIDEO LAIN (jangan ulangi kesalahan yang sama; catatan bertanda gaya lain hanya berlaku kalau soal bahasa/fakta, bukan soal tokoh/visual):', feedbackLessons('script', id))}
TOPIK: ${topic}
${gayaLine(gaya)} Ikuti bagian "Gaya video" di panduan untuk cara narasi menghadirkan tokoh.
${hint ? `CATATAN IDE: ${hint}\n` : ''}${revision ? `CATATAN REVISI DARI OWNER: ${revision}\n` : ''}
PILIH FORMAT sesuai konten dan panduan bagian 2: "singkat" (≤60 detik, satu jawaban) atau "panjang" (60–90 detik, proses bertahap). Jangan memanjangkan topik yang jawabannya singkat. Ragu → singkat.${revision ? ' Kalau catatan revisi owner menyebut format/panjang, ikuti catatan itu.' : ''} Tiru bahasa contoh script di atas, bukan panjangnya.
- format: "singkat" atau "panjang"; formatWhy: satu kalimat alasan memilih format itu untuk topik ini.
- hooks: tepat 3 variasi hook dengan pendekatan berbeda (lihat panduan bagian 3).
- recommended: indeks hook terbaik (0-2).
- segments: berurutan, segmen pendek (±1–3 kalimat). Segmen pertama label "hook" dan teksnya = hook yang direkomendasikan; segmen terakhir label "penutup". Label segmen lain mengikuti struktur di panduan bagian 2. Angka ditulis huruf. Pakai "…" untuk jeda dramatis.
- facts: fakta inti yang dipakai beserta sumber/rujukan yang bisa dicek. Hanya fakta yang kamu yakini benar.
- youtube: judul (pertanyaan + emoji, TANPA #shorts), deskripsi 1–2 kalimat diakhiri 👇, hashtag MAKSIMAL 5: #namachannel + hashtag topik yang paling cocok.`;
  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      format: { type: 'string', enum: ['singkat', 'panjang'] },
      formatWhy: { type: 'string' },
      hooks: { type: 'array', items: { type: 'object', properties: { type: { type: 'string' }, text: { type: 'string' } }, required: ['type', 'text'] } },
      recommended: { type: 'integer' },
      segments: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, text: { type: 'string' } }, required: ['label', 'text'] } },
      facts: { type: 'array', items: { type: 'object', properties: { claim: { type: 'string' }, source: { type: 'string' } }, required: ['claim', 'source'] } },
      youtube: { type: 'object', properties: { title: { type: 'string' }, description: { type: 'string' }, hashtags: { type: 'array', items: { type: 'string' } } }, required: ['title', 'description', 'hashtags'] },
    },
    required: ['title', 'format', 'formatWhy', 'hooks', 'recommended', 'segments', 'facts', 'youtube'],
  };
  type Raw = Omit<Script, 'chosenHook' | 'segments'> & { recommended: number; segments: { label: string; text: string }[] };
  const r = await claudeJson<Raw>(prompt, schema, { ...AGENT_MODEL['script-writer'], track: { agent: 'script-writer', video: id } });
  const chosen = Math.min(Math.max(r.recommended ?? 0, 0), r.hooks.length - 1);
  const script: Script = {
    title: r.title,
    format: r.format,
    formatWhy: r.formatWhy,
    hooks: r.hooks,
    chosenHook: chosen,
    segments: r.segments.map((s, i) => ({ id: `s${i + 1}`, label: s.label, text: i === 0 ? r.hooks[chosen].text : s.text })),
    facts: r.facts,
    youtube: { ...r.youtube, hashtags: withBrandTags(r.youtube.hashtags) },
  };
  return script;
}

const TOKOH = 'Tokoh dibuat sendiri di remotion/src/library/ (lihat bagian "Gaya video" di remotion/SCENE_GUIDE.md); kalau library belum punya tokoh untuk gaya ini, utamakan shot tanpa orang (benda, mekanisme, latar)';

/** Hashtag MAKS 5: #namachannel → hashtag topik. Tambahkan hashtag umum channel-mu ke BRAND_TAGS bila perlu. */
const BRAND_TAGS = ['#namachannel'];
const MAX_TAGS = 5;
export function withBrandTags(tags: string[]): string[] {
  const norm = (t: string) => '#' + t.replace(/^#+/, '').toLowerCase();
  const all = [...new Set(tags.map(norm).filter((t) => t !== '#' && t !== '#howthingswork' && t !== '#shorts'))];
  const topik = all.filter((t) => !BRAND_TAGS.includes(t)).slice(0, MAX_TAGS - 1);
  const umum = [...all.filter((t) => BRAND_TAGS.includes(t)), ...BRAND_TAGS].filter((t) => t !== '#namachannel');
  return [...new Set(['#namachannel', ...topik, ...umum])].slice(0, MAX_TAGS);
}

// ---- 3. Storyboard ------------------------------------------------------------------------
export type ShotDraft = { segment: string; weight: number; visual: string; overlay: string; composition: string; props: string; newScene: string };

export async function generateStoryboard(id: string, note = '') {
  const script = getScript(id);
  if (!script) throw new Error('Script belum ada');
  const gaya = gayaOf(getState(id));
  const prompt = `Kamu adalah Visual Director untuk channel YouTube Shorts "how things work". Video dirender dengan animasi 3D Remotion (gaya gelap-sinematik, cutaway).

PANDUAN KONTEN:
${panduan()}

${gayaLine(gaya)}
${gaya === 'realistis'
  ? `Pemeran cerita = tokoh manusia realistis (wajah & ekspresi natural). Adegan kartun di katalog hanya boleh untuk shot tanpa orang dan bila latar tempatnya sama; shot berorang SELALU newScene. Di brief newScene tulis tokoh, ekspresi, arah tatapan, dan jarak kamera (close-up wajah/medium/seluruh badan). Hindari shot banyak orang (maks 2 tokoh per shot). ${TOKOH}.`
  : `Pemeran cerita = tokoh kartun sederhana. JANGAN meminta tokoh manusia realistis. ${TOKOH}.`}

KATALOG ADEGAN REMOTION GAYA ${gaya.toUpperCase()}:
${catalogFor(gaya)}

STORYBOARD GAYA ${gaya.toUpperCase()} YANG SUDAH DISETUJUI OWNER (video yang lolos Gate 3, terbaru dulu). Pelajari pembagian shot per segmen, porsi durasi, label, dan cara memakai adegan; jangan menyalin isinya:
${storyboardExamples(gaya, id)}

ADEGAN 3D GAYA ${gaya.toUpperCase()} YANG SUDAH DISETUJUI (bisa dipakai ulang kalau cocok, lihat katalog untuk preset):
${sceneReferences(gaya, id)}
${lessons('PELAJARAN DARI REVISI OWNER DI VIDEO LAIN (gaya sama):', feedbackLessons('storyboard', id, gaya))}${lessons(JUDUL_LESSONS_LAIN(gaya), feedbackLessonsLain('storyboard', id, gaya))}
SCRIPT VIDEO INI:
${script.segments.map((s) => `${s.id} [${s.label}] ${s.text}`).join('\n')}
${note ? `\nCATATAN OWNER: ${note}\n` : ''}
Susun shot sebanyak segmen sampai ±1,5× jumlah segmen (ganti shot tiap ±2,5–3 detik). Setiap segmen punya minimal 1 shot (1–2 shot per segmen). Pakai ulang adegan yang sama dengan props berbeda untuk langkah-langkah yang mirip supaya hemat adegan baru.
- segment: id segmen (s1, s2, …)
- weight: porsi durasi relatif dalam segmen (default 1)
- visual: deskripsi visual singkat bahasa Indonesia
- overlay: label teks maks 2–3 kata (angka/nama bagian/kesimpulan) atau "" jika tidak perlu. JANGAN mengulang kata yang diucapkan narasi di segmen itu (subtitle sudah menampilkannya); MAKSIMAL 3–4 label per video, hanya di momen kunci (hook/pertanyaan, satu istilah atau angka inti, jawaban inti, opsional bonus fakta); shot lain overlay ""
- composition: id komposisi dari katalog JIKA adegan yang ada benar-benar cocok, selain itu ""
- props: JSON string props untuk komposisi itu (boleh pakai {"$word": {"segment": "sX", "word": "..."}} untuk sinkron), atau ""
- newScene: jika composition kosong, tulis brief adegan 3D baru yang dibutuhkan (objek, cutaway, gerak, kamera). Kalau tidak, "".
Jangan memaksakan komposisi yang tidak sesuai topik.

SFX (efek suara, 3–6 buah, hanya di momen kunci yang ada bunyinya, misalnya klik, siraman air, desis, letupan).
Bunyi harus NATURAL dan pelan, seperti suara asli benda di ruangan itu, bukan efek trailer: hindari sting/boom dramatis, dentuman, riser, alarm nyaring. Volume diatur otomatis di bawah narasi.
- segment + word: kata di narasi segmen itu yang memicu bunyi (harus benar-benar ada di teks segmen)
- name: nama file pendek bahasa Inggris (kebab-case). Pakai ulang nama dari library kalau cocok.
- prompt: deskripsi bunyi bahasa Inggris untuk pencarian/generate, sertakan sifat lembut/natural (contoh "water pouring into glass, natural, soft, close-up")
- duration: perkiraan durasi detik (0.3–4)
LIBRARY SFX YANG SUDAH ADA: ${sfxLibrary()}`;
  const schema = {
    type: 'object',
    properties: {
      shots: {
        type: 'array',
        items: {
          type: 'object',
          properties: { segment: { type: 'string' }, weight: { type: 'number' }, visual: { type: 'string' }, overlay: { type: 'string' }, composition: { type: 'string' }, props: { type: 'string' }, newScene: { type: 'string' } },
          required: ['segment', 'weight', 'visual', 'overlay', 'composition', 'props', 'newScene'],
        },
      },
      sfx: {
        type: 'array',
        items: {
          type: 'object',
          properties: { segment: { type: 'string' }, word: { type: 'string' }, name: { type: 'string' }, prompt: { type: 'string' }, duration: { type: 'number' } },
          required: ['segment', 'word', 'name', 'prompt', 'duration'],
        },
      },
    },
    required: ['shots', 'sfx'],
  };
  const r = await claudeJson<{ shots: ShotDraft[]; sfx: { segment: string; word: string; name: string; prompt: string; duration: number }[] }>(prompt, schema, { ...AGENT_MODEL['visual-director'], track: { agent: 'visual-director', video: id } });
  const shots = r.shots.map((s, i) => {
    let props: Record<string, unknown> = {};
    try {
      props = s.props ? JSON.parse(s.props) : {};
    } catch {
      props = {};
    }
    return {
      id: String(i + 1).padStart(2, '0'),
      segment: s.segment,
      weight: s.weight || 1,
      visual: s.visual,
      ...(s.overlay ? { overlay: s.overlay } : {}),
      ...(s.composition ? { remotion: { composition: s.composition, props } } : { newScene: s.newScene }),
    };
  });
  // File SFX yang belum ada disiapkan otomatis (Freesound / ElevenLabs) lewat `npm run sound -- ensure`.
  const sfx = r.sfx.map((x) => {
    const name = x.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return { name, file: `assets/sfx/${name}.mp3`, segment: x.segment, word: x.word, prompt: x.prompt, duration: x.duration || 1.5, offset: 0, volume: 1 };
  });
  return { shots, sfx };
}

// Rekomendasi kata pemicu SFX & kata sinkron animasi ($word) yang hilang setelah script direvisi.
// Claude hanya MENYARANKAN; owner memilih & menyimpan sendiri di dashboard (tidak ada yang ditulis ke storyboard di sini).
import { AGENT_MODEL } from './agentSpecs';
import { claudeJson } from './claude';
import { matchWord, sfxStatus, staleShotWords } from './sfx';
import { getStoryboard, readJson, videoPath, writeJson } from './store';

export type WordSuggestion = { kind: 'sfx' | 'shot'; key: string; segment: string; word: string; reason: string };
type Saved = { segments: Record<string, string>; items: WordSuggestion[] };

type Sb = {
  segments?: { id: string; label?: string; text: string }[];
  shots?: { id: string; segment?: string; visual?: string; remotion?: { composition?: string; props?: Record<string, unknown> } }[];
  sfx?: { name?: string; file?: string; segment: string; word: string; prompt?: string; off?: boolean }[];
};

const file = (id: string) => videoPath(id, 'output', 'saran-kata.json');
const segMap = (sb: Sb | null) => Object.fromEntries((sb?.segments ?? []).map((s) => [s.id, s.text]));
/** Kunci item: SFX = nama, shot = "<shot>:<prop>". */
export const shotKey = (shot: string, prop: string) => `${shot}:${prop}`;

/** Saran tersimpan, hanya kalau teks narasi belum berubah sejak saran dibuat. */
export function getWordSuggestions(id: string): WordSuggestion[] {
  const saved = readJson<Saved | null>(file(id), null);
  if (!saved) return [];
  return JSON.stringify(saved.segments) === JSON.stringify(segMap(getStoryboard(id) as Sb | null)) ? saved.items : [];
}

export async function suggestWords(id: string): Promise<WordSuggestion[]> {
  const sb = getStoryboard(id) as Sb | null;
  if (!sb?.segments?.length) throw new Error('Storyboard belum punya narasi');
  const segs = segMap(sb);
  const sfx = sfxStatus(sb as Parameters<typeof sfxStatus>[0]).filter((x) => !x.triggerOk && !(x as { off?: boolean }).off);
  const shots = staleShotWords(sb as Parameters<typeof staleShotWords>[0]);
  if (!sfx.length && !shots.length) throw new Error('Tidak ada kata pemicu yang hilang');

  const shotInfo = (sid: string) => sb.shots?.find((s) => s.id === sid);
  const items = [
    ...sfx.map((x) => `- [sfx] key="${x.name}" · suara: ${x.prompt ?? x.name} · dulu dipicu kata "${x.word}" di ${x.segment} · BOLEH pindah segmen`),
    ...shots.map((w) => {
      const sh = shotInfo(w.shot);
      return `- [shot] key="${shotKey(w.shot, w.prop)}" · shot ${w.shot} (${sh?.remotion?.composition ?? '-'}): ${sh?.visual ?? ''} · properti animasi "${w.prop}" · dulu kata "${w.word}" · WAJIB tetap di segmen ${w.segment}`;
    }),
  ].join('\n');

  const prompt = `Kamu Visual Director channel YouTube Shorts (penjelasan cara kerja benda, bahasa Indonesia).
Script video baru saja direvisi, jadi beberapa kata pemicu tidak ada lagi di narasi. Pilihkan kata pengganti.

NARASI SEKARANG (per segmen):
${sb.segments.map((s) => `${s.id}${s.label ? ` (${s.label})` : ''}: ${s.text}`).join('\n')}

YANG PERLU KATA BARU:
${items}

Aturan:
- SFX berbunyi tepat saat kata itu diucapkan: pilih kata di momen kejadian yang digambarkan suaranya (mis. suara sinyal melemah → kata saat gelombang terserap/terganggu), bukan sekadar kata yang mirip ejaannya.
- Animasi shot (properti ${'"…At"'} dsb.) dimulai saat kata itu diucapkan: pilih kata yang paling pas dengan aksi visual shot, di segmen yang sama.
- "word" HARUS satu kata yang tertulis persis di teks segmen tersebut (boleh tanpa tanda baca).
- Hindari dua SFX di kata yang sama.
- "reason": satu kalimat pendek bahasa Indonesia, kenapa kata itu pas.`;

  const schema = {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: { key: { type: 'string' }, segment: { type: 'string' }, word: { type: 'string' }, reason: { type: 'string' } },
          required: ['key', 'segment', 'word', 'reason'],
        },
      },
    },
    required: ['items'],
  };
  const r = await claudeJson<{ items: { key: string; segment: string; word: string; reason: string }[] }>(prompt, schema, { ...AGENT_MODEL['visual-director'], track: { agent: 'visual-director', video: id } });

  const allowed = new Map<string, { kind: 'sfx' | 'shot'; segment?: string }>([
    ...sfx.map((x) => [x.name, { kind: 'sfx' as const }] as const),
    ...shots.map((w) => [shotKey(w.shot, w.prop), { kind: 'shot' as const, segment: w.segment }] as const),
  ]);
  const out: WordSuggestion[] = [];
  for (const it of r.items) {
    const a = allowed.get(it.key);
    if (!a || (a.segment && a.segment !== it.segment)) continue;
    // Kata harus benar-benar ada di segmen; pakai bentuk aslinya di teks (tanpa tanda baca).
    const token = (segs[it.segment] ?? '').split(/\s+/).find((t) => matchWord(t, it.word));
    if (!token) continue;
    out.push({ kind: a.kind, key: it.key, segment: it.segment, word: token.replace(/[^\p{L}\p{N}-]+/gu, ''), reason: it.reason });
  }
  writeJson(file(id), { segments: segs, items: out } satisfies Saved);
  return out;
}

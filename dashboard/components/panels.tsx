'use client';
// Panel kerja per tahap di halaman video.
import { useEffect, useState } from 'react';
import { FolderOpen, RotateCw, Trash2, Wand2 } from 'lucide-react';
import { AGENTS } from '@/lib/agentSpecs';
import { adeganManual } from '@/lib/gaya';
import { SCENE_JOBS, jobLabel, type Step } from '@/lib/steps';
import type { Script, VideoState } from '@/lib/store';
import { SoundReview } from './soundReview';
import { Badge, Button, Card, CopyButton, ErrorBox, Skeleton, api, useAction } from './ui';
import { Kit, activePlatforms, type Data as JadwalData } from './uploadKit';

export type Detail = {
  state: VideoState;
  script: Script | null;
  storyboard: { segments?: { id: string; label: string; text: string }[]; shots?: Shot[]; sfx?: unknown[]; voMute?: { segment: string; from: number; to: number }[] } | null;
  naskah: string;
  voFiles: string[];
  /** Riwayat upload narasi, terbaru dulu (lib/voHistory.ts). */
  voHistory: { at: string; original: string; size: number; modified?: string; saved: string; active: boolean; abs: string; segments?: string[] }[];
  audioReady: boolean;
  /** Kata narasi per segmen (dari timing import), untuk memilih kata yang dibisukan di panel Review suara. */
  voWords: Record<string, string[]>;
  /** Segmen yang audio importnya tidak sama lagi dengan naskah (script berubah setelah narasi diupload), lib/sfx.ts. */
  voStale: string[];
  /** Shot yang segmennya hilang / segmen tanpa shot setelah script direvisi (lib/sfx.ts · shotSegmentGaps). */
  segGaps: { orphanShots: string[]; emptySegments: string[] };
  /** Saran Claude untuk kata pemicu yang hilang (lib/wordSuggest.ts); key SFX = nama, shot = "<shot>:<prop>". */
  wordSuggest: { kind: 'sfx' | 'shot'; key: string; segment: string; word: string; reason: string }[];
  /** Kata sinkron animasi shot ($word) yang tidak ada lagi di narasi (lib/sfx.ts · staleShotWords). */
  shotWordsStale: { shot: string; prop: string; segment: string; word: string }[];
  /** Pemakaian Claude video ini (lib/usage.ts · videoUsage). */
  usage: { total: UsageSum; byAgent: Record<string, UsageSum>; entries: { at: string; agent: string; job?: string; ok: boolean; turns?: number; output: number; cacheRead: number; costUsd: number }[]; note?: string };
  clips: string[];
  stills: string[];
  kontak?: string[];
  sfx: { name: string; segment: string; word: string; prompt?: string; volume?: number; offset?: number; off?: boolean; exists: boolean; triggerOk: boolean; url: string }[];
  freesound: boolean;
  hasFinal: boolean;
  log: string;
};
type UsageSum = { calls: number; costUsd: number; input: number; output: number; cacheWrite: number; cacheRead: number };
type Shot = { id: string; segment: string; weight?: number; visual?: string; overlay?: string; remotion?: { composition: string; props: Record<string, unknown> }; newScene?: string };
type P = { d: Detail; reload: () => Promise<void> };

const file = (id: string, p: string) => `/api/files/${id}/${p}?t=${Date.now() >> 12}`;
const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

function NoteBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return <textarea rows={2} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />;
}

/** Kartu seksi standar: judul di kiri, info/aksi di kanan, isi di bawah. */
export function Section({ title, right, children, footer }: { title: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-panel shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {right && <div className="flex items-center gap-2">{right}</div>}
      </div>
      <div className="space-y-3 p-4">{children}</div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-3">{footer}</div>}
    </section>
  );
}

/** Baris form: label di kolom kiri (lebar tetap), field di kanan. Semua baris sejajar. */
function Row({ label, sub, children }: { label: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5 sm:grid-cols-[132px_1fr] sm:gap-4">
      <div className="sm:pt-2">
        <div className="text-[13px] font-medium">{label}</div>
        {sub && <div className="text-xs text-muted">{sub}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const rowsFor = (t: string, per = 95) => Math.max(2, Math.ceil(t.length / per));

// ---- Script (Gate 2) -----------------------------------------------------------------
export function ScriptPanel({ d, reload }: P) {
  const { busy, error, run } = useAction();
  const [note, setNote] = useState('');
  const [draft, setDraft] = useState<Script | null>(d.script);
  const act = (action: string, extra: object = {}) => api(`/api/videos/${d.state.id}/action`, { action, ...extra });
  const s = draft;
  const total = s ? s.segments.reduce((a, x) => a + words(x.text), 0) : 0;
  const dirty = JSON.stringify(s) !== JSON.stringify(d.script);

  const regenButton = (
    <Button variant={s ? 'default' : 'primary'} busy={busy === 'gen'} onClick={() => run('gen', async () => { await act('generate-script', { note }); await reload(); })}>
      {s ? 'Generate ulang' : 'Generate script'}
    </Button>
  );
  const regenHint = busy === 'gen' && <p className="text-xs text-muted">Claude (Opus) menulis script… bisa 1–3 menit.</p>;

  if (!s)
    return (
      <Section title="Script" footer={regenButton}>
        <p className="text-sm text-muted">Belum ada script untuk topik <b className="text-text">{d.state.topic}</b>.</p>
        <NoteBox value={note} onChange={setNote} placeholder="Catatan untuk Claude (opsional): gaya, fakta yang mau ditekankan…" />
        {regenHint}
        <ErrorBox error={error} />
      </Section>
    );

  const setSeg = (i: number, text: string) => setDraft({ ...s, segments: s.segments.map((x, k) => (k === i ? { ...x, text } : x)) });
  const setYt = (patch: Partial<Script['youtube']>) => setDraft({ ...s, youtube: { ...s.youtube, ...patch } });

  const revising = d.state.step !== 'script';
  return (
    <div className="space-y-4">
      {revising && (
        <Card className="space-y-1 border-warn/40 text-sm">
          <p className="font-semibold text-warn">Merevisi script video yang sudah punya storyboard{d.audioReady ? ' & narasi' : ''}</p>
          <ul className="list-disc space-y-0.5 pl-5 text-muted">
            <li>Shot & adegan 3D yang sudah ada tetap dipakai. Approve script akan membawa video kembali ke tahap Storyboard untuk dicek.</li>
            <li>Kalau kalimat narasi berubah, narasi harus direkam ulang di ElevenLabs lalu diupload di tab Voice (dashboard akan memperingatkan segmen mana).</li>
            <li>Lebih aman mengedit teks per segmen di sini daripada Generate ulang: generate ulang bisa mengubah jumlah segmen sehingga storyboard harus disusun ulang.</li>
          </ul>
        </Card>
      )}
      {s.format && (
        <Card className="space-y-1 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">Format</span>
            <Badge tone="accent">{s.format === 'panjang' ? 'Panjang · 60–90 dtk' : 'Singkat · ≤60 dtk'}</Badge>
          </div>
          {s.formatWhy && <p className="text-muted">{s.formatWhy}</p>}
          <p className="text-xs text-muted">Kurang pas? Generate ulang dengan catatan, mis. &quot;pakai format singkat&quot; / &quot;pakai format panjang&quot;.</p>
        </Card>
      )}
      <Section title="Pilih hook" right={<span className="text-xs text-muted">Hook terpilih jadi kalimat pertama narasi</span>}>
        <div className="grid gap-3 md:grid-cols-3">
          {s.hooks.map((h, i) => {
            const on = s.chosenHook === i;
            return (
              <label key={i} className={`flex cursor-pointer flex-col gap-2 rounded-lg border p-3 transition ${on ? 'border-accent bg-accent/6 ring-1 ring-accent' : 'border-line hover:border-muted'}`}>
                <span className="flex items-center gap-2">
                  <input type="radio" name="hook" checked={on} onChange={() => setDraft({ ...s, chosenHook: i, segments: s.segments.map((x, k) => (k === 0 ? { ...x, text: h.text } : x)) })} />
                  <Badge tone={on ? 'accent' : 'muted'}>{h.type}</Badge>
                </span>
                <span className="text-sm leading-relaxed">{h.text}</span>
              </label>
            );
          })}
        </div>
      </Section>

      <Section title="Narasi" right={<Badge tone={(s.format === 'panjang' ? total >= 150 && total <= 230 : s.format === 'singkat' ? total >= 60 && total <= 150 : total >= 60 && total <= 230) ? 'ok' : 'warn'}>{total} kata · ±{Math.round(total / 2.3)} detik</Badge>}>
        {s.segments.map((seg, i) => (
          <Row key={seg.id} label={<span className="font-mono text-xs text-accent">{seg.id}</span>} sub={seg.label}>
            <textarea rows={rowsFor(seg.text)} value={seg.text} onChange={(e) => setSeg(i, e.target.value)} />
          </Row>
        ))}
      </Section>

      <Section title="Fakta yang dipakai" right={<Badge tone="warn">Cek sebelum approve</Badge>}>
        <ol className="space-y-3">
          {s.facts.map((f, i) => (
            <li key={i} className="grid grid-cols-[24px_1fr] gap-3">
              <span className="grid size-6 place-items-center rounded-full bg-panel-2 text-xs font-semibold text-muted">{i + 1}</span>
              <div className="min-w-0">
                <p className="text-sm leading-relaxed">{f.claim}</p>
                <p className="mt-0.5 text-xs text-muted">Sumber: {f.source}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="YouTube">
        <Row label="Judul"><input value={s.youtube.title} onChange={(e) => setYt({ title: e.target.value })} /></Row>
        <Row label="Deskripsi"><textarea rows={rowsFor(s.youtube.description)} value={s.youtube.description} onChange={(e) => setYt({ description: e.target.value })} /></Row>
        <Row label="Hashtag"><input value={s.youtube.hashtags.join(' ')} onChange={(e) => setYt({ hashtags: e.target.value.split(/\s+/).filter(Boolean) })} /></Row>
      </Section>

      <Card className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-muted">{dirty ? '● Ada perubahan yang belum disimpan' : 'Semua perubahan tersimpan'}</span>
        <div className="flex flex-wrap gap-2">
          <Button disabled={!dirty} busy={busy === 'save'} onClick={() => run('save', async () => { await act('save-script', { script: s }); await reload(); })}>Simpan perubahan</Button>
          <Button variant="primary" busy={busy === 'ok'} onClick={() => run('ok', async () => { if (dirty) await act('save-script', { script: s }); await act('approve-script'); await reload(); })}>✓ Approve script (Gate 2)</Button>
        </div>
      </Card>
      <ErrorBox error={error} />

      <Section title="Revisi dengan Claude" footer={regenButton}>
        <NoteBox value={note} onChange={setNote} placeholder="Catatan untuk Claude (opsional): gaya, fakta yang mau ditekankan, revisi…" />
        {regenHint}
      </Section>
    </div>
  );
}

// ---- Storyboard (Gate 3) -------------------------------------------------------------
export function StoryboardPanel({ d, reload }: P) {
  const { busy, error, run } = useAction();
  const [note, setNote] = useState('');
  const [json, setJson] = useState('');
  const shots = d.storyboard?.shots ?? [];
  const segText = Object.fromEntries((d.storyboard?.segments ?? []).map((s) => [s.id, s.text]));
  const needs = shots.filter((s) => !s.remotion);
  // Draf catatan revisi (umum + per shot) disimpan di browser supaya tidak hilang saat refresh; dikirim sekaligus dalam satu job.
  const draftKey = `revisi-adegan:${d.state.id}`;
  const [draft, setDraftState] = useState<{ note: string; shots: Record<string, string> }>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(draftKey) ?? '');
      return { note: String(v.note ?? ''), shots: v.shots ?? {} };
    } catch {
      return { note: '', shots: {} };
    }
  });
  const setDraft = (next: { note: string; shots: Record<string, string> }) => {
    setDraftState(next);
    try {
      localStorage.setItem(draftKey, JSON.stringify(next));
    } catch {}
  };
  const sceneNote = draft.note;
  const setSceneNote = (note: string) => setDraft({ ...draft, note });
  const setShotNote = (sid: string, n: string) => setDraft({ ...draft, shots: { ...draft.shots, [sid]: n } });
  const notedShots = Object.entries(draft.shots).filter(([, n]) => n.trim()).map(([sid]) => sid).sort();
  // Video dengan storyboard & adegan manual (lib/gaya.ts · adeganManual): tombol agent storyboard/adegan disembunyikan.
  const manual = adeganManual(d.state);
  const canRevise = !manual && !!d.state.sceneSession && needs.length === 0;
  const running = d.state.job?.status === 'running';
  const stopped = !manual && !!d.state.sceneSession && d.state.job?.status === 'error' && SCENE_JOBS.includes(d.state.job.name);
  const act = (action: string, extra: object = {}) => api(`/api/videos/${d.state.id}/action`, { action, ...extra });

  return (
    <div className="space-y-4">
      <Section
        title="Storyboard"
        right={shots.length > 0 && <Badge>{shots.length} shot</Badge>}
        footer={
          !manual && (
            <Button variant={shots.length ? 'default' : 'primary'} busy={busy === 'gen'} onClick={() => run('gen', async () => { await act('generate-storyboard', { note }); await reload(); })}>
              {shots.length ? 'Generate ulang storyboard' : 'Generate storyboard'}
            </Button>
          )
        }
      >
        {manual ? (
          <p className="text-sm text-muted">
            Storyboard & adegan video ini ditulis <b className="text-text">manual lewat sesi Claude Code</b>, jadi tombol agent (generate storyboard, buat/revisi adegan) dikunci supaya hasilnya tidak tertimpa. Minta revisi lewat sesi Claude Code; SFX, kata pemicu, dan Review suara tetap bisa diatur di sini.
          </p>
        ) : (
          <>
            <NoteBox value={note} onChange={setNote} placeholder="Catatan untuk Claude (opsional): gaya kamera, shot yang harus ada…" />
            {busy === 'gen' && <p className="text-xs text-muted">Claude menyusun shot berdasarkan katalog adegan… ±1–2 menit.</p>}
          </>
        )}
      </Section>

      {stopped && (
        <Section
          title={<span className="text-err">Job adegan terhenti</span>}
          right={<span className="text-xs text-muted">Melanjutkan sesi Scene Builder yang sama</span>}
          footer={
            <Button variant="primary" busy={busy === 'cont'} onClick={() => run('cont', async () => { await act('continue-scenes'); await reload(); })}>
              <RotateCw className="size-4" /> Lanjutkan
            </Button>
          }
        >
          <p className="text-sm text-muted">
            Agent ingat riset & file yang sudah ditulis, jadi lanjut dari langkah terakhir (tidak mulai dari nol). Tidak dicatat sebagai catatan revisi.
          </p>
        </Section>
      )}

      {needs.length > 0 && !manual && (
        <Section
          title={<span className="text-warn">⚠ {needs.length} shot butuh adegan 3D baru</span>}
          footer={
            <>
              <CopyButton label="Copy untuk Claude Code (manual)" text={`Buatkan adegan Remotion untuk video ${d.state.id} (${d.state.topic}) sesuai remotion/SCENE_GUIDE.md. Shot ${needs.map((s) => s.id).join(', ')} di videos/${d.state.id}/storyboard.json punya field "newScene" berisi brief.`} />
              <Button variant="primary" disabled={running} busy={busy === 'build'} onClick={() => run('build', async () => { await act('build-scenes', { note: sceneNote }); await reload(); })}>
                <Wand2 className="size-4" /> Buat adegan dengan Claude
              </Button>
            </>
          }
        >
          <p className="text-sm text-muted">
            Agent <b className="text-text">Scene Builder</b> menulis adegan 3D baru di <code className="rounded bg-panel-2 px-1">remotion/src/scenes</code> (izin dibatasi ke folder adegan, katalog, dan storyboard video ini), lalu merender still per shot untuk kamu review. Perkiraan 10–30 menit; progres tampil di log job di atas.
          </p>
          <NoteBox value={sceneNote} onChange={setSceneNote} placeholder="Catatan untuk Scene Builder (opsional): gaya, objek yang harus ada, sudut kamera…" />
        </Section>
      )}

      <div className="space-y-2">
        {shots.map((s) => (
          <Card key={s.id} className="grid gap-4 sm:grid-cols-[132px_1fr]">
            <div>
              {d.clips.includes(s.id) ? (
                <video src={file(d.state.id, `output/clips/${s.id}/remotion.mp4`)} muted loop playsInline controls className="aspect-[9/16] w-full rounded-lg bg-black" />
              ) : d.stills.includes(s.id) ? (
                <a href={file(d.state.id, `output/stills/${s.id}.png`)} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={file(d.state.id, `output/stills/${s.id}.png`)} alt={`Still shot ${s.id}`} className="aspect-[9/16] w-full rounded-lg bg-black object-cover" />
                </a>
              ) : (
                <div className="grid aspect-[9/16] w-full place-items-center rounded-lg bg-panel-2 text-xs text-muted">{s.remotion ? 'belum ada still' : 'belum ada adegan'}</div>
              )}
              {d.kontak?.includes(s.id) && (
                <a href={file(d.state.id, `output/stills/kontak/${s.id}.jpg`)} target="_blank" rel="noreferrer" className="mt-1 block text-center text-xs text-accent hover:underline">
                  Lihat gerak (6 frame)
                </a>
              )}
            </div>
            <div className="space-y-1.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <b>Shot {s.id}</b> <Badge>{s.segment}</Badge>
                {s.overlay && <Badge tone="accent">{s.overlay}</Badge>}
                {s.remotion ? <Badge tone="ok">{s.remotion.composition}</Badge> : <Badge tone="warn">adegan baru</Badge>}
              </div>
              <p>{s.visual}</p>
              <p className="text-muted">🎙 {segText[s.segment]}</p>
              {s.newScene && <p className="text-warn">Brief: {s.newScene}</p>}
              {s.remotion && <p className="break-all font-mono text-xs text-muted">{JSON.stringify(s.remotion.props)}</p>}
              {canRevise && (
                <textarea
                  rows={2}
                  className="mt-1"
                  value={draft.shots[s.id] ?? ''}
                  onChange={(e) => setShotNote(s.id, e.target.value)}
                  placeholder={`Catatan revisi shot ${s.id} (opsional)`}
                />
              )}
            </div>
          </Card>
        ))}
      </div>

      {canRevise && (
        <Section
          title="Revisi adegan"
          right={
            <>
              {notedShots.length > 0 && <Badge tone="accent">{notedShots.length} shot ada catatan</Badge>}
              <span className="text-xs text-muted">Melanjutkan sesi Scene Builder yang sama</span>
            </>
          }
          footer={
            <>
              <Button disabled={running} busy={busy === 'still'} onClick={() => run('still', async () => { await act('render-stills'); await reload(); })}>Render ulang still</Button>
              <Button
                variant="primary"
                disabled={running || (!sceneNote.trim() && !notedShots.length)}
                busy={busy === 'rev'}
                onClick={() => run('rev', async () => { await act('revise-scenes', { note: sceneNote, shotNotes: Object.fromEntries(notedShots.map((sid) => [sid, draft.shots[sid]])) }); setDraft({ note: '', shots: {} }); await reload(); })}
              >
                Kirim revisi{notedShots.length ? ` (shot ${notedShots.join(', ')}${sceneNote.trim() ? ' + umum' : ''})` : ''}
              </Button>
            </>
          }
        >
          <NoteBox value={sceneNote} onChange={setSceneNote} placeholder="Catatan umum untuk seluruh adegan (opsional): warna bulu, latar, pencahayaan… Kalau diisi, still semua shot dirender ulang." />
        </Section>
      )}

      {shots.length > 0 && <SfxSection d={d} reload={reload} />}

      {shots.length > 0 && (
        <>
          <details className="text-sm">
            <summary className="cursor-pointer text-muted">Edit storyboard (JSON)</summary>
            <div className="mt-2 space-y-2">
              <textarea rows={14} className="font-mono text-xs" value={json || JSON.stringify(d.storyboard, null, 2)} onChange={(e) => setJson(e.target.value)} />
              <Button busy={busy === 'save'} onClick={() => run('save', async () => { await act('save-storyboard', { storyboard: JSON.parse(json || JSON.stringify(d.storyboard)) }); setJson(''); await reload(); })}>Simpan JSON</Button>
            </div>
          </details>
          <div className="flex justify-end">
            <Button variant="primary" disabled={needs.length > 0} title={needs.length ? 'Masih ada shot tanpa adegan' : ''} busy={busy === 'ok'} onClick={() => run('ok', async () => { await act('approve-storyboard'); await reload(); })}>✓ Approve storyboard (Gate 3)</Button>
          </div>
        </>
      )}
      <ErrorBox error={error} />
    </div>
  );
}

// ---- Efek suara (SFX) ----------------------------------------------------------------------
/** Ganti kata pemicu SFX yang tidak ada lagi di narasi: pilih dari kata-kata segmennya (aksi update-sfx). */
function TriggerFix({ d, i, reload }: P & { i: number }) {
  const x = d.sfx[i];
  const sug = d.wordSuggest.find((s) => s.kind === 'sfx' && s.key === x.name);
  return (
    <WordPicker
      key={sug ? sug.segment + sug.word : 'none'}
      suggest={sug}
      d={d}
      segment={x.segment}
      allowSegment
      label={<>Kata &ldquo;{x.word}&rdquo; tidak ada di narasi {x.segment}, SFX akan dilewati. Pilih kata pemicu baru:</>}
      save={async (word, segment) => { await api(`/api/videos/${d.state.id}/action`, { action: 'update-sfx', sfx: [{ i, name: x.name, word, segment }] }); await reload(); }}
    />
  );
}

/** Pilih kata dari teks segmen lalu simpan (dipakai untuk kata pemicu SFX & kata sinkron animasi). */
function WordPicker({ d, segment: initial, label, save, allowSegment, tone = 'err', suggest }: { d: Detail; segment: string; label: React.ReactNode; save: (word: string, segment: string) => Promise<unknown>; allowSegment?: boolean; tone?: 'err' | 'muted'; suggest?: { segment: string; word: string; reason: string } }) {
  const { busy, error, run } = useAction();
  const segs = d.storyboard?.segments ?? [];
  const [segment, setSegment] = useState(suggest && (allowSegment || suggest.segment === initial) ? suggest.segment : initial);
  const text = segs.find((s) => s.id === segment)?.text ?? '';
  const options = [...new Set(text.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}-]+/gu, '')).filter(Boolean))];
  const [word, setWord] = useState(suggest && suggest.segment === segment ? suggest.word : '');
  return (
    <div className="space-y-1.5">
      <p className={`text-xs ${tone === 'err' ? 'text-err' : 'text-muted'}`}>{label}</p>
      {suggest && (
        <p className="text-xs text-ok">
          ✨ Saran Claude: <b>&ldquo;{suggest.word}&rdquo;</b> ({suggest.segment}) · {suggest.reason}
        </p>
      )}
      {text && <p className="text-xs text-muted">{segment}: {text}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {allowSegment && (
          <select className="w-auto text-sm" value={segment} onChange={(e) => { setSegment(e.target.value); setWord(''); }} title="Segmen narasi">
            {segs.map((s) => <option key={s.id} value={s.id}>{s.id} · {s.label}</option>)}
          </select>
        )}
        <select className="w-auto min-w-40 text-sm" value={word} onChange={(e) => setWord(e.target.value)}>
          <option value="">Pilih kata…</option>
          {options.map((w) => <option key={w} value={w}>{w}</option>)}
        </select>
        <Button variant="primary" disabled={!word || d.state.job?.status === 'running'} busy={busy === 'w'} onClick={() => run('w', async () => { await save(word, segment); setWord(''); })}>Simpan</Button>
      </div>
      <ErrorBox error={error} />
    </div>
  );
}

/** Peringatan di atas halaman video (semua tab): hal yang membuat render salah/gagal, biasanya setelah script diubah. */
export function Warnings({ d, reload, go }: P & { go: (step: Step) => void }) {
  const bad = d.sfx.map((x, i) => ({ x, i })).filter(({ x }) => !x.triggerOk && !x.off);
  const gaps = d.segGaps.orphanShots.length + d.segGaps.emptySegments.length > 0;
  const { busy, error, run } = useAction();
  const sugShot = (w: { shot: string; prop: string }) => d.wordSuggest.find((s) => s.kind === 'shot' && s.key === `${w.shot}:${w.prop}`);
  if (!d.voStale.length && !bad.length && !d.shotWordsStale.length && !gaps) return null;
  const words = bad.length + d.shotWordsStale.length;
  return (
    <Section
      title={<span className="text-warn">⚠ Perlu diperbaiki sebelum render</span>}
      right={
        words > 0 && (
          <Button disabled={d.state.job?.status === 'running'} busy={busy === 'sug'} onClick={() => run('sug', async () => { await api(`/api/videos/${d.state.id}/action`, { action: 'suggest-words' }); await reload(); })}>
            ✨ {d.wordSuggest.length ? 'Rekomendasi ulang' : 'Minta rekomendasi kata'}
          </Button>
        )
      }
    >
      {busy === 'sug' && <p className="text-xs text-muted">Claude membaca narasi baru dan memilih kata yang paling pas… ±1–2 menit.</p>}
      <ErrorBox error={error} />
      {gaps && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p className="min-w-0 flex-1">
            Storyboard <b>tidak cocok</b> dengan script sekarang:{' '}
            {d.segGaps.orphanShots.length > 0 && <>shot {d.segGaps.orphanShots.join(', ')} memakai segmen yang sudah tidak ada. </>}
            {d.segGaps.emptySegments.length > 0 && <>Segmen {d.segGaps.emptySegments.join(', ')} belum punya shot. </>}
            Generate ulang storyboard (dengan catatan &ldquo;pertahankan adegan yang ada&rdquo;) atau edit shot di tab Storyboard.
          </p>
          <Button onClick={() => go('storyboard')}>Buka tab Storyboard</Button>
        </div>
      )}
      {d.voStale.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p className="min-w-0 flex-1">
            Narasi yang sudah diimport <b>tidak sama</b> dengan naskah sekarang (segmen {d.voStale.join(', ')}). Script berubah setelah narasi diupload, jadi suaranya masih versi lama. Generate ulang narasi utuh di ElevenLabs dari naskah baru, lalu upload.
          </p>
          <Button onClick={() => go('voice')}>Buka tab Voice</Button>
        </div>
      )}
      {d.shotWordsStale.map((w) => (
        <div key={w.shot + w.prop} className="border-t border-line pt-3 first:border-0 first:pt-0">
          <div className="mb-1 font-mono text-sm text-accent">Shot {w.shot} · {w.prop}</div>
          <WordPicker
            key={sugShot(w)?.word ?? 'none'}
            suggest={sugShot(w)}
            d={d}
            segment={w.segment}
            label={<>Animasi shot {w.shot} disinkronkan ke kata &ldquo;{w.word}&rdquo;, tapi kata itu tidak ada lagi di narasi {w.segment}. Render akan gagal. Pilih kata yang maknanya paling dekat:</>}
            save={async (word) => { await api(`/api/videos/${d.state.id}/action`, { action: 'update-shot-word', shot: w.shot, prop: w.prop, word }); await reload(); }}
          />
        </div>
      ))}
      {bad.map(({ x, i }) => (
        <div key={i} className="border-t border-line pt-3 first:border-0 first:pt-0">
          <div className="mb-1 font-mono text-sm text-accent">SFX {x.name}</div>
          <TriggerFix d={d} i={i} reload={reload} />
        </div>
      ))}
    </Section>
  );
}

function SfxSection({ d, reload }: P) {
  const { busy, error, run } = useAction();
  const running = d.state.job?.status === 'running';
  const act = (action: string, extra: object = {}) => api(`/api/videos/${d.state.id}/action`, { action, ...extra });
  // Satu file bisa dipicu beberapa kali; tampilkan per pemicu.
  const missing = d.sfx.filter((x) => !x.exists).length;
  const badTrigger = d.sfx.filter((x) => !x.triggerOk).length;
  return (
    <Section
      title="Efek suara (SFX)"
      right={
        <>
          {missing > 0 && <Badge tone="warn">{missing} belum ada</Badge>}
          {badTrigger > 0 && <Badge tone="err">{badTrigger} kata pemicu tidak ditemukan</Badge>}
          {d.sfx.length > 0 && missing === 0 && badTrigger === 0 && <Badge tone="ok">Siap</Badge>}
        </>
      }
      footer={
        <>
          <span className="mr-auto text-xs text-muted">
            Sumber: {d.freesound ? 'Freesound (CC0) → cadangan ElevenLabs AI' : 'ElevenLabs AI (isi FREESOUND_API_KEY di pipeline/.env untuk mencari di Freesound dulu)'}. SFX yang belum ada juga disiapkan otomatis saat render.
          </span>
          <Button variant={missing ? 'primary' : 'default'} disabled={running || d.sfx.length === 0} busy={busy === 'prep'} onClick={() => run('prep', async () => { await act('prepare-sfx'); await reload(); })}>Siapkan SFX</Button>
        </>
      }
    >
      {d.sfx.length === 0 ? (
        <p className="text-sm text-muted">Storyboard belum punya SFX. Generate ulang storyboard, atau tambahkan lewat Edit storyboard (JSON).</p>
      ) : (
        <div className="divide-y divide-line">
          {d.sfx.map((x, i) => (
            <div key={i} className="grid gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[132px_1fr_auto] sm:items-center sm:gap-4">
              <div>
                <div className="font-mono text-sm text-accent">{x.name}</div>
                <div className="text-xs text-muted">{x.segment} · “{x.word}” {x.triggerOk ? '' : '⚠'}</div>
              </div>
              <div className="min-w-0 space-y-1">
                {x.exists ? <audio controls src={`${x.url}?t=${d.state.updatedAt}`} className="h-8 w-full max-w-sm" /> : <Badge tone="warn">File belum ada</Badge>}
                {x.prompt && <p className="truncate text-xs text-muted" title={x.prompt}>{x.prompt}</p>}
                {!x.triggerOk ? (
                  <TriggerFix d={d} i={i} reload={reload} />
                ) : (
                  <details className="text-xs">
                    <summary className="cursor-pointer text-muted hover:text-text">Ganti kata pemicu</summary>
                    <div className="mt-1.5">
                      <WordPicker
                        d={d}
                        segment={x.segment}
                        allowSegment
                        tone="muted"
                        label={<>Sekarang: &ldquo;{x.word}&rdquo; ({x.segment}). SFX berbunyi saat kata ini diucapkan.</>}
                        save={async (word, segment) => { await api(`/api/videos/${d.state.id}/action`, { action: 'update-sfx', sfx: [{ i, name: x.name, word, segment }] }); await reload(); }}
                      />
                    </div>
                  </details>
                )}
              </div>
              <Button variant="ghost" disabled={running} busy={busy === 'r' + i} onClick={() => run('r' + i, async () => { await act('regen-sfx', { note: x.name }); await reload(); })}>Buat ulang (AI)</Button>
            </div>
          ))}
        </div>
      )}
      <ErrorBox error={error} />
    </Section>
  );
}

// ---- Voice over --------------------------------------------------------------------------
const linkBtn = 'inline-flex items-center gap-2 rounded-[9px] border border-line bg-panel px-3.5 py-2 text-[13px] font-semibold hover:border-accent hover:text-accent';

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="space-y-2">
      {items.map((it, i) => (
        <li key={i} className="grid grid-cols-[24px_1fr] gap-3 text-sm">
          <span className="grid size-6 place-items-center rounded-full bg-accent/12 text-xs font-semibold text-accent">{i + 1}</span>
          <span className="pt-0.5 text-muted">{it}</span>
        </li>
      ))}
    </ol>
  );
}

export function VoicePanel({ d, reload }: P) {
  const { busy, error, run } = useAction();
  const [voice, setVoice] = useState('narator');
  const [f, setF] = useState<File | null>(null);
  const running = d.state.job?.status === 'running';
  return (
    <div className="space-y-4">
      <Section title="1. Generate narasi di ElevenLabs" right={d.naskah && <CopyButton text={d.naskah} label="Copy naskah" />}>
        <Steps
          items={[
            <>Buka <a className="font-medium text-accent underline" href="https://elevenlabs.io/app/speech-synthesis/text-to-speech" target="_blank" rel="noreferrer">ElevenLabs Text to Speech</a>, pilih suara narator channel.</>,
            <>Model Multilingual v2 · Stability 40–50% · Similarity 75–80% · Style 20–35% · Speaker boost on.</>,
            <>Tempel <b className="text-text">seluruh</b> naskah di bawah (jangan diubah), generate, lalu download mp3.</>,
          ]}
        />
        <div className="rounded-lg border border-line bg-panel-2 p-3 text-sm leading-relaxed whitespace-pre-wrap">{d.naskah || <span className="text-muted">Naskah belum ada. Approve script dulu.</span>}</div>
      </Section>

      <Section
        title="2. Upload mp3"
        right={d.audioReady ? <Badge tone="ok">✓ Narasi sudah diimport</Badge> : <span className="text-xs text-muted">Otomatis dipotong per kalimat + timing kata</span>}
        footer={
          <>
          {d.state.job?.name === 'import-vo' && d.state.job.status === 'error' && d.voHistory.some((v) => v.active) && (
            <>
              <span className="mr-auto text-xs text-err">Import terakhir gagal. Kalau karena koneksi, import ulang narasi yang sudah diupload.</span>
              <Button disabled={running} busy={busy === 're'} onClick={() => run('re', async () => { await api(`/api/videos/${d.state.id}/action`, { action: 'reimport-vo' }); await reload(); })}>Import ulang</Button>
            </>
          )}
          <Button variant="primary" disabled={!f || running} busy={busy === 'up'} onClick={() => run('up', async () => {
            const fd = new FormData();
            fd.append('file', f!);
            fd.append('voice', voice);
            fd.append('lastModified', String(f!.lastModified));
            const res = await fetch(`/api/videos/${d.state.id}/voice`, { method: 'POST', body: fd });
            if (!res.ok) throw new Error((await res.json()).error);
            await reload();
          })}>Upload &amp; import</Button>
          </>
        }
      >
        <Row label="Nama suara" sub="dipakai sebagai nama file"><input value={voice} onChange={(e) => setVoice(e.target.value)} placeholder="narator" /></Row>
        <Row label="File mp3"><input type="file" accept="audio/*" onChange={(e) => setF(e.target.files?.[0] ?? null)} /></Row>
        {d.voHistory.length > 0 && (
          <Row label="Riwayat narasi" sub="lokasi file di laptop">
            <div className="space-y-2">
              {d.voHistory.map((v) => (
                <div key={v.saved} className={`space-y-2 rounded-lg border p-3 text-sm ${v.active ? 'border-accent/40 bg-accent/5' : 'border-line'}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="min-w-0 truncate" title={v.original}>{v.original}</b>
                    {v.segments ? <Badge tone="accent">timpa {v.segments.join(', ')}</Badge> : v.active ? <Badge tone="ok">dipakai</Badge> : <Badge>arsip</Badge>}
                    <span className="ml-auto shrink-0 text-xs text-muted">{v.at.replace('T', ' ')} · {(v.size / 1048576).toFixed(1)} MB</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded bg-panel-2 px-2 py-1 font-mono text-xs text-muted" title={v.abs}>{v.abs}</code>
                    <CopyButton text={v.abs} label="Copy path" />
                    <Button onClick={() => run(`rv-${v.saved}`, () => api(`/api/videos/${d.state.id}/action`, { action: 'reveal-vo', note: v.saved }))}>
                      <FolderOpen className="size-4" /> Finder
                    </Button>
                    <Button variant="danger" disabled={running} busy={busy === `dv-${v.saved}`} title="Hapus file narasi ini" onClick={() => {
                      const msg = v.active
                        ? `Hapus narasi yang sedang dipakai "${v.original}"?\n\nAudio yang sudah diimport tetap ada sampai kamu upload narasi baru.`
                        : `Hapus arsip narasi "${v.original}" (${v.at.replace('T', ' ')})?`;
                      if (!confirm(msg)) return;
                      run(`dv-${v.saved}`, async () => { await api(`/api/videos/${d.state.id}/action`, { action: 'delete-vo', note: v.saved }); await reload(); });
                    }}>
                      <Trash2 className="size-4" /> Hapus
                    </Button>
                  </div>
                  <audio controls preload="none" src={file(d.state.id, v.saved)} className="h-8 w-full" />
                </div>
              ))}
            </div>
          </Row>
        )}
      </Section>
      <ErrorBox error={error} />
    </div>
  );
}

// ---- Render ------------------------------------------------------------------------------
export function RenderPanel({ d, reload }: P) {
  const { busy, error, run } = useAction();
  const running = d.state.job?.status === 'running';
  return (
    <div className="space-y-4">
      <Section
        title="Render video"
        right={!d.audioReady ? <Badge tone="warn">Narasi belum diimport</Badge> : d.hasFinal ? <Badge tone="ok">Video final ada</Badge> : undefined}
        footer={
          <Button variant="primary" disabled={running || !d.audioReady} busy={busy === 'r'} onClick={() => run('r', async () => { await api(`/api/videos/${d.state.id}/action`, { action: 'render' }); await reload(); })}>
            {d.hasFinal ? 'Render ulang' : 'Mulai render'}
          </Button>
        }
      >
        <Steps items={['Render semua shot Remotion (durasi mengikuti narasi).', 'Rakit video final: subtitle, label, SFX, musik.', 'Perkiraan 10–20 menit. Hindari aplikasi berat selama render.']} />
        <ErrorBox error={error} />
      </Section>
      {d.audioReady && (
        <Section title="Review suara">
          <SoundReview d={d} reload={reload} renderButton={false} />
        </Section>
      )}
    </div>
  );
}

// ---- Review (Gate 4) ------------------------------------------------------------------
export function ReviewPanel({ d, reload }: P) {
  const { busy, error, run } = useAction();
  const act = (action: string, extra: object = {}) => api(`/api/videos/${d.state.id}/action`, { action, ...extra });
  if (!d.hasFinal) return <Section title="Review video"><p className="text-sm text-muted">Video final belum ada. Render dulu.</p></Section>;
  return (
    <div className="grid gap-4 md:grid-cols-[300px_1fr]">
      <video src={file(d.state.id, 'output/final.mp4')} controls playsInline className="aspect-[9/16] w-full rounded-xl bg-black" />
      <div className="space-y-4">
        <Section
          title="Checklist review"
          footer={
            <>
              <Button onClick={() => run('b3', async () => { await act('set-step', { step: 'script' }); await reload(); })}>Revisi script</Button>
              <Button onClick={() => run('b2', async () => { await act('set-step', { step: 'voice' }); await reload(); })}>Ganti narasi</Button>
              <Button onClick={() => run('b', async () => { await act('set-step', { step: 'storyboard' }); await reload(); })}>Revisi storyboard</Button>
              <Button variant="primary" busy={busy === 'ok'} onClick={() => run('ok', async () => { await act('approve-video'); await reload(); })}>✓ Approve video (Gate 4)</Button>
            </>
          }
        >
          <ul className="space-y-2">
            {['Hook 3 detik pertama bikin penasaran?', 'Narasi jelas, tempo pas, tidak ada kata yang salah ucap?', 'Animasi sinkron dengan narasi (terutama momen kunci)?', 'Subtitle & label terbaca, tidak menutupi objek penting?', 'Durasi sesuai format (singkat ≤60 dtk, panjang 60–90 dtk)?'].map((q) => (
              <li key={q}>
                <label className="flex cursor-pointer items-center gap-3 text-sm"><input type="checkbox" /> {q}</label>
              </li>
            ))}
          </ul>
        </Section>
        <ErrorBox error={error} />
        <Section title="Review suara">
          <SoundReview d={d} reload={reload} />
        </Section>
      </div>
    </div>
  );
}

// ---- Upload (4 platform) ------------------------------------------------------------------
/** Kit upload yang sama dengan halaman Jadwal upload: file, caption per platform, catatan tayang + link.
 *  Video otomatis `done` kalau semua akun aktif sudah dicatat tayang (lib/jadwal.ts). */
export function PublishPanel({ d, reload }: P) {
  const { busy, error, run } = useAction();
  const [data, setData] = useState<JadwalData | null>(null);
  useEffect(() => {
    api<JadwalData>('/api/jadwal').then(setData).catch(() => setData(null));
  }, [d.state.id]);
  const post = (body: object, key = 'x') =>
    run(key, async () => {
      const next = await api<JadwalData>('/api/jadwal', body);
      setData(next);
      if (next.videos.find((v) => v.id === d.state.id)?.step !== d.state.step) await reload();
    });
  const v = data?.videos.find((x) => x.id === d.state.id);
  if (!data) return <Skeleton className="h-96" />;
  if (!v) return <Section title="Upload"><p className="text-sm text-muted">Data upload video ini tidak ditemukan.</p></Section>;
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <a href={`/jadwal?v=${d.state.id}`} className="text-xs font-semibold text-accent hover:underline">Atur jam tayang di Jadwal upload →</a>
      </div>
      <ErrorBox error={error} />
      <Kit v={v} data={data} pls={activePlatforms(data)} busy={busy} post={post} />
    </div>
  );
}

// ---- Biaya Claude per video --------------------------------------------------------------
const tok = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} jt` : n >= 1e3 ? `${Math.round(n / 1e3)} rb` : String(n));
const usd = (n: number) => `$${n.toFixed(2)}`;
const agentName = (a: string) => AGENTS.find((x) => x.id === a)?.name ?? a;

/** Ringkasan pemakaian Claude video ini (data/biaya.jsonl). Estimasi setara harga API, bukan tagihan (pakai langganan). */
export function UsageCard({ u }: { u: Detail['usage'] }) {
  if (!u.total.calls)
    return (
      <Card className="flex flex-wrap items-center gap-2 text-sm">
        <b>Pemakaian Claude</b>
        <Badge>-</Badge>
        {u.note && <span className="text-xs text-muted">{u.note}</span>}
      </Card>
    );
  const allTok = (s: Detail['usage']['total']) => s.input + s.output + s.cacheWrite + s.cacheRead;
  return (
    <Card className="text-sm">
      {u.note && <p className="mb-2 text-xs text-warn">{u.note}</p>}
      <details>
        <summary className="flex cursor-pointer items-center gap-2">
          <b>Pemakaian Claude</b>
          <Badge tone="accent">{tok(allTok(u.total))} token</Badge>
          <span className="text-xs text-muted">{tok(u.total.output)} output · {tok(u.total.cacheRead)} konteks · {u.total.calls} panggilan</span>
          <span className="ml-auto text-xs text-muted">≈ {usd(u.total.costUsd)} kalau lewat API (bukan tagihan langganan)</span>
        </summary>
        <div className="mt-3 space-y-3">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-muted">
                <tr><th className="py-1 pr-3 font-medium">Agent</th><th className="pr-3 font-medium">Panggilan</th><th className="pr-3 font-medium">Output</th><th className="pr-3 font-medium">Konteks (cache baca)</th><th className="pr-3 font-medium">Cache tulis</th><th className="pr-3 font-medium">Total token</th><th className="font-medium">≈ API</th></tr>
              </thead>
              <tbody>
                {Object.entries(u.byAgent).map(([a, s]) => (
                  <tr key={a} className="border-t border-line">
                    <td className="py-1 pr-3">{agentName(a)}</td><td className="pr-3">{s.calls}</td><td className="pr-3">{tok(s.output)}</td><td className="pr-3">{tok(s.cacheRead)}</td><td className="pr-3">{tok(s.cacheWrite)}</td><td className="pr-3 text-text">{tok(allTok(s))}</td><td>{usd(s.costUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-1">
            {u.entries.map((e, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="font-mono">{e.at.replace('T', ' ')}</span>
                <span className="text-text">{e.job ? jobLabel(e.job) : agentName(e.agent)}</span>
                {!e.ok && <Badge tone="err">gagal</Badge>}
                {e.turns !== undefined && <span>{e.turns} langkah</span>}
                <span className="ml-auto">{tok(e.output)} output · {tok(e.cacheRead)} konteks · ≈ {usd(e.costUsd)}</span>
              </div>
            ))}
          </div>
        </div>
      </details>
    </Card>
  );
}

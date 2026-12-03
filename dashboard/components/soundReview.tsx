'use client';
// Panel "Review suara" (tahap Render & Review): atur SFX (volume, geser waktu, matikan, hapus) dan timpa narasi
// per kalimat tanpa upload ulang narasi utuh. Revisi di sini BUKAN masukan untuk agent (tidak masuk feedback.jsonl).
// Server: aksi `update-sfx` (app/api/videos/[id]/action) + upload `segments` (app/api/videos/[id]/voice → import-vo --segments).
import { Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import type { Detail } from './panels';
import { Badge, Button, CopyButton, ErrorBox, api, useAction } from './ui';

type Edit = { volume: number; offset: number; off: boolean; remove: boolean };
type P = { d: Detail; reload: () => Promise<void>; renderButton?: boolean };

const audioUrl = (id: string, p: string, v: string) => `/api/files/${id}/${p}?t=${encodeURIComponent(v)}`;
const initial = (d: Detail): Edit[] => d.sfx.map((x) => ({ volume: x.volume ?? 1, offset: x.offset ?? 0, off: !!x.off, remove: false }));

function Box({ title, right, children, footer }: { title: string; right?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line">
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel-2 px-4 py-2.5">
        <h4 className="text-sm font-semibold">{title}</h4>
        <div className="ml-auto flex flex-wrap items-center gap-2">{right}</div>
      </div>
      <div className="p-4">{children}</div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-3">{footer}</div>}
    </div>
  );
}

const num = 'w-20 rounded-lg border border-line bg-bg px-2 py-1 text-sm';

export function SoundReview({ d, reload, renderButton = true }: P) {
  const { busy, error, run } = useAction();
  const running = d.state.job?.status === 'running';
  const id = d.state.id;
  const v = d.state.updatedAt ?? '';

  // ---- SFX ----
  const [edits, setEdits] = useState<Edit[]>(() => initial(d));
  const [base, setBase] = useState(() => JSON.stringify(initial(d)));
  // muat ulang dari server setelah simpan/render (daftar SFX bisa berubah)
  const fresh = JSON.stringify(initial(d));
  if (fresh !== base) {
    setBase(fresh);
    setEdits(initial(d));
  }
  const dirty = JSON.stringify(edits) !== base;
  const set = (i: number, p: Partial<Edit>) => setEdits((es) => es.map((e, k) => (k === i ? { ...e, ...p } : e)));

  // ---- Narasi: bisukan kata / timpa kalimat ----
  const segs = d.storyboard?.segments ?? [];
  const mutes = d.storyboard?.voMute ?? [];
  const [sel, setSel] = useState<{ seg: string; a: number; b: number } | null>(null);
  const [redo, setRedo] = useState<string | null>(null); // segmen yang kalimatnya mau ditimpa
  const [voice, setVoice] = useState('narator');
  const [f, setF] = useState<File | null>(null);
  const wordsOf = (seg: { id: string; text: string }) => d.voWords?.[seg.id] ?? seg.text.split(/\s+/).filter(Boolean);
  const isMuted = (seg: string, k: number) => mutes.some((m) => m.segment === seg && k >= m.from && k <= m.to);
  // klik 1 = pilih satu kata, klik kata lain = jadikan rentang, klik lagi = mulai baru
  const clickWord = (seg: string, k: number) =>
    setSel((s) => (!s || s.seg !== seg ? { seg, a: k, b: k } : s.a === s.b ? (k === s.a ? null : { seg, a: Math.min(s.a, k), b: Math.max(s.a, k) }) : { seg, a: k, b: k }));
  const saveMutes = (list: typeof mutes) => api(`/api/videos/${id}/action`, { action: 'update-vomute', voMute: list });

  return (
    <div className="space-y-4">
      <Box
        title="Efek suara (SFX)"
        right={dirty ? <Badge tone="warn">Belum disimpan</Badge> : <span className="text-xs text-muted">{(d.storyboard as { sfxMix?: string } | null)?.sfxMix === 'natural' ? 'Volume 1 = natural (±10 dB di bawah narasi)' : 'Volume 1 = asli'} · geser (detik) dari kata pemicu</span>}
        footer={
          <>
            {dirty && <Button variant="ghost" onClick={() => setEdits(JSON.parse(base))}>Batal</Button>}
            <Button variant="primary" disabled={!dirty || running} busy={busy === 'sfx'} onClick={() => run('sfx', async () => {
              await api(`/api/videos/${id}/action`, { action: 'update-sfx', sfx: edits.map((e, i) => ({ i, name: d.sfx[i].name, ...e })) });
              await reload();
            })}>Simpan SFX</Button>
          </>
        }
      >
        {d.sfx.length === 0 ? (
          <p className="text-sm text-muted">Video ini tidak punya SFX.</p>
        ) : (
          <div className="divide-y divide-line">
            {d.sfx.map((x, i) => {
              const e = edits[i];
              if (!e) return null;
              const dim = e.remove || e.off;
              return (
                <div key={i} className={`grid gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[150px_minmax(0,1fr)_auto] sm:items-center sm:gap-4 ${dim ? 'opacity-55' : ''}`}>
                  <div className="min-w-0">
                    <div className={`truncate font-mono text-sm text-accent ${e.remove ? 'line-through' : ''}`} title={x.name}>{x.name}</div>
                    <div className="text-xs text-muted">{x.segment} · “{x.word}”{x.triggerOk ? '' : ' ⚠'}</div>
                  </div>
                  <div className="min-w-0">
                    {x.exists ? <audio controls preload="none" src={`${x.url}?t=${encodeURIComponent(v)}`} className="h-8 w-full max-w-xs" /> : <Badge tone="warn">File belum ada</Badge>}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <label className="flex items-center gap-1.5 text-muted">Volume
                      <input type="number" min={0} max={2} step={0.1} value={e.volume} disabled={e.remove} onChange={(ev) => set(i, { volume: Number(ev.target.value) })} className={num} />
                    </label>
                    <label className="flex items-center gap-1.5 text-muted">Geser
                      <input type="number" min={-3} max={3} step={0.1} value={e.offset} disabled={e.remove} onChange={(ev) => set(i, { offset: Number(ev.target.value) })} className={num} />
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5 text-muted" title="Matikan tanpa menghapus (bisa dinyalakan lagi)">
                      <input type="checkbox" checked={!e.off} disabled={e.remove} onChange={(ev) => set(i, { off: !ev.target.checked })} /> Aktif
                    </label>
                    {e.remove ? (
                      <Button variant="ghost" onClick={() => set(i, { remove: false })}><Undo2 className="size-4" /> Batal hapus</Button>
                    ) : (
                      <Button variant="danger" onClick={() => set(i, { remove: true })}><Trash2 className="size-4" /> Hapus</Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Box>

      {d.audioReady && segs.length > 0 && (
        <Box title="Narasi" right={<span className="text-xs text-muted">Klik kata untuk membisukannya (klik kata kedua = rentang)</span>}>
          <div className="divide-y divide-line">
            {segs.map((s) => {
              const ws = wordsOf(s);
              const mine = mutes.map((m, i) => ({ ...m, i })).filter((m) => m.segment === s.id);
              const picked = sel?.seg === s.id ? ws.slice(sel.a, sel.b + 1).join(' ') : '';
              return (
                <div key={s.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-3">
                    <b className="font-mono text-sm">{s.id}</b>
                    <audio controls preload="none" src={audioUrl(id, `output/audio/${s.id}.mp3`, v)} className="h-8 min-w-0 flex-1 sm:max-w-xs" />
                    <Button variant="ghost" onClick={() => { setRedo((r) => (r === s.id ? null : s.id)); setF(null); }}>{redo === s.id ? 'Tutup' : 'Rekam ulang kalimat'}</Button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {ws.map((w, k) => {
                      const on = sel?.seg === s.id && k >= sel.a && k <= sel.b;
                      const mu = isMuted(s.id, k);
                      return (
                        <button key={k} type="button" onClick={() => clickWord(s.id, k)} title={mu ? 'Dibisukan' : 'Pilih kata'}
                          className={`rounded-md px-1.5 py-0.5 text-[13px] transition ${on ? 'bg-accent text-white' : mu ? 'bg-err/10 text-err line-through' : 'hover:bg-panel-2'}`}>
                          {w}
                        </button>
                      );
                    })}
                  </div>
                  {picked && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-accent/40 bg-accent/5 px-3 py-2 text-sm">
                      <span className="min-w-0 flex-1">Dipilih: <b>“{picked}”</b></span>
                      <Button variant="primary" disabled={running} busy={busy === 'mute'} onClick={() => run('mute', async () => {
                        await saveMutes([...mutes, { segment: s.id, from: sel!.a, to: sel!.b }]);
                        setSel(null);
                        await reload();
                      })}>Bisukan</Button>
                      <Button variant="ghost" onClick={() => setSel(null)}>Batal</Button>
                    </div>
                  )}
                  {mine.map((m) => (
                    <div key={m.i} className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span>🔇 Dibisukan: <b className="text-text">“{ws.slice(m.from, m.to + 1).join(' ')}”</b> · tidak tampil di subtitle</span>
                      <Button variant="ghost" disabled={running} busy={busy === `um${m.i}`} onClick={() => run(`um${m.i}`, async () => { await saveMutes(mutes.filter((_, i) => i !== m.i)); await reload(); })}>
                        <Undo2 className="size-4" /> Suarakan lagi
                      </Button>
                    </div>
                  ))}
                  {redo === s.id && (
                    <div className="space-y-2 rounded-lg border border-line bg-panel-2 p-3 text-sm">
                      <div className="flex items-start gap-2">
                        <p className="min-w-0 flex-1">Untuk mengganti intonasi/pengucapan: generate di ElevenLabs (suara & pengaturan sama) <b>kalimat ini saja</b>, persis, lalu upload. Kalimat lain tidak berubah.</p>
                        <CopyButton text={s.text} label="Copy teks" />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input value={voice} onChange={(e) => setVoice(e.target.value)} placeholder="narator" className="w-28" title="Nama suara (dipakai di nama file)" />
                        <input type="file" accept="audio/*" onChange={(e) => setF(e.target.files?.[0] ?? null)} className="max-w-[240px] text-xs" />
                        <Button variant="primary" disabled={!f || running} busy={busy === 'seg'} onClick={() => run('seg', async () => {
                          const fd = new FormData();
                          fd.append('file', f!);
                          fd.append('voice', voice);
                          fd.append('segments', s.id);
                          fd.append('lastModified', String(f!.lastModified));
                          const res = await fetch(`/api/videos/${id}/voice`, { method: 'POST', body: fd });
                          if (!res.ok) throw new Error((await res.json()).error);
                          setRedo(null);
                          setF(null);
                          await reload();
                        })}>Upload &amp; timpa {s.id}</Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-muted">Kata yang dibisukan biasanya diisi SFX/klip lain (atur waktunya lewat Geser di daftar SFX). Semua perubahan baru masuk video setelah render ulang.</p>
        </Box>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        <span className="text-xs text-muted">Perubahan suara baru masuk video setelah render ulang (klip gambar yang tidak berubah dilewati).</span>
        {renderButton && <Button disabled={running || dirty || !d.audioReady} busy={busy === 'rr'} title={dirty ? 'Simpan SFX dulu' : undefined} onClick={() => run('rr', async () => { await api(`/api/videos/${id}/action`, { action: 'render' }); await reload(); })}>
          Render ulang
        </Button>}
      </div>
      <ErrorBox error={error} />
    </div>
  );
}

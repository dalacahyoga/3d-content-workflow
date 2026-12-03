'use client';
// Bank ide + Gate 1 (pilih ide → jadi video baru).
import { ArrowUp, Boxes, Check, CircleCheck, Eye, Lightbulb, MessageCircle, Sparkles, Square, Trash2, TriangleAlert, Users, X, Zap } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Bubble, useChat } from '@/components/chat';
import { Badge, Button, Card, ErrorBox, GayaBadge, GayaPicker, PageHeader, api, useAction } from '@/components/ui';
import { gayaOf, isGaya, type Gaya } from '@/lib/gaya';

// chat = jumlah pesan chat ide (dari GET /api/ideas)
type Idea = { id: string; topic: string; hook: string; wow: string; reuse: string; why: string; status: 'new' | 'approved' | 'rejected'; source: string; videoId?: string; chat?: number; gaya?: Gaya; gayaWhy?: string };
type Show = 'new' | 'approved' | 'rejected' | 'all';
const SHOWS: [Show, string][] = [['new', 'Belum dipilih'], ['approved', 'Dipilih'], ['rejected', 'Ditolak'], ['all', 'Semua']];
type Assets = { parts: string[]; compositions: { id: string; description: string }[] };

/** Pecah teks "pakai ulang" jadi daftar komponen. Item "baru: …" = butuh adegan/objek baru. */
const parseReuse = (r: string) => r.split(',').map((x) => x.trim()).filter(Boolean);
const isNew = (c: string) => /^baru\s*:/i.test(c);
const needsNewScene = (i: Idea) => parseReuse(i.reuse).some(isNew);

function Chip({ name }: { name: string }) {
  return (
    <span className={`inline-flex max-w-full items-center truncate rounded-md px-1.5 py-0.5 font-mono text-[11px] ${isNew(name) ? 'bg-warn/12 text-warn' : 'bg-accent/10 text-accent'}`}>
      {name}
    </span>
  );
}

function Readiness({ i }: { i: Idea }) {
  // Kesiapan adegan hanya relevan sebelum diproduksi; setelah jadi video, adegan barunya sudah dibuat Scene Builder.
  if (i.videoId) return null;
  return needsNewScene(i) ? (
    <Badge tone="warn"><TriangleAlert className="mr-1 size-3" /> Butuh adegan baru</Badge>
  ) : (
    <Badge tone="ok"><CircleCheck className="mr-1 size-3" /> Komponen tersedia</Badge>
  );
}

function Field({ icon: Icon, label, children }: { icon: React.ComponentType<{ className?: string }>; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
        <Icon className="size-3.5" /> {label}
      </div>
      {children}
    </div>
  );
}

/** Panel pratinjau: isi lengkap ide + penjelasan tiap komponen dari katalog animasi. */
function Preview({ idea, assets, onClose, actions }: { idea: Idea; assets: Assets | null; onClose: () => void; actions: React.ReactNode }) {
  const describe = (c: string) => {
    const name = c.split('(')[0].trim().toLowerCase();
    const part = assets?.parts.find((p) => p.toLowerCase().startsWith(name));
    const comp = assets?.compositions.find((x) => x.id.toLowerCase() === name.split(' ')[0]);
    return part?.replace(/^[^(]*\(?/, '').replace(/\)$/, '') || comp?.description || '';
  };
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-line bg-panel p-6 shadow-card sm:rounded-2xl">
        <button onClick={onClose} aria-label="Tutup" className="absolute right-4 top-4 rounded-lg p-1 text-muted hover:text-text"><X className="size-5" /></button>
        <div className="mb-1 text-xs font-medium text-muted">Ide #{idea.id.slice(1)}</div>
        <h2 className="pr-8 text-xl font-semibold leading-snug">{idea.topic}</h2>
        <div className="mt-2"><Readiness i={idea} /></div>

        <blockquote className="mt-5 rounded-lg border-l-4 border-accent bg-accent/8 px-4 py-3 text-lg font-medium italic leading-snug">“{idea.hook}”</blockquote>
        <p className="mt-1.5 text-xs text-muted">Draft hook · diucapkan di 3 detik pertama</p>

        <div className="mt-5 space-y-4">
          <Field icon={Zap} label="Momen wow"><p className="text-[15px] leading-relaxed">{idea.wow}</p></Field>
          <Field icon={Users} label="Kenapa menarik"><p className="text-[15px] leading-relaxed text-muted">{idea.why || '—'}</p></Field>
          {idea.gaya && (
            <Field icon={Users} label="Saran gaya">
              <p className="flex flex-wrap items-center gap-2 text-sm text-muted"><GayaBadge gaya={idea.gaya} />{idea.gayaWhy}</p>
            </Field>
          )}
          <Field icon={Boxes} label="Animasi yang dipakai">
            <ul className="space-y-2">
              {parseReuse(idea.reuse).map((c) => (
                <li key={c} className="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:gap-3">
                  <span className="shrink-0"><Chip name={c} /></span>
                  <span className="text-sm text-muted">{isNew(c) ? 'Perlu dibuat di Claude Code saat tahap storyboard' : describe(c) || 'Komponen di remotion/'}</span>
                </li>
              ))}
            </ul>
          </Field>
        </div>
        <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-4">{actions}</div>
      </div>
    </div>
  );
}

// ── Chat per ide ────────────────────────────────────────────────────────────
// Claude (Asisten, hanya baca) tidak mengubah ide sendiri: usulan perubahan ditulis di blok ```usulan {json}```
// lalu owner menekan "Terapkan" (POST /api/ideas/<id> action update). Lihat ideaContext di lib/assistant.ts.
const FIELD_LABEL: Record<string, string> = { topic: 'Judul', hook: 'Hook', wow: 'Momen wow', why: 'Kenapa menarik', reuse: 'Animasi' };
const USULAN = /```usulan[^\n]*\n([\s\S]*?)```/g;
type Fields = Record<string, string>;

function proposals(text: string): Fields[] {
  const out: Fields[] = [];
  for (const m of text.matchAll(USULAN)) {
    try {
      const o = JSON.parse(m[1]) as Record<string, unknown>;
      const f = Object.fromEntries(Object.entries(o).filter(([k, v]) => k in FIELD_LABEL && typeof v === 'string' && v.trim())) as Fields;
      if (Object.keys(f).length) out.push(f);
    } catch {}
  }
  return out;
}
// Blok usulan tampil sebagai kartu "Terapkan", bukan kode; blok yang belum selesai di-stream disembunyikan.
const stripUsulan = (t: string) => t.replace(USULAN, '').replace(/```usulan[\s\S]*$/, '').trim();

function Proposal({ fields, idea, onApply }: { fields: Fields; idea: Idea; onApply: (f: Fields) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const applied = Object.entries(fields).every(([k, v]) => (idea as unknown as Fields)[k] === v.trim());
  return (
    <div className="mt-2 space-y-2 rounded-xl border border-accent/40 bg-accent/6 p-3">
      {Object.entries(fields).map(([k, v]) => (
        <div key={k}>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{FIELD_LABEL[k]}</div>
          <div className="text-[13px] leading-snug">{v}</div>
        </div>
      ))}
      <div className="flex items-center gap-2">
        {applied ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-ok"><Check className="size-3.5" /> Sudah diterapkan</span>
        ) : idea.videoId ? (
          <span className="text-xs text-muted">Ide sudah jadi video; ubah lewat halaman video</span>
        ) : (
          <Button variant="primary" busy={busy} onClick={async () => {
            setBusy(true);
            setErr('');
            try {
              await onApply(fields);
            } catch (e) {
              setErr(e instanceof Error ? e.message : String(e));
            } finally {
              setBusy(false);
            }
          }}>Terapkan</Button>
        )}
        {err && <span className="text-xs text-err">{err}</span>}
      </div>
    </div>
  );
}

function ChatInput({ onSend, busy, onStop, autoFocus, placeholder }: { onSend: (t: string) => void; busy?: boolean; onStop?: () => void; autoFocus?: boolean; placeholder: string }) {
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (autoFocus) box.current?.focus();
  }, [autoFocus, busy]);
  const submit = () => {
    if (!text.trim() || busy) return;
    onSend(text);
    setText('');
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex items-end gap-2">
      <textarea
        ref={box}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        rows={1}
        placeholder={placeholder}
        className="max-h-32 min-h-[36px] flex-1 resize-none rounded-xl border border-line bg-bg px-3 py-2 text-[13px] outline-none focus:border-accent"
        style={{ fieldSizing: 'content' } as React.CSSProperties}
      />
      {busy ? (
        <button type="button" onClick={onStop} title="Hentikan" aria-label="Hentikan" className="grid size-9 shrink-0 place-items-center rounded-xl bg-panel-2 text-text hover:text-err">
          <Square className="size-3.5 fill-current" />
        </button>
      ) : (
        <button type="submit" disabled={!text.trim()} title="Kirim ke Claude (Enter)" aria-label="Kirim ke Claude" className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-fg hover:bg-primary-hover disabled:opacity-40">
          <ArrowUp className="size-4" />
        </button>
      )}
    </form>
  );
}

/** Jendela chat satu ide. `first` = pesan dari kolom chat kartu, langsung dikirim setelah riwayat dimuat. */
function IdeaChat({ idea, first, onClose, onApplied }: { idea: Idea; first: string; onClose: () => void; onApplied: (i: Idea) => void }) {
  const { msgs, busy, send, stop, load } = useChat({ extra: () => ({ ideaId: idea.id }) });
  const list = useRef<HTMLDivElement>(null);
  const started = useRef(false); // StrictMode menjalankan efek dua kali: jangan kirim pesan pertama dobel
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    load(`idea-${idea.id}`).then(() => {
      if (first) send(first);
    });
  }, []);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  const apply = async (fields: Fields) => onApplied(await api<Idea>(`/api/ideas/${idea.id}`, { action: 'update', fields }));

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal aria-label={`Chat ide ${idea.topic}`}>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative flex h-[min(720px,92vh)] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-line bg-panel shadow-card sm:rounded-2xl">
        <header className="flex items-start gap-3 border-b border-line px-5 py-4">
          <MessageCircle className="mt-0.5 size-5 shrink-0 text-accent" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-muted">Chat ide #{idea.id.slice(1)} · Claude hanya membaca; perubahan lewat tombol Terapkan</div>
            <h2 className="truncate text-base font-semibold" title={idea.topic}>{idea.topic}</h2>
            <p className="mt-1 line-clamp-2 text-[13px] italic text-muted" title={idea.hook}>“{idea.hook}”</p>
          </div>
          <button onClick={onClose} aria-label="Tutup" className="rounded-lg p-1 text-muted hover:text-text"><X className="size-5" /></button>
        </header>
        <div ref={list} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-bg px-5 py-4">
          {msgs.length === 0 && !busy && <p className="my-auto text-center text-sm text-muted">Tanya atau minta Claude mengubah ide ini, mis. “kasih 5 alternatif hook”.</p>}
          {msgs.map((m, k) => {
            const live = busy && k === msgs.length - 1;
            const props = m.role === 'assistant' && !live ? proposals(m.text) : [];
            return (
              <Bubble key={k} m={m} live={live} strip={stripUsulan}>
                {props.map((f, j) => <Proposal key={j} fields={f} idea={idea} onApply={apply} />)}
              </Bubble>
            );
          })}
        </div>
        <div className="border-t border-line p-3">
          <ChatInput onSend={send} busy={busy} onStop={stop} autoFocus placeholder="Balas Claude…" />
        </div>
      </div>
    </div>
  );
}

export default function Ideas() {
  const router = useRouter();
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [assets, setAssets] = useState<Assets | null>(null);
  const [focus, setFocus] = useState('');
  const [count, setCount] = useState(6);
  const [show, setShow] = useState<Show>('new');
  const [preview, setPreview] = useState<Idea | null>(null);
  const [chat, setChat] = useState<{ idea: Idea; first: string } | null>(null);
  const { busy, error, run } = useAction();
  // Gaya pilihan owner per ide sebelum Produksi; default = saran Idea Scout, lalu kartun
  const [gayaPick, setGayaPick] = useState<Record<string, Gaya>>({});
  const gayaFor = (i: Idea): Gaya => gayaPick[i.id] ?? (isGaya(i.gaya) ? i.gaya : 'kartun');
  const [videoGaya, setVideoGaya] = useState<Record<string, Gaya>>({});
  const load = () => api<Idea[]>('/api/ideas').then(setIdeas);
  useEffect(() => {
    load();
    api<Assets>('/api/assets').then(setAssets).catch(() => {});
    api<{ id: string; gaya?: string; eksperimen?: boolean }[]>('/api/videos').then((vs) => setVideoGaya(Object.fromEntries(vs.map((v) => [v.id, gayaOf(v)])))).catch(() => {});
  }, []);

  const list = ideas.filter((i) => show === 'all' || i.status === show).slice().reverse();
  const count_ = (k: Show) => (k === 'all' ? ideas.length : ideas.filter((i) => i.status === k).length);

  const actionsFor = (i: Idea, inPreview = false) => (
    <>
      {i.status === 'new' && (
        <>
          <div className="flex w-full items-center gap-2">
            <span className="text-xs text-muted">Gaya</span>
            <GayaPicker value={gayaFor(i)} saran={i.gaya} onChange={(g) => setGayaPick((m) => ({ ...m, [i.id]: g }))} />
          </div>
          <Button variant="primary" busy={busy === i.id} onClick={() => run(i.id, async () => {
            const v = await api<{ id: string }>(`/api/ideas/${i.id}`, { action: 'approve', gaya: gayaFor(i) });
            router.push(`/videos/${v.id}`);
          })}>Produksi</Button>
          {!inPreview && <Button onClick={() => setPreview(i)}><Eye className="size-4" /> Pratinjau</Button>}
          <Button variant="ghost" onClick={() => run(i.id + 'r', async () => { await api(`/api/ideas/${i.id}`, { action: 'reject' }); setPreview(null); await load(); })}>Tolak</Button>
        </>
      )}
      {i.status === 'rejected' && <Button variant="ghost" onClick={() => run(i.id + 'r', async () => { await api(`/api/ideas/${i.id}`, { action: 'restore' }); await load(); })}>Kembalikan</Button>}
      {i.status === 'rejected' && (
        <Button variant="ghost" busy={busy === i.id + 'd'} onClick={() => {
          if (!confirm(`Hapus permanen ide "${i.topic}"?`)) return;
          run(i.id + 'd', async () => {
            const res = await fetch(`/api/ideas/${i.id}`, { method: 'DELETE' });
            if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Gagal menghapus ide');
            setPreview(null);
            await load();
          });
        }}><Trash2 className="size-4" /> Hapus</Button>
      )}
      {i.status !== 'new' && !inPreview && <Button onClick={() => setPreview(i)}><Eye className="size-4" /> Pratinjau</Button>}
      {i.videoId && <a className="self-center text-sm font-medium text-accent" href={`/videos/${i.videoId}`}>Buka video →</a>}
    </>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Lightbulb}
        title="Bank ide"
      />

      <Card className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-medium"><Sparkles className="size-4 text-accent" /> Minta ide baru ke Claude</div>
        <div className="grid items-end gap-2 sm:grid-cols-[1fr_120px_auto]">
          <label className="space-y-1">
            <span className="text-xs text-muted">Fokus topik (opsional)</span>
            <input placeholder="misalnya: alat dapur, fenomena di jalan, yang sedang ramai…" value={focus} onChange={(e) => setFocus(e.target.value)} />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-muted">Jumlah ide (1–12)</span>
            <input type="number" min={1} max={12} value={count} onChange={(e) => setCount(Number(e.target.value))} />
          </label>
          <Button variant="primary" busy={busy === 'gen'} onClick={() => run('gen', async () => setIdeas(await api<Idea[]>('/api/ideas', { count, focus })))}>
            Generate ide
          </Button>
        </div>
        {busy === 'gen' && <p className="text-xs text-muted">Claude sedang berpikir… (±20–60 detik)</p>}
        <ErrorBox error={error} />
      </Card>

      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1 overflow-x-auto rounded-lg border border-line bg-panel-2 p-0.5 text-sm">
          {SHOWS.map(([k, label]) => (
            <button key={k} onClick={() => setShow(k)} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1 ${show === k ? 'bg-panel text-text shadow-card' : 'text-muted'}`}>
              {label}
              <span className={`rounded-full px-1.5 text-[11px] ${show === k ? 'bg-accent/12 text-accent' : 'bg-panel text-muted'}`}>{count_(k)}</span>
            </button>
          ))}
        </div>
        <span className="hidden text-sm text-muted sm:inline">{list.length} ide</span>
      </div>

      {list.length === 0 && (
        <p className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
          {show === 'new' ? 'Semua ide sudah diproses. Generate ide baru di atas.' : show === 'approved' ? 'Belum ada ide yang dipilih untuk produksi.' : show === 'rejected' ? 'Belum ada ide yang ditolak.' : 'Belum ada ide.'}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.map((i) => (
          <Card key={i.id} className="flex h-full flex-col gap-4">
            {/* Judul */}
            <div className="flex items-start justify-between gap-2">
              <h3 className="line-clamp-2 h-[2.9rem] text-[17px] font-semibold leading-snug" title={i.topic}>{i.topic}</h3>
              {i.status === 'approved' && <span className="flex shrink-0 gap-1">{i.videoId && videoGaya[i.videoId] && <GayaBadge gaya={videoGaya[i.videoId]} />}<Badge tone="ok">Dipilih</Badge></span>}
              {i.status === 'rejected' && <Badge tone="err">Ditolak</Badge>}
            </div>

            {/* Hook */}
            <blockquote className="line-clamp-3 h-[4.6rem] rounded-lg border-l-4 border-accent bg-accent/8 px-3 py-2 text-[15px] font-medium italic leading-snug" title={i.hook}>
              “{i.hook}”
            </blockquote>

            {/* Detail */}
            <div className="space-y-3">
              <Field icon={Zap} label="Momen wow">
                <p className="line-clamp-2 h-10 text-sm leading-5" title={i.wow}>{i.wow}</p>
              </Field>
              <Field icon={Users} label="Kenapa menarik">
                <p className="line-clamp-2 h-10 text-sm leading-5 text-muted" title={i.why}>{i.why || '—'}</p>
              </Field>
              <Field icon={Boxes} label="Animasi dipakai ulang">
                <div className="flex h-[1.4rem] flex-wrap gap-1 overflow-hidden" title={i.reuse}>
                  {parseReuse(i.reuse).map((c) => <Chip key={c} name={c} />)}
                </div>
              </Field>
            </div>

            {/* Footer: selalu di bawah */}
            <div className="mt-auto space-y-3 border-t border-line pt-3">
              <Readiness i={i} />
              <div className="flex flex-wrap gap-2">{actionsFor(i)}</div>
              <div className="space-y-1.5">
                <ChatInput placeholder="Tanya / minta ubah ke Claude…" onSend={(t) => setChat({ idea: i, first: t })} />
                {!!i.chat && (
                  <button onClick={() => setChat({ idea: i, first: '' })} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                    <MessageCircle className="size-3.5" /> Lanjutkan chat ({i.chat} pesan)
                  </button>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      {chat && (
        <IdeaChat
          idea={ideas.find((x) => x.id === chat.idea.id) ?? chat.idea}
          first={chat.first}
          onClose={() => { setChat(null); load(); }}
          onApplied={(u) => setIdeas((all) => all.map((x) => (x.id === u.id ? { ...x, ...u } : x)))}
        />
      )}

      {preview && <Preview idea={preview} assets={assets} onClose={() => setPreview(null)} actions={actionsFor(preview, true)} />}
    </div>
  );
}

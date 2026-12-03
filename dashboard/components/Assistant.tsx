'use client';
// Panel chat Asisten (pojok kanan bawah, semua halaman). Server: app/api/chat + lib/assistant.ts (hanya baca file proyek).
import { ArrowUp, MessageCircleQuestion, Plus, Square, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AGENT_MODEL } from '@/lib/agentSpecs';
import { Bubble, useChat } from './chat';

const KEY_CHAT = 'asisten.chat';
const KEY_OPEN = 'asisten.open';
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {}
  },
};

function suggestions(path: string) {
  if (path.startsWith('/videos/'))
    return ['Video ini sudah sampai mana, dan langkah berikutnya apa?', 'Kenapa job terakhir video ini gagal?', 'Shot mana saja yang menampilkan tokoh?'];
  if (path.startsWith('/aset')) return ['Aset apa yang cocok untuk topik kulkas?', 'Kit set Blender apa saja yang tersedia?', 'HDRI mana yang dipakai untuk shot kamar mandi?'];
  if (path.startsWith('/ideas')) return ['Ide mana yang paling kuat untuk diproduksi berikutnya?', 'Ide apa saja yang pernah ditolak, dan polanya apa?'];
  return ['Video mana yang sedang menunggu review?', 'Apa saja aturan hook di panduan konten?', 'Apa yang masih belum selesai di roadmap?'];
}

export default function Assistant() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const { msgs, busy, send: sendChat, stop, reset, load } = useChat({
    extra: () => ({ page: path }),
    onChatId: (id) => store.set(KEY_CHAT, id),
    onDone: () => box.current?.focus(),
  });

  // Pulihkan panel & percakapan terakhir.
  useEffect(() => {
    if (store.get(KEY_OPEN) === '1') setOpen(true);
    const id = store.get(KEY_CHAT);
    if (id) load(id).then((ok) => ok || store.set(KEY_CHAT, null));
  }, []);

  useEffect(() => store.set(KEY_OPEN, open ? '1' : null), [open]);
  useEffect(() => {
    if (open) box.current?.focus();
  }, [open]);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, open]);

  function send(text: string) {
    if (!text.trim() || busy) return;
    setInput('');
    sendChat(text);
  }

  function newChat() {
    reset();
    store.set(KEY_CHAT, null);
    box.current?.focus();
  }

  if (!open)
    return (
      <button
        onClick={() => setOpen(true)}
        aria-label="Buka Asisten"
        title="Tanya Asisten"
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-primary py-3 pl-3.5 pr-4 text-sm font-semibold text-primary-fg shadow-lg transition hover:bg-primary-hover"
      >
        <MessageCircleQuestion className="size-5" />
        <span className="hidden sm:inline">Asisten</span>
      </button>
    );

  const m = AGENT_MODEL.asisten;
  return (
    <section
      aria-label="Asisten"
      className="fixed inset-0 z-40 flex flex-col bg-bg sm:inset-auto sm:bottom-5 sm:right-5 sm:h-[min(640px,calc(100vh-2.5rem))] sm:w-[400px] sm:overflow-hidden sm:rounded-2xl sm:border sm:border-line sm:shadow-2xl"
    >
      <header className="flex items-center gap-2 border-b border-line bg-panel px-4 py-3">
        <MessageCircleQuestion className="size-5 text-accent" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">Asisten</div>
          <div className="truncate text-[11px] text-muted">{m.label} · hanya membaca file proyek</div>
        </div>
        <button onClick={newChat} title="Percakapan baru" aria-label="Percakapan baru" className="rounded-lg p-1.5 text-muted hover:bg-panel-2 hover:text-text">
          <Plus className="size-4" />
        </button>
        <button onClick={() => setOpen(false)} title="Tutup" aria-label="Tutup Asisten" className="rounded-lg p-1.5 text-muted hover:bg-panel-2 hover:text-text">
          <X className="size-4" />
        </button>
      </header>

      <div ref={list} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
        {msgs.length === 0 ? (
          <div className="my-auto space-y-3">
            <p className="text-center text-sm text-muted">Tanya apa saja soal proyek: video, job, storyboard, aset, atau panduan.</p>
            <div className="flex flex-col gap-2">
              {suggestions(path).map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-xl border border-line bg-panel px-3 py-2 text-left text-[13px] transition hover:border-accent hover:text-accent">
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          msgs.map((x, i) => <Bubble key={i} m={x} live={busy && i === msgs.length - 1} />)
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="flex items-end gap-2 border-t border-line bg-panel p-3"
      >
        <textarea
          ref={box}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(input);
            }
          }}
          rows={1}
          placeholder="Tanya soal proyek…"
          className="max-h-32 min-h-[38px] flex-1 resize-none rounded-xl border border-line bg-bg px-3 py-2 text-[13px] outline-none focus:border-accent"
          style={{ fieldSizing: 'content' } as React.CSSProperties}
        />
        {busy ? (
          <button type="button" onClick={stop} title="Hentikan" aria-label="Hentikan" className="grid size-[38px] shrink-0 place-items-center rounded-xl bg-panel-2 text-text hover:text-err">
            <Square className="size-3.5 fill-current" />
          </button>
        ) : (
          <button type="submit" disabled={!input.trim()} title="Kirim (Enter)" aria-label="Kirim" className="grid size-[38px] shrink-0 place-items-center rounded-xl bg-primary text-primary-fg hover:bg-primary-hover disabled:opacity-40">
            <ArrowUp className="size-4" />
          </button>
        )}
      </form>
    </section>
  );
}

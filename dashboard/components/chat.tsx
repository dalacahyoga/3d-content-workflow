'use client';
// Bagian chat bersama: panel Asisten (components/Assistant.tsx) dan chat di kartu Bank ide (app/ideas).
// Server: app/api/chat + lib/assistant.ts (stream NDJSON, hanya baca file proyek).
import { FileSearch } from 'lucide-react';
import { Marked } from 'marked';
import { useMemo, useRef, useState } from 'react';
import './assistant.css';

export type Msg = { role: 'user' | 'assistant'; text: string; tools?: string[]; error?: string };

// HTML mentah dari jawaban ditampilkan sebagai teks (bukan dirender).
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const md = new Marked({ gfm: true, breaks: true, renderer: { html: ({ text }) => esc(text) } });

export function Bubble({ m, live, strip, children }: { m: Msg; live: boolean; strip?: (text: string) => string; children?: React.ReactNode }) {
  const shown = strip ? strip(m.text) : m.text;
  const html = useMemo(() => (m.role === 'assistant' && shown ? (md.parse(shown) as string) : ''), [m.role, shown]);
  if (m.role === 'user') return <div className="ml-8 self-end whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-[13px] text-primary-fg">{m.text}</div>;
  const lastTool = m.tools?.[m.tools.length - 1];
  return (
    <div className="mr-4 min-w-0 self-start">
      {!!m.tools?.length && (
        <div className="mb-1.5 flex min-w-0 items-center gap-1.5 text-[11px] text-muted" title={m.tools.join('\n')}>
          <FileSearch className="size-3.5 shrink-0" />
          <span className="truncate">{live && !m.text ? lastTool : `Membaca ${m.tools.length} langkah di proyek`}</span>
        </div>
      )}
      {html ? (
        <div className="chat-md break-words rounded-2xl rounded-bl-md border border-line bg-panel px-3.5 py-2.5 text-[13px]" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        live && !m.error && (
          <div className="inline-flex gap-1 rounded-2xl rounded-bl-md border border-line bg-panel px-3.5 py-3">
            {[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${i * 0.15}s` }} />)}
          </div>
        )
      )}
      {children}
      {m.error && <div className="mt-1.5 rounded-lg border border-err/40 bg-err/10 px-3 py-1.5 text-xs text-err">{m.error}</div>}
    </div>
  );
}

/** Status percakapan + kirim pesan (stream NDJSON). `extra` = isi body tambahan (mis. { page } atau { ideaId }). */
export function useChat({ extra, onChatId, onDone }: { extra: () => Record<string, unknown>; onChatId?: (id: string) => void; onDone?: () => void }) {
  const [chatId, setChatId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const patchLast = (fn: (m: Msg) => Msg) => setMsgs((ms) => [...ms.slice(0, -1), fn(ms[ms.length - 1])]);

  /** Muat riwayat percakapan; false kalau tidak ada. */
  async function load(id: string) {
    const d = await fetch(`/api/chat?id=${encodeURIComponent(id)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (!d?.messages) return false;
    setChatId(id);
    setMsgs(d.messages as Msg[]);
    return true;
  }

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setMsgs((ms) => [...ms, { role: 'user', text: message }, { role: 'assistant', text: '', tools: [] }]);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chatId, message, ...extra() }), signal: ctrl.signal });
      if (!res.ok || !res.body) {
        const d = await res.json().catch(() => ({}));
        throw new Error((d as { error?: string }).error ?? `HTTP ${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          const e = JSON.parse(line) as { t: string; d?: string; id?: string };
          if (e.t === 'chat' && e.id) {
            setChatId(e.id);
            onChatId?.(e.id);
          } else if (e.t === 'text') patchLast((m) => ({ ...m, text: m.text + e.d }));
          else if (e.t === 'tool') patchLast((m) => ({ ...m, tools: [...(m.tools ?? []), e.d!] }));
          else if (e.t === 'error') patchLast((m) => ({ ...m, error: e.d }));
        }
      }
    } catch (err) {
      const msg = ctrl.signal.aborted ? 'Dihentikan' : err instanceof Error ? err.message : String(err);
      patchLast((m) => ({ ...m, error: msg }));
    } finally {
      abort.current = null;
      setBusy(false);
      onDone?.();
    }
  }

  const stop = () => abort.current?.abort();
  function reset() {
    if (busy) stop();
    setMsgs([]);
    setChatId(null);
  }
  return { chatId, msgs, busy, send, stop, reset, load };
}

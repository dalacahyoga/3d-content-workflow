// Asisten chat (pojok kanan dashboard): Claude Code headless yang HANYA BOLEH MEMBACA file proyek.
// Dipanggil per pertanyaan; percakapan disambung lewat --resume <session>. Riwayat disimpan di data/chat/<id>.json.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AGENT_MODEL } from './agentSpecs';
import { jobLabel } from './steps';
import { type Idea, ROOT, STEP_LABEL, getState, listIdeas, readJson, writeJson } from './store';
import { recordUsage, usageFromResult } from './usage';
import { wib } from './time';

const DIR = path.join(ROOT, 'data', 'chat');

export type ChatMsg = { role: 'user' | 'assistant'; text: string; tools?: string[]; error?: string; at: string };
export type Chat = { id: string; session?: string; title: string; createdAt: string; messages: ChatMsg[] };

/** Event yang dikirim ke browser (satu JSON per baris). */
export type ChatEvent = { t: 'chat'; id: string } | { t: 'text'; d: string } | { t: 'tool'; d: string } | { t: 'done' } | { t: 'error'; d: string };

const safeId = (id: string) => (/^[a-z0-9-]{8,40}$/.test(id) ? id : null);
const chatFile = (id: string) => path.join(DIR, `${id}.json`);
export const getChat = (id: string) => (safeId(id) ? readJson<Chat | null>(chatFile(id), null) : null);
/** Chat per kartu ide memakai id tetap: data/chat/idea-<id>.json. */
export const ideaChatId = (ideaId: string) => `idea-${ideaId}`;
/** Jumlah pesan chat tiap ide (untuk penanda di kartu Bank ide). */
export function ideaChatCounts() {
  const out: Record<string, number> = {};
  let files: string[] = [];
  try {
    files = fs.readdirSync(DIR).filter((f) => f.startsWith('idea-') && f.endsWith('.json'));
  } catch {}
  for (const f of files) {
    const c = readJson<Chat | null>(path.join(DIR, f), null);
    if (c?.messages.length) out[f.slice(5, -5)] = c.messages.length;
  }
  return out;
}
const saveChat = (c: Chat) => {
  fs.mkdirSync(DIR, { recursive: true });
  writeJson(chatFile(c.id), c);
};

// Tools hanya-baca. --tools membatasi alat yang ADA; --disallowedTools menolak file rahasia (kunci API di .env).
// Baca di luar folder proyek butuh izin → otomatis ditolak (--permission-prompts none). Jangan tambah deny `Read(~/**)`:
// proyek ada di dalam home, jadi itu memblokir SEMUA file proyek (sudah diuji).
const TOOLS = ['Read', 'Grep', 'Glob'];
const DENY = ['Read(**/.env)', 'Read(**/.env.*)', 'Grep(**/.env)', 'Read(**/data/rahasia/**)', 'Grep(**/data/rahasia/**)'];

const SYSTEM = `Kamu adalah Asisten di dashboard lokal "Media Workflow": channel YouTube Shorts "how things work" berbahasa Indonesia (animasi 3D Remotion + narasi ElevenLabs).
Owner bertanya lewat panel chat di dashboard. Aturan:
- Jawab dalam Bahasa Indonesia, ringkas dan langsung ke inti. Pakai markdown sederhana (paragraf pendek, list, \`kode\`). Jangan pakai tabel lebar: panel chat sempit.
- Kamu HANYA BISA MEMBACA file proyek (Read, Grep, Glob). Kamu tidak bisa mengubah file, menjalankan perintah, atau menekan tombol. Kalau owner minta aksi, jelaskan tombol/halaman dashboard yang harus dipakai, atau sarankan memintanya di sesi Claude Code.
- Cari jawaban di file, jangan menebak. Peta proyek ada di CLAUDE.md. Lokasi penting: videos/<id>/state.json (tahap & job), videos/<id>/script.json, videos/<id>/storyboard.json, videos/<id>/output/logs/ (log job), videos/<id>/feedback.jsonl (catatan revisi), data/ideas.json (bank ide), remotion/catalog.json (adegan), remotion/SCENE_GUIDE.md, remotion/src/library/README.md (bank aset), docs/konten/panduan.md (aturan script), assets/CREDITS.json (lisensi).
- Tahap produksi: script → storyboard → voice → render → review → publish → done, dengan 4 gate approval owner.
- Jangan pernah menampilkan isi .env, kunci API, atau token.
- Sebut file sebagai path relatif dari root proyek (mis. videos/01-contoh/storyboard.json).
Setiap pesan owner diawali [Konteks: …] = halaman dashboard yang sedang dibuka; pakai bila relevan.`;

/** Field ide yang boleh diusulkan untuk diubah lewat chat ide (diterapkan owner lewat tombol "Terapkan"). */
export const IDEA_FIELDS = ['topic', 'hook', 'wow', 'why', 'reuse'] as const;

/** Konteks chat ide: isi ide TERKINI (dikirim ulang tiap pesan, jadi perubahan yang sudah diterapkan ikut terbaca). */
function ideaContext(i: Idea) {
  const status = i.videoId ? `sudah jadi video ${i.videoId}` : i.status === 'rejected' ? 'ditolak' : i.status === 'approved' ? 'dipilih' : 'belum dipilih';
  const isi = { topic: i.topic, hook: i.hook, wow: i.wow, why: i.why, reuse: i.reuse };
  return `owner sedang membahas SATU ide di halaman Bank ide: ide ${i.id} (${status}). Isi ide saat ini:
${JSON.stringify(isi, null, 1)}
Arti field: topic = judul ide, hook = kalimat 3 detik pertama, wow = momen wow, why = kenapa menarik, reuse = komponen animasi dipisah koma ("baru: x" = perlu adegan baru).
Aturan hook & gaya bahasa ada di docs/konten/panduan.md (baca bila membahas hook/script). Pakai pengetahuan sains yang akurat; tandai yang masih teori.
Kamu tidak bisa mengubah ide sendiri. Kalau owner minta mengubah/mengganti isi ide, atau kamu menyarankan perubahan yang jelas, tulis usulan di akhir jawaban dalam blok kode berbahasa "usulan" berisi JSON field yang diubah saja, contoh:
\`\`\`usulan
{"hook": "…"}
\`\`\`
Owner menerapkannya dengan tombol "Terapkan". Satu blok per alternatif (maks 4 blok); kalau owner hanya bertanya atau minta pilihan untuk dibandingkan dulu, cukup jawab biasa tanpa blok.${i.videoId ? ' Ide ini sudah jadi video, jadi perubahan ide TIDAK mengubah script video; sarankan revisi di halaman video kalau itu maksud owner.' : ''}`;
}

/** Konteks halaman yang sedang dibuka owner. */
function pageContext(page: string) {
  const m = page.match(/^\/videos\/([^/?#]+)/);
  if (m) {
    const s = getState(decodeURIComponent(m[1]));
    if (s) {
      const job = s.job ? `, job terakhir: ${jobLabel(s.job.name)} (${s.job.status}${s.job.error ? `: ${s.job.error}` : ''})` : '';
      return `halaman video ${s.id} "${s.title}", tahap ${STEP_LABEL[s.step]}${job}`;
    }
  }
  const names: Record<string, string> = { '/': 'Home', '/konten': 'Konten (daftar video)', '/ideas': 'Bank ide', '/aset': 'Aset', '/channel': 'Akun & channel', '/agents': 'Agent AI', '/docs': 'Dokumentasi', '/pengaturan': 'Pengaturan' };
  return `halaman ${names[page] ?? page}`;
}

const short = (p: unknown) => String(p ?? '').replace(ROOT + '/', '');
function toolText(name: string, inp: Record<string, unknown>) {
  if (name === 'Read') return `Membaca ${short(inp.file_path)}`;
  if (name === 'Grep') return `Mencari "${String(inp.pattern ?? '').slice(0, 40)}"${inp.path ? ` di ${short(inp.path)}` : ''}`;
  if (name === 'Glob') return `Mencari file ${String(inp.pattern ?? '')}`;
  return name;
}

/** Kirim satu pertanyaan; hasil berupa stream NDJSON ChatEvent. Proses claude dihentikan kalau browser memutus. */
export function askAssistant({ chatId, message, page, signal, ideaId }: { chatId?: string; message: string; page: string; signal: AbortSignal; ideaId?: string }) {
  const idea = ideaId ? listIdeas().find((i) => i.id === ideaId) : undefined;
  if (ideaId && !idea) throw new Error('Ide tidak ditemukan');
  if (idea) chatId = ideaChatId(idea.id);
  const chat: Chat = (chatId && getChat(chatId)) || { id: idea ? ideaChatId(idea.id) : randomUUID(), title: idea ? idea.topic : message.slice(0, 60), createdAt: wib(), messages: [] };
  chat.messages.push({ role: 'user', text: message, at: wib() });
  saveChat(chat);

  const { model, effort } = AGENT_MODEL.asisten;
  // --setting-sources project: abaikan izin global owner (~/.claude/settings.json mengizinkan Write/Edit/Bash).
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--strict-mcp-config', '--disable-slash-commands', '--model', model, '--effort', effort, '--setting-sources', 'project', '--permission-mode', 'default', '--permission-prompts', 'none', '--append-system-prompt', SYSTEM, '--tools', ...TOOLS, '--disallowedTools', ...DENY];
  if (chat.session) args.push('--resume', chat.session);
  const resumedFrom = chat.session; // biaya --resume kumulatif → recordUsage menghitung selisihnya

  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (e: ChatEvent) => {
        if (!closed) controller.enqueue(enc.encode(JSON.stringify(e) + '\n'));
      };
      const reply: ChatMsg = { role: 'assistant', text: '', tools: [], at: '' };
      let streamed = false; // teks sudah dikirim lewat partial message → abaikan blok teks utuh
      let buf = '';
      let err = '';

      send({ t: 'chat', id: chat.id });
      const p = spawn('claude', args, { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
      const timer = setTimeout(() => {
        err = 'Asisten tidak merespons (timeout 5 menit)';
        p.kill('SIGTERM');
      }, 300_000);
      const onAbort = () => p.kill('SIGTERM');
      signal.addEventListener('abort', onAbort);

      p.stdout.on('data', (d) => {
        buf += d;
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          let ev;
          try {
            ev = JSON.parse(line);
          } catch {
            continue;
          }
          if (ev.session_id && !chat.session) chat.session = ev.session_id;
          if (ev.type === 'stream_event') {
            const e = ev.event;
            if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta') {
              streamed = true;
              reply.text += e.delta.text;
              send({ t: 'text', d: e.delta.text });
            }
            // jeda antar giliran (setelah alat dipakai): pisahkan paragraf
            if (e?.type === 'message_start' && reply.text && !reply.text.endsWith('\n\n')) {
              reply.text += '\n\n';
              send({ t: 'text', d: '\n\n' });
            }
          } else if (ev.type === 'assistant') {
            for (const c of ev.message?.content ?? []) {
              if (c.type === 'tool_use') {
                const tx = toolText(c.name, c.input ?? {});
                reply.tools!.push(tx);
                send({ t: 'tool', d: tx });
              }
              if (c.type === 'text' && !streamed && c.text) {
                reply.text += c.text;
                send({ t: 'text', d: c.text });
              }
            }
          } else if (ev.type === 'result') {
            if (ev.session_id) chat.session = ev.session_id;
            if (ev.is_error || ev.subtype !== 'success') err = String(ev.result ?? ev.subtype ?? 'gagal').slice(0, 300);
            // Asisten bukan milik satu video → tercatat tanpa `video` (hanya muncul di total keseluruhan).
            recordUsage({ agent: 'asisten', ok: !err, ...usageFromResult(ev), resumedFrom });
          }
        }
      });
      p.stderr.on('data', (d) => (err ||= String(d).trim().slice(0, 300)));
      const finish = (code: number | null) => {
        if (closed) return; // 'error' dan 'close' bisa sama-sama terpanggil
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        if (signal.aborted && !err) err = 'Dihentikan';
        if (code !== 0 && !err) err = `claude keluar dengan kode ${code}`;
        reply.text = reply.text.trim();
        reply.at = wib();
        if (err && !(reply.text && code === 0)) reply.error = err;
        if (!reply.tools!.length) delete reply.tools;
        chat.messages.push(reply);
        saveChat(chat);
        if (reply.error) send({ t: 'error', d: reply.error });
        send({ t: 'done' });
        closed = true;
        try {
          controller.close();
        } catch {}
      };
      p.on('close', finish);
      p.on('error', (e) => {
        err = `Gagal menjalankan claude: ${e.message}`;
        finish(-1);
      });
      p.stdin.end(`[Konteks: ${idea ? ideaContext(idea) : `owner sedang membuka ${pageContext(page)}`}]\n\n${message}`);
    },
  });
}

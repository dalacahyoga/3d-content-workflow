// Menjalankan perintah pipeline (import-vo, motion, assemble) di background.
// Status & log disimpan di videos/<id>/state.json dan videos/<id>/output/logs/.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { NET_RETRIES, isNetworkError, waitForInternet } from './net';
import { ROOT, Step, getState, updateState, videoPath } from './store';
import { recordUsage, usageFromResult } from './usage';
import { wib } from './time';

type Cmd = { label: string; args: string[] };

/** Catat langkah yang sedang dikerjakan job (ditampilkan di detail video & kartu Konten). */
function setStep(id: string, step: string, stepNo?: number, steps?: number) {
  const cur = getState(id);
  if (cur?.job?.status === 'running') updateState(id, { job: { ...cur.job, step, stepNo, steps } });
}

const TOOL_VERB: Record<string, string> = { Write: 'Menulis', Edit: 'Mengedit', MultiEdit: 'Mengedit', Read: 'Membaca', Bash: 'Menjalankan', Glob: 'Mencari file', Grep: 'Mencari teks' };

export function startJob(id: string, name: string, cmds: Cmd[], onDone: { step?: Step } = {}) {
  const s = getState(id);
  if (!s) throw new Error('Video tidak ditemukan');
  if (s.job?.status === 'running') throw new Error(`Masih ada job berjalan: ${s.job.name}`);
  const logRel = path.join('output', 'logs', `${name}-${Date.now()}.log`);
  const logAbs = videoPath(id, logRel);
  fs.mkdirSync(path.dirname(logAbs), { recursive: true });
  const log = fs.createWriteStream(logAbs, { flags: 'a' });
  updateState(id, { job: { name, status: 'running', startedAt: wib(), log: logRel } });

  (async () => {
    try {
      for (const [i, c] of cmds.entries()) {
        log.write(`\n▶ ${c.label}\n`);
        setStep(id, c.label, i + 1, cmds.length);
        await new Promise<void>((resolve, reject) => {
          const p = spawn('npm', ['run', ...c.args], { cwd: path.join(ROOT, 'pipeline') });
          p.stdout.on('data', (d) => log.write(d));
          p.stderr.on('data', (d) => log.write(d));
          p.on('error', reject);
          p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${c.label} gagal (exit ${code})`))));
        });
      }
      log.write('\n✅ Selesai\n');
      const cur = getState(id)!;
      updateState(id, { ...(onDone.step ? { step: onDone.step } : {}), job: { ...cur.job!, status: 'done', step: undefined, endedAt: wib() } });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      log.write(`\n❌ ${msg}\n`);
      const cur = getState(id)!;
      updateState(id, { job: { ...cur.job!, status: 'error', error: msg, endedAt: wib() } });
    } finally {
      log.end();
    }
  })();
}

/** Job berupa fungsi di proses dashboard sendiri (mis. upload YouTube), bukan perintah pipeline.
 *  Status/log/langkah sama dengan startJob, jadi tampil di UI dengan cara yang sama. */
export function startTask(id: string, name: string, fn: (t: { log: (line: string) => void; step: (label: string) => void }) => Promise<void>) {
  const s = getState(id);
  if (!s) throw new Error('Video tidak ditemukan');
  if (s.job?.status === 'running') throw new Error(`Masih ada job berjalan: ${s.job.name}`);
  const logRel = path.join('output', 'logs', `${name}-${Date.now()}.log`);
  const logAbs = videoPath(id, logRel);
  fs.mkdirSync(path.dirname(logAbs), { recursive: true });
  const log = fs.createWriteStream(logAbs, { flags: 'a' });
  updateState(id, { job: { name, status: 'running', startedAt: wib(), log: logRel } });
  (async () => {
    try {
      await fn({ log: (l) => log.write(`${l}\n`), step: (l) => setStep(id, l) });
      log.write('\n✅ Selesai\n');
      const cur = getState(id)!;
      updateState(id, { job: { ...cur.job!, status: 'done', step: undefined, endedAt: wib() } });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      log.write(`\n❌ ${msg}\n`);
      const cur = getState(id)!;
      updateState(id, { job: { ...cur.job!, status: 'error', error: msg, endedAt: wib() } });
    } finally {
      log.end();
    }
  })();
}

export function readJobLog(id: string, tail = 4000) {
  const s = getState(id);
  if (!s?.job) return '';
  const p = videoPath(id, s.job.log);
  if (!fs.existsSync(p)) return '';
  const t = fs.readFileSync(p, 'utf8');
  return t.slice(-tail);
}

// ---- Job agent Claude Code (menulis file) -------------------------------------------------
type ClaudeJobOpts = {
  allowedTools: string[];
  model?: string;
  effort?: string;
  resume?: string;
  maxBudgetUsd?: number;
  onSession?: (sessionId: string) => void;
  /** perintah npm (dari root project) yang dijalankan setelah agent sukses, mis. perbarui preview. Gagal di sini tidak menggagalkan job. */
  after?: Cmd;
  /** Nama agent untuk catatan biaya (data/biaya.jsonl); default = nama job. */
  agent?: string;
  /** Dipanggil setelah agent sukses (sebelum `after`); teks yang dikembalikan ditulis ke log. */
  onSuccess?: () => string | void;
};

/** Jalankan `npm run <args>` di root project, keluaran ke log. Resolve true kalau exit 0. */
function runRoot(args: string[], log: fs.WriteStream) {
  return new Promise<boolean>((resolve) => {
    const p = spawn('npm', ['run', ...args], { cwd: ROOT });
    p.stdout.on('data', (d) => log.write(d));
    p.stderr.on('data', (d) => log.write(d));
    p.on('error', () => resolve(false));
    p.on('close', (code) => resolve(code === 0));
  });
}

/** Jalankan `claude -p` dengan izin terbatas di background. Progres (tool yang dipakai, pesan) ditulis ke log. */
export function startClaudeJob(id: string, name: string, prompt: string, opts: ClaudeJobOpts) {
  const s = getState(id);
  if (!s) throw new Error('Video tidak ditemukan');
  if (s.job?.status === 'running') throw new Error(`Masih ada job berjalan: ${s.job.name}`);
  const logRel = path.join('output', 'logs', `${name}-${Date.now()}.log`);
  const logAbs = videoPath(id, logRel);
  fs.mkdirSync(path.dirname(logAbs), { recursive: true });
  const log = fs.createWriteStream(logAbs, { flags: 'a' });
  updateState(id, { job: { name, status: 'running', startedAt: wib(), log: logRel } });

  // --setting-sources project: abaikan pengaturan global (~/.claude) yang mungkin mengizinkan Write/Edit/Bash tanpa batas,
  // sehingga yang berlaku HANYA allowedTools di bawah. Mode manual + tanpa prompt: aksi lain otomatis ditolak.
  // --strict-mcp-config + --disable-slash-commands: MCP (.mcp.json: context7, blender) & skill proyek (.claude/skills) hanya untuk sesi Claude Code interaktif, bukan agent.
  const baseArgs = ['-p', '--output-format', 'stream-json', '--verbose', '--strict-mcp-config', '--disable-slash-commands', '--model', opts.model ?? 'opus', '--effort', opts.effort ?? 'high', '--setting-sources', 'project', '--permission-mode', 'default', '--permission-prompts', 'none', '--max-budget-usd', String(opts.maxBudgetUsd ?? 6)];
  const summarize = (inp: Record<string, unknown>) => String(inp.file_path ?? inp.command ?? inp.pattern ?? inp.path ?? '').replace(ROOT + '/', '').slice(0, 160);
  // Sesi terakhir yang diketahui: dipakai untuk melanjutkan otomatis kalau koneksi putus di tengah jalan.
  let sessionId = opts.resume;
  const onSession = (sid: string) => {
    sessionId = sid;
    opts.onSession?.(sid);
  };

  let finished = false;
  const finish = async (ok: boolean, errMsg: string) => {
    if (finished) return;
    finished = true;
    if (ok && opts.onSuccess) {
      try {
        const msg = opts.onSuccess();
        if (msg) log.write(`\n${msg}\n`);
      } catch (e) {
        log.write(`\n⚠️ ${e instanceof Error ? e.message : String(e)}\n`);
      }
    }
    if (ok && opts.after) {
      log.write(`\n▶ ${opts.after.label}\n`);
      setStep(id, opts.after.label);
      if (!(await runRoot(opts.after.args, log))) log.write(`⚠️ ${opts.after.label} gagal (adegan tetap tersimpan)\n`);
    }
    log.write(ok ? '\n✅ Selesai\n' : `\n❌ ${errMsg}\n`);
    log.end();
    const cur = getState(id)!;
    updateState(id, { job: { ...cur.job!, status: ok ? 'done' : 'error', step: undefined, ...(ok ? {} : { error: errMsg }), endedAt: wib() } });
  };

  /** Satu kali menjalankan claude. Kalau gagal karena jaringan dan sesi sudah ada → tunggu internet, lalu lanjutkan sesi yang sama. */
  const attempt = (tryNo: number, text: string, resume?: string) => {
    const args = [...baseArgs];
    if (resume) args.push('--resume', resume);
    args.push('--allowedTools', ...opts.allowedTools);
    const p = spawn('claude', args, { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
    p.stdin.end(text);

    let buf = '';
    let ok = false;
    let errMsg = '';
    let stderr = '';
    p.stdout.on('data', (d) => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        try {
          const ev = JSON.parse(line);
          if (ev.type === 'system' && ev.session_id) onSession(ev.session_id);
          if (ev.type === 'assistant') {
            for (const c of ev.message?.content ?? []) {
              if (c.type === 'tool_use') {
                const what = summarize(c.input ?? {});
                log.write(`🔧 ${c.name} ${what}\n`);
                setStep(id, `${TOOL_VERB[c.name] ?? c.name} ${what.split('/').slice(-2).join('/')}`.trim().slice(0, 80));
              }
              if (c.type === 'text' && c.text?.trim()) log.write(`💬 ${c.text.trim().slice(0, 4000)}\n`);
            }
          }
          if (ev.type === 'result') {
            if (ev.session_id) onSession(ev.session_id);
            ok = !ev.is_error && ev.subtype === 'success';
            if (!ok) errMsg = String(ev.result ?? ev.subtype ?? 'gagal').slice(0, 300);
            // Izin yang ditolak tidak membuat result error → catat; tulis file PROYEK yang ditolak = job gagal (bukan "Selesai" palsu).
            // Tulisan di luar proyek (mis. skrip coretan di /tmp) cukup dicatat: agent biasanya beralih ke Edit dan tetap selesai.
            const denied: { tool_name?: string; tool_input?: Record<string, unknown> }[] = ev.permission_denials ?? [];
            for (const d of denied) log.write(`⛔ Izin ditolak: ${d.tool_name} ${summarize(d.tool_input ?? {})}\n`);
            const inProject = (f: unknown) => typeof f === 'string' && !path.relative(ROOT, path.resolve(ROOT, f)).startsWith('..');
            const writeDenied = denied.find((d) => ['Write', 'Edit', 'MultiEdit'].includes(d.tool_name ?? '') && inProject(d.tool_input?.file_path));
            if (ok && writeDenied) {
              ok = false;
              errMsg = `Izin menulis ditolak: ${summarize(writeDenied.tool_input ?? {})} (cek allowedTools)`;
            }
            log.write(`\n— selesai: ${ev.subtype}, ${ev.num_turns ?? '?'} langkah, estimasi pemakaian $${Number(ev.total_cost_usd ?? 0).toFixed(2)} —\n`);
            // Setiap percobaan dicatat terpisah (termasuk yang putus koneksi), supaya total biaya video lengkap.
            recordUsage({ video: id, agent: opts.agent ?? name, job: name, ok, ...usageFromResult(ev), resumedFrom: resume });
          }
        } catch {
          log.write(line.slice(0, 300) + '\n');
        }
      }
    });
    p.stderr.on('data', (d) => {
      stderr = (stderr + d).slice(-2000);
      log.write(String(d));
    });
    p.on('close', async (code) => {
      if (code !== 0 && !errMsg) errMsg = `claude keluar dengan kode ${code}`;
      if (!ok && sessionId && tryNo < NET_RETRIES && isNetworkError(`${errMsg}\n${stderr}`)) {
        log.write(`\n⏸ Koneksi ke Claude putus (${errMsg.slice(0, 120)}). Menunggu internet, lalu lanjut otomatis (${tryNo + 1}/${NET_RETRIES})…\n`);
        setStep(id, 'Koneksi putus, menunggu internet…');
        const back = await waitForInternet((sec) => setStep(id, `Koneksi putus, menunggu internet (${Math.floor(sec / 60)} mnt)…`));
        if (back) {
          log.write('▶ Internet kembali, melanjutkan sesi yang sama\n\n');
          setStep(id, 'Melanjutkan setelah koneksi putus');
          return attempt(tryNo + 1, CONTINUE_PROMPT, sessionId);
        }
        errMsg = `Internet tidak kembali dalam 15 menit. ${errMsg}`;
      }
      await finish(ok, errMsg);
    });
    p.on('error', (e) => void finish(false, e.message));
  };

  attempt(0, prompt, opts.resume);
}

/** Pesan untuk melanjutkan sesi agent yang terhenti (otomatis setelah koneksi putus, atau tombol "Lanjutkan"). */
export const CONTINUE_PROMPT = `Proses sebelumnya terhenti di tengah jalan (koneksi internet putus atau job berhenti). Ini BUKAN revisi dari owner.
Lanjutkan TUGAS AWAL dari langkah terakhirmu: cek dulu file yang sudah kamu tulis (jangan ulangi riset yang sudah selesai), selesaikan langkah yang belum, lalu akhiri dengan ringkasan seperti yang diminta di tugas awal.`;

// Memanggil Claude Code dalam mode headless (`claude -p`) dengan output JSON terstruktur.
// Memakai login Claude Code yang aktif di laptop (langganan), bukan API key — kecuali ANTHROPIC_API_KEY di-set.
import { spawn } from 'node:child_process';
import { NET_RETRIES, isNetworkError, waitForInternet } from './net';
import { ROOT } from './store';
import { recordUsage, usageFromResult } from './usage';

/** `track`: catat pemakaian ke data/biaya.jsonl (agent + video), termasuk percobaan yang gagal. */
type Opts = { model?: string; effort?: string; timeoutMs?: number; track?: { agent: string; video?: string } };

/** Panggil Claude; kalau gagal karena jaringan (internet putus, API overloaded), tunggu internet kembali lalu kirim ulang panggilan yang sama (maks NET_RETRIES kali). */
export async function claudeJson<T>(prompt: string, schema: object, opts: Opts = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await claudeJsonOnce<T>(prompt, schema, opts);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (attempt >= NET_RETRIES || !isNetworkError(msg)) throw e;
      console.warn(`[claude] error jaringan (${msg.slice(0, 120)}), menunggu internet lalu coba ulang ${attempt + 1}/${NET_RETRIES}`);
      if (!(await waitForInternet())) throw new Error(`Internet tidak kembali dalam 15 menit. ${msg}`);
    }
  }
}

async function claudeJsonOnce<T>(prompt: string, schema: object, { model = 'opus', effort = 'high', timeoutMs = 900_000, track }: Opts = {}): Promise<T> {
  const args = ['-p', '--output-format', 'json', '--json-schema', JSON.stringify(schema), '--strict-mcp-config', '--disable-slash-commands', '--tools', '', '--no-session-persistence', '--model', model, '--effort', effort];
  return new Promise((resolve, reject) => {
    const p = spawn('claude', args, { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      p.kill('SIGTERM');
      reject(new Error('Claude tidak merespons (timeout)'));
    }, timeoutMs);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(`Gagal menjalankan claude: ${e.message}`));
    });
    p.on('close', () => {
      clearTimeout(timer);
      try {
        const res = JSON.parse(out);
        if (track) recordUsage({ ...track, ok: !res.is_error && !!res.structured_output, ...usageFromResult(res) });
        if (res.is_error || !res.structured_output) return reject(new Error(`Claude gagal: ${String(res.result ?? err).slice(0, 400)}`));
        resolve(res.structured_output as T);
      } catch {
        reject(new Error(`Output Claude tidak terbaca: ${(err || out).slice(0, 400)}`));
      }
    });
    // Prompt lewat stdin supaya aman untuk teks panjang.
    p.stdin.end(prompt);
  });
}

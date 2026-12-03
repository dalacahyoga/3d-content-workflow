// Perbarui thumbnail halaman Aset (npm run previews): hanya yang belum ada + adegan yang filenya berubah.
// GET = status, POST = mulai (ditolak kalau masih berjalan). Status disimpan di memori server; log di assets/previews/last-run.log.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '@/lib/store';
import { wib } from '@/lib/time';

type Run = { running: boolean; ok?: boolean; startedAt?: string; done?: number; total?: number };
const g = globalThis as unknown as { __previewRun?: Run };
const state = (): Run => (g.__previewRun ??= { running: false });
const LOG = path.join(ROOT, 'assets', 'previews', 'last-run.log');

export async function GET() {
  return Response.json(state());
}

export async function POST() {
  const s = state();
  if (s.running) return Response.json(s);
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  const log = fs.createWriteStream(LOG);
  g.__previewRun = { running: true, startedAt: wib(), done: 0 };
  const p = spawn('npm', ['run', 'previews'], { cwd: ROOT });
  const onData = (d: Buffer) => {
    log.write(d);
    // Progres dari baris "✓ [3/10] …"
    for (const m of String(d).matchAll(/\[(\d+)\/(\d+)\]/g)) Object.assign(state(), { done: Number(m[1]), total: Number(m[2]) });
  };
  p.stdout.on('data', onData);
  p.stderr.on('data', onData);
  const end = (ok: boolean) => {
    log.end();
    Object.assign(state(), { running: false, ok });
  };
  p.on('error', () => end(false));
  p.on('close', (code) => end(code === 0));
  return Response.json(state());
}

// Cek kesiapan sistem: alat yang dibutuhkan pipeline & agent.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { AGENTS, AGENT_MODEL } from '@/lib/agentSpecs';
import { ROOT, VIDEOS } from '@/lib/store';

const run = (cmd: string, args: string[]) =>
  new Promise<string | null>((resolve) => execFile(cmd, args, { timeout: 8000 }, (err, out) => resolve(err ? null : String(out).trim().split('\n')[0])));

function dirSize(p: string): number {
  if (!fs.existsSync(p)) return 0;
  const st = fs.statSync(p);
  if (st.isFile()) return st.size;
  return fs.readdirSync(p).reduce((s, f) => s + dirSize(path.join(p, f)), 0);
}

function envHas(key: string) {
  const f = path.join(ROOT, 'pipeline', '.env');
  if (!fs.existsSync(f)) return false;
  const m = fs.readFileSync(f, 'utf8').match(new RegExp(`^${key}=(.+)$`, 'm'));
  return Boolean(m && m[1].trim());
}

export async function GET() {
  const [claude, ffmpeg, node] = await Promise.all([run('claude', ['--version']), run('ffmpeg', ['-version']), run('node', ['--version'])]);
  const outputs = fs.existsSync(VIDEOS) ? fs.readdirSync(VIDEOS).map((v) => ({ id: v, size: dirSize(path.join(VIDEOS, v, 'output')) })).filter((x) => x.size > 0) : [];
  return Response.json({
    checks: [
      { name: 'Claude Code CLI', ok: Boolean(claude), detail: claude ?? 'tidak ditemukan. Install Claude Code & login', hint: 'Dipakai agent ide, script, storyboard (login langganan, bukan API key)' },
      { name: 'API key Anthropic di environment', ok: !process.env.ANTHROPIC_API_KEY, detail: process.env.ANTHROPIC_API_KEY ? 'ANTHROPIC_API_KEY ter-set → agent memakai API key (berbayar per pemakaian)' : 'tidak ada → agent memakai login langganan', hint: '' },
      { name: 'ffmpeg', ok: Boolean(ffmpeg), detail: ffmpeg ?? 'tidak ditemukan (brew install ffmpeg)', hint: 'Render & perakitan video' },
      { name: 'Node.js', ok: Boolean(node), detail: node ?? '-', hint: '' },
      { name: 'ELEVENLABS_API_KEY', ok: envHas('ELEVENLABS_API_KEY'), detail: envHas('ELEVENLABS_API_KEY') ? 'ter-set di pipeline/.env' : 'belum di-set di pipeline/.env', hint: 'Dibutuhkan import-vo (Forced Alignment)' },
      (() => {
        const cadangan = [2, 3, 4, 5, 6, 7, 8, 9].filter((n) => envHas(`ELEVENLABS_API_KEY_${n}`)).map((n) => `_${n}`);
        return { name: 'ELEVENLABS_API_KEY cadangan', ok: cadangan.length > 0, detail: cadangan.length ? `${cadangan.length} kunci cadangan (${cadangan.join(', ')})` : 'opsional, belum di-set', hint: 'Kunci akun lain, dipakai berurutan kalau kunci utama kuotanya habis' };
      })(),
      { name: 'Paket pipeline', ok: fs.existsSync(path.join(ROOT, 'pipeline', 'node_modules')), detail: 'pipeline/node_modules', hint: 'npm run setup' },
      { name: 'Paket Remotion', ok: fs.existsSync(path.join(ROOT, 'remotion', 'node_modules')), detail: 'remotion/node_modules', hint: 'npm run setup' },
    ],
    agents: AGENTS.filter((a) => a.status === 'aktif').map((a) => ({ name: a.name, model: a.modelKey ? `${AGENT_MODEL[a.modelKey].label} · ${AGENT_MODEL[a.modelKey].effort}` : '-', source: a.rules.join(' + ') })),
    storage: outputs,
    root: ROOT,
  });
}

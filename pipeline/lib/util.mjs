import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PIPELINE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT = path.resolve(PIPELINE_DIR, '..');
export const ASSETS = path.join(ROOT, 'assets');

export function loadEnv() {
  const p = path.join(PIPELINE_DIR, '.env');
  if (fs.existsSync(p)) process.loadEnvFile(p);
}

export function requireEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`${name} belum di-set. Isi di pipeline/.env (lihat .env.example).`);
  return v;
}

export function videoDir(id) {
  const d = path.join(ROOT, 'videos', id);
  if (!fs.existsSync(d)) throw new Error(`Folder video tidak ditemukan: ${d}`);
  return d;
}

export function outDir(id, ...sub) {
  const d = path.join(videoDir(id), 'output', ...sub);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** Lokasi klip Remotion untuk sebuah shot (ditulis oleh motion.mjs, dibaca assemble.mjs). */
export const clipPath = (id, shotId) => path.join(outDir(id, 'clips', shotId), 'remotion.mp4');

export const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

export function writeJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n');
}

export const loadStoryboard = (id) => readJson(path.join(videoDir(id), 'storyboard.json'));

/** Waktu WIB 'YYYY-MM-DDTHH:mm:ss' (semua waktu proyek pakai WIB, bukan UTC). */
export const wib = (d = new Date()) => new Date(new Date(d).getTime() + 7 * 3600e3).toISOString().slice(0, 19);

export function logUsage(id, entry) {
  const p = path.join(outDir(id), 'usage.jsonl');
  fs.appendFileSync(p, JSON.stringify({ time: wib(), ...entry }) + '\n');
}

export function run(cmd, args, { cwd } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], cwd });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} gagal (exit ${code}):\n${err.slice(-3000)}`))));
  });
}

export async function probeDuration(file) {
  const out = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file]);
  return parseFloat(out.trim());
}

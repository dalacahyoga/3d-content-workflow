// Catatan pemakaian Claude per panggilan agent: data/biaya.jsonl (satu baris per panggilan, tidak ikut terhapus bersama output/).
// Biaya = estimasi setara harga API dari Claude Code (`total_cost_usd`); dashboard memakai login langganan, jadi
// tidak ditagih per panggilan: angka ini untuk membandingkan & mengukur, bukan tagihan.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './store';
import { wib } from './time';

const FILE = path.join(ROOT, 'data', 'biaya.jsonl');

export type UsageEntry = {
  at: string;
  /** id video; kosong untuk panggilan di luar video (mis. Idea Scout) */
  video?: string;
  agent: string;
  /** nama job (scene-builder, scene-revisi, …) bila ada */
  job?: string;
  model?: string;
  ok: boolean;
  costUsd: number;
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
  turns?: number;
};

/** Ambil angka pemakaian dari JSON hasil `claude -p` (output json / event result stream-json). */
export function usageFromResult(res: Record<string, unknown>) {
  const u = (res.usage ?? {}) as Record<string, number>;
  const models = Object.keys((res.modelUsage ?? {}) as object);
  return {
    costUsd: Number(res.total_cost_usd ?? 0),
    input: u.input_tokens ?? 0,
    output: u.output_tokens ?? 0,
    cacheWrite: u.cache_creation_input_tokens ?? 0,
    cacheRead: u.cache_read_input_tokens ?? 0,
    turns: typeof res.num_turns === 'number' ? res.num_turns : undefined,
    model: models.join(',') || undefined,
  };
}

export function recordUsage(e: Omit<UsageEntry, 'at'>) {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.appendFileSync(FILE, JSON.stringify({ at: wib(), ...e }) + '\n');
  } catch (err) {
    console.warn('[biaya] gagal mencatat pemakaian:', err);
  }
}

export function readUsage(): UsageEntry[] {
  if (!fs.existsSync(FILE)) return [];
  return fs.readFileSync(FILE, 'utf8').split('\n').flatMap((l) => {
    try {
      return l ? [JSON.parse(l) as UsageEntry] : [];
    } catch {
      return [];
    }
  });
}

type Sum = { calls: number; costUsd: number; input: number; output: number; cacheWrite: number; cacheRead: number };
const empty = (): Sum => ({ calls: 0, costUsd: 0, input: 0, output: 0, cacheWrite: 0, cacheRead: 0 });
const add = (s: Sum, e: UsageEntry) => {
  s.calls++;
  s.costUsd += e.costUsd;
  s.input += e.input;
  s.output += e.output;
  s.cacheWrite += e.cacheWrite;
  s.cacheRead += e.cacheRead;
};

/** Pencatatan biaya dimulai saat ini (UTC). Video yang dibuat sebelumnya tidak tercatat lengkap. */
export const TRACKING_SINCE = '2026-11-23T13:20:00';

/** Ringkasan biaya satu video: total + per agent + daftar panggilan (terbaru dulu) + keterangan bila data tidak lengkap. */
export function videoUsage(id: string, createdAt = '') {
  const entries = readUsage().filter((e) => e.video === id);
  const total = empty();
  const byAgent: Record<string, Sum> = {};
  for (const e of entries) {
    add(total, e);
    add((byAgent[e.agent] ??= empty()), e);
  }
  const before = createdAt < TRACKING_SINCE;
  const note = !before
    ? entries.length ? undefined : 'Belum ada panggilan agent untuk video ini.'
    : entries.length
      ? 'Sebagian tidak tercatat: video dibuat sebelum pencatatan biaya. Yang tampil hanya job yang terekam di log; Script & Storyboard tidak tercatat.'
      : 'Tidak tercatat: video dibuat sebelum pencatatan biaya dimulai.';
  return { total, byAgent, entries: entries.reverse(), note };
}

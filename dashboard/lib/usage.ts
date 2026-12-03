// Catatan pemakaian Claude per panggilan agent: data/biaya.jsonl (satu baris per panggilan, tidak ikut terhapus bersama output/).
// Biaya = estimasi setara harga API dari Claude Code (`total_cost_usd`, dipisah per panggilan untuk sesi --resume); dashboard memakai login langganan, jadi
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
  /** id sesi Claude Code (dipakai untuk menghitung selisih biaya panggilan yang melanjutkan sesi) */
  session?: string;
  /** `total_cost_usd` mentah dari Claude: pada panggilan --resume nilainya KUMULATIF seluruh sesi */
  costCum?: number;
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
    session: typeof res.session_id === 'string' ? res.session_id : undefined,
  };
}

/** Kira-kira biaya dari token (harga Opus per juta: input 5, output 25, cache tulis 6,25, cache baca 0,5; dikalibrasi
 *  ÷0,85 terhadap angka Claude yang ±15–20% lebih tinggi). Hanya cadangan kalau biaya kumulatif tidak bisa dipisah. */
export function costFromTokens(e: Pick<UsageEntry, 'input' | 'output' | 'cacheWrite' | 'cacheRead'>) {
  return (e.input * 5 + e.output * 25 + e.cacheWrite * 6.25 + e.cacheRead * 0.5) / 1e6 / 0.85;
}

/**
 * Catat satu panggilan. `total_cost_usd` dari `claude -p --resume` = biaya KUMULATIF seluruh sesi (token tetap per
 * panggilan), jadi biaya panggilan = selisih dengan catatan terakhir sesi yang sama. Kalau sesi dilanjutkan tapi
 * catatan sebelumnya tidak ada (sesi lama sebelum perbaikan 3 Des 2026) → taksiran dari token.
 */
export function recordUsage(e: Omit<UsageEntry, 'at' | 'costCum'> & { resumedFrom?: string }) {
  try {
    const { resumedFrom, ...rest } = e;
    const cum = rest.costUsd;
    let cost = cum;
    if (resumedFrom || rest.session) {
      const ids = new Set([resumedFrom, rest.session].filter(Boolean));
      const prev = readUsage().reverse().find((x) => x.session && ids.has(x.session));
      const prevCum = prev ? (prev.costCum ?? prev.costUsd) : undefined;
      if (prevCum !== undefined && cum >= prevCum) cost = cum - prevCum;
      else if (prevCum === undefined && resumedFrom) cost = Math.min(cum, costFromTokens(rest));
    }
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.appendFileSync(FILE, JSON.stringify({ at: wib(), ...rest, costUsd: cost, costCum: cum }) + '\n');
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
      ? 'Sebagian tidak tercatat: video dibuat sebelum pencatatan biaya (23 Nov 2026). Yang tampil hanya job yang terekam di log; Script & Storyboard tidak tercatat.'
      : 'Tidak tercatat: video dibuat sebelum pencatatan biaya dimulai (23 Nov 2026).';
  return { total, byAgent, entries: entries.reverse(), note };
}

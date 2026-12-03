// Deteksi error jaringan dari Claude Code + menunggu internet kembali.
// Dipakai job Scene Builder (lanjut otomatis lewat --resume) dan claudeJson (coba ulang panggilan yang sama).
import dns from 'node:dns';

/** Error yang penyebabnya koneksi/API sementara (bukan kesalahan agent, izin, atau budget). */
const NETWORK_RE = /ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|socket hang up|fetch failed|Can't reach the API|Connection error|Unable to connect|network error|network is unreachable|overloaded|\b529\b/i;

export const isNetworkError = (msg: string) => NETWORK_RE.test(msg);

/** Maksimal percobaan ulang setelah error jaringan, dan batas waktu menunggu internet per percobaan. */
export const NET_RETRIES = 3;
const WAIT_MAX_MS = 15 * 60_000;
const WAIT_STEP_MS = 30_000;

const online = () => dns.promises.lookup('api.anthropic.com').then(() => true, () => false);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Tunggu sampai api.anthropic.com bisa di-resolve (cek tiap 30 detik, maks 15 menit). Resolve true kalau internet kembali. */
export async function waitForInternet(onWait?: (waitedSec: number) => void): Promise<boolean> {
  // Jeda singkat dulu: error "overloaded"/koneksi reset sering pulih sendiri walau DNS tetap jalan.
  await sleep(10_000);
  const start = Date.now();
  while (Date.now() - start < WAIT_MAX_MS) {
    if (await online()) return true;
    onWait?.(Math.round((Date.now() - start) / 1000));
    await sleep(WAIT_STEP_MS);
  }
  return online();
}

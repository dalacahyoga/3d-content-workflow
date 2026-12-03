// Redirect dari Google setelah owner memberi izin: tukar kode → refresh token (data/rahasia/youtube.json).
import { errorPage as page, handleCallback } from '@/lib/youtube';

export async function GET(req: Request) {
  const u = new URL(req.url);
  const cookie = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith('yt_oauth='))?.slice(9) ?? '';
  const [state, backEnc] = cookie.split('|');
  const back = backEnc ? decodeURIComponent(backEnc) : '/jadwal';
  const clear = 'yt_oauth=; Path=/api/youtube; Max-Age=0';
  if (u.searchParams.get('error')) return page(`Izin tidak diberikan (${u.searchParams.get('error')}).`, back);
  if (!state || state !== u.searchParams.get('state')) return page('Sesi login kedaluwarsa atau tidak cocok. Ulangi dari tombol "Hubungkan YouTube".', back);
  try {
    await handleCallback(u.origin, u.searchParams.get('code') ?? '');
    return new Response(null, { status: 302, headers: { Location: back, 'Set-Cookie': clear } });
  } catch (e) {
    return page(e instanceof Error ? e.message : String(e), back);
  }
}

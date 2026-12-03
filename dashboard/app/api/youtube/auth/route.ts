// Mulai OAuth Google untuk upload YouTube: /api/youtube/auth?back=/jadwal → halaman izin Google → /api/youtube/callback.
import { authUrl, errorPage as page } from '@/lib/youtube';

export async function GET(req: Request) {
  const u = new URL(req.url);
  const back = u.searchParams.get('back') || '/jadwal';
  try {
    const { url, state } = authUrl(u.origin);
    const safeBack = back.startsWith('/') && !back.startsWith('//') ? back : '/jadwal';
    const headers = new Headers({ Location: url });
    headers.append('Set-Cookie', `yt_oauth=${state}|${encodeURIComponent(safeBack)}; Path=/api/youtube; HttpOnly; SameSite=Lax; Max-Age=600`);
    return new Response(null, { status: 302, headers });
  } catch (e) {
    return page(e instanceof Error ? e.message : String(e), back);
  }
}

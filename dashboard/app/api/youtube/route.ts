// Status & putuskan akun YouTube untuk upload otomatis (lib/youtube.ts).
import { disconnect, youtubeStatus } from '@/lib/youtube';

export async function GET() {
  return Response.json(youtubeStatus());
}

/** Body: { action: 'disconnect' } → hapus token lokal (izin di akun Google dicabut lewat myaccount.google.com/permissions). */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { action?: string };
  if (b.action !== 'disconnect') return Response.json({ error: 'Aksi tidak dikenal' }, { status: 400 });
  disconnect();
  return Response.json(youtubeStatus());
}

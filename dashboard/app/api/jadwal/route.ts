// Jadwal upload (MVP manual): data/jadwal.json (slot jam) + state.json.publish per video.
import { listJadwal, markPost, saveCover, saveSlots, schedule, uploadYoutube } from '@/lib/jadwal';
import type { Platform } from '@/lib/store';

export async function GET() {
  return Response.json(listJadwal());
}

/** Body: { action: 'schedule', id, at|null } | { action: 'post', id, platform, done, url? } | { action: 'slots', slots }
 *  | { action: 'upload-youtube', id } (job background, lib/youtube.ts) | { action: 'refresh' } (pantau progres)
 *  | { action: 'cover', id, shot, lines } (simpan cover.json + buat ulang output/cover.jpg) */
export async function POST(req: Request) {
  try {
    const b = (await req.json()) as { action: string; id?: string; at?: string | null; platform?: Platform; done?: boolean; url?: string; slots?: string[]; shot?: string; lines?: string[] };
    if (b.action === 'schedule') schedule(String(b.id), b.at ?? null);
    else if (b.action === 'post') await markPost(String(b.id), b.platform as Platform, Boolean(b.done), b.url);
    else if (b.action === 'slots') saveSlots(b.slots ?? []);
    else if (b.action === 'upload-youtube') uploadYoutube(String(b.id));
    else if (b.action === 'cover') saveCover(String(b.id), String(b.shot ?? ''), b.lines ?? []);
    else if (b.action === 'refresh') {
      /* hanya ambil data terbaru */
    }
    else throw new Error('Aksi tidak dikenal');
    return Response.json(listJadwal());
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}

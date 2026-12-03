// Upload narasi utuh hasil download ElevenLabs → simpan di vo/ → import-vo (potong per segmen + timing kata).
// Setiap upload dicatat di vo/riwayat.json (nama file asli, ukuran, waktu, lokasi di proyek). Narasi lama dengan nama
// yang sama tidak ditimpa: dipindah dulu ke vo/riwayat/ supaya versi sebelumnya tetap bisa diputar & dipakai lagi.
import fs from 'node:fs';
import { startJob } from '@/lib/jobs';
import { getState, getStoryboard, updateState, videoPath } from '@/lib/store';
import { VoUpload, readVoHistory, writeVoHistory } from '@/lib/voHistory';
import { wib } from '@/lib/time';

const stamp = () => wib().replace(/[-:]/g, '').replace('T', '-');

export async function POST(req: Request, ctx: RouteContext<'/api/videos/[id]/voice'>) {
  const { id } = await ctx.params;
  if (!getState(id)) return Response.json({ error: 'Video tidak ditemukan' }, { status: 404 });
  try {
    const form = await req.formData();
    const file = form.get('file');
    const voice = String(form.get('voice') || 'narasi').toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    if (!(file instanceof File)) throw new Error('File audio tidak ada');
    const ext = (file.name.match(/\.(mp3|wav|m4a)$/i)?.[1] ?? 'mp3').toLowerCase();
    // Timpa segmen tertentu (panel Review suara): file berisi kalimat segmen itu saja → vo/segmen/, import-vo --segments.
    const segments = String(form.get('segments') || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (segments.length) {
      if (getState(id)?.job?.status === 'running') throw new Error('Masih ada job berjalan');
      const valid = new Set(((getStoryboard(id) as { segments?: { id: string }[] } | null)?.segments ?? []).map((s) => s.id));
      if (segments.some((s) => !valid.has(s))) throw new Error('Segmen tidak dikenal');
      const segName = `segmen/${stamp()}-${segments.join('-')}-${voice}.${ext}`;
      fs.mkdirSync(videoPath(id, 'vo', 'segmen'), { recursive: true });
      fs.writeFileSync(videoPath(id, 'vo', segName), Buffer.from(await file.arrayBuffer()));
      const lastModified = Number(form.get('lastModified')) || file.lastModified;
      writeVoHistory(id, [{ at: wib(), original: file.name, size: file.size, ...(lastModified ? { modified: wib(lastModified) } : {}), saved: `vo/${segName}`, segments }, ...readVoHistory(id)]);
      startJob(id, 'import-vo', [{ label: `Timpa narasi ${segments.join(', ')} (import-vo)`, args: ['import-vo', '--', '--video', id, '--file', `../videos/${id}/vo/${segName}`, '--name', `eleven-web:${voice}`, '--segments', segments.join(',')] }], { step: 'render' });
      return Response.json({ ok: true, file: segName });
    }
    const name = `${voice}.${ext}`;
    fs.mkdirSync(videoPath(id, 'vo'), { recursive: true });

    const history = readVoHistory(id);
    // Arsipkan narasi lama dengan nama sama → vo/riwayat/<waktu>-<nama>, dan perbarui lokasinya di riwayat.
    if (fs.existsSync(videoPath(id, 'vo', name))) {
      const archived = `vo/riwayat/${stamp()}-${name}`;
      fs.mkdirSync(videoPath(id, 'vo', 'riwayat'), { recursive: true });
      fs.renameSync(videoPath(id, 'vo', name), videoPath(id, archived));
      for (const h of history) if (h.saved === `vo/${name}`) h.saved = archived;
      if (!history.some((h) => h.saved === archived)) {
        const st = fs.statSync(videoPath(id, archived));
        history.unshift({ at: wib(st.mtime), original: name, size: st.size, saved: archived });
      }
    }
    fs.writeFileSync(videoPath(id, 'vo', name), Buffer.from(await file.arrayBuffer()));
    const lastModified = Number(form.get('lastModified')) || file.lastModified;
    const entry: VoUpload = {
      at: wib(),
      original: file.name,
      size: file.size,
      ...(lastModified ? { modified: wib(lastModified) } : {}),
      saved: `vo/${name}`,
    };
    writeVoHistory(id, [entry, ...history]);

    startJob(id, 'import-vo', [{ label: 'Import narasi (import-vo)', args: ['import-vo', '--', '--video', id, '--file', `../videos/${id}/vo/${name}`, '--name', `eleven-web:${voice}`] }], { step: 'render' });
    updateState(id, { step: 'voice' });
    return Response.json({ ok: true, file: name });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}

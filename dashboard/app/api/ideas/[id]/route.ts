// Gate 1: approve ide (buat folder video baru), tolak, kembalikan, atau ubah isi (usulan chat ide yang diterapkan owner).
import { IDEA_FIELDS } from '@/lib/assistant';
import { isGaya } from '@/lib/gaya';
import { createVideoFromIdea, listIdeas, saveIdeas } from '@/lib/store';

export async function POST(req: Request, ctx: RouteContext<'/api/ideas/[id]'>) {
  const { id } = await ctx.params;
  const { action, fields, gaya } = (await req.json()) as { action: 'approve' | 'reject' | 'restore' | 'update'; fields?: Record<string, unknown>; gaya?: string };
  try {
    // Gaya dipilih owner saat Produksi (default: saran Idea Scout, lalu kartun)
    if (action === 'approve') {
      const saran = listIdeas().find((i) => i.id === id)?.gaya;
      return Response.json(createVideoFromIdea(id, isGaya(gaya) ? gaya : isGaya(saran) ? saran : 'kartun'));
    }
    const ideas = listIdeas();
    const idea = ideas.find((i) => i.id === id);
    if (!idea) throw new Error('Ide tidak ditemukan');
    if (action === 'update') {
      // Ide yang sudah jadi video tidak diubah: script video tidak ikut berubah, jadi isinya akan menyesatkan.
      if (idea.videoId) throw new Error('Ide ini sudah jadi video; ubah lewat halaman video');
      const changes = Object.entries(fields ?? {}).filter(([k, v]) => (IDEA_FIELDS as readonly string[]).includes(k) && typeof v === 'string' && v.trim());
      if (!changes.length) throw new Error('Tidak ada perubahan yang valid');
      for (const [k, v] of changes) (idea as Record<string, unknown>)[k] = String(v).trim().slice(0, 500);
      saveIdeas(ideas);
      return Response.json(idea);
    }
    idea.status = action === 'reject' ? 'rejected' : 'new';
    saveIdeas(ideas);
    return Response.json(idea);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}

// Hapus permanen; hanya untuk ide yang ditolak (ide terhapus tidak lagi jadi "pelajaran" Idea Scout).
export async function DELETE(_req: Request, ctx: RouteContext<'/api/ideas/[id]'>) {
  const { id } = await ctx.params;
  const ideas = listIdeas();
  const idea = ideas.find((i) => i.id === id);
  if (!idea) return Response.json({ error: 'Ide tidak ditemukan' }, { status: 404 });
  if (idea.status !== 'rejected') return Response.json({ error: 'Hanya ide yang ditolak yang bisa dihapus' }, { status: 400 });
  saveIdeas(ideas.filter((i) => i.id !== id));
  return Response.json({ ok: true });
}

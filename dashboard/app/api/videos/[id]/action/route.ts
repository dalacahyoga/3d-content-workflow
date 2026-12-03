// Satu endpoint untuk semua aksi per video (generate, simpan, approve, render, …).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { generateScript, generateStoryboard } from '@/lib/agents';
import { isGaya } from '@/lib/gaya';
import { startJob } from '@/lib/jobs';
import { addFeedback } from '@/lib/learning';
import { assertAgentAllowed, continueScenes, reviseScenes, revisionText, startSceneBuilder } from '@/lib/sceneBuilder';
import { shotSegmentGaps, staleShotWords, staleVoSegments } from '@/lib/sfx';
import { deleteVo, voHistory, voPath } from '@/lib/voHistory';
import { suggestWords } from '@/lib/wordSuggest';
import { ROOT, STEPS, Script, Step, applyScript, getScript, getState, getStoryboard, listIdeas, saveScript, saveStoryboard, updateState } from '@/lib/store';

type SfxEdit = { i: number; name: string; word?: string; segment?: string; volume?: number; offset?: number; off?: boolean; remove?: boolean };
type VoMute = { segment: string; from: number; to: number };
type Body = { action: string; note?: string; shotNotes?: Record<string, string>; script?: Script; storyboard?: Record<string, unknown>; step?: Step; sfx?: SfxEdit[]; voMute?: VoMute[]; shot?: string; prop?: string; word?: string; gaya?: string };

export async function POST(req: Request, ctx: RouteContext<'/api/videos/[id]/action'>) {
  const { id } = await ctx.params;
  const body = (await req.json()) as Body;
  const state = getState(id);
  if (!state) return Response.json({ error: 'Video tidak ditemukan' }, { status: 404 });
  try {
    switch (body.action) {
      // ---- Gaya video (lib/gaya.ts): hanya sebelum storyboard disetujui; setelah itu adegan sudah terlanjur dibuat ----
      case 'set-gaya': {
        if (!isGaya(body.gaya)) throw new Error('Gaya tidak dikenal');
        if (!['script', 'storyboard'].includes(state.step)) throw new Error('Gaya hanya bisa diganti sebelum storyboard disetujui');
        updateState(id, { gaya: body.gaya });
        return Response.json({ ok: true });
      }
      // ---- Gate 2: script ----
      case 'generate-script': {
        const idea = listIdeas().find((i) => i.id === state.ideaId);
        const hint = idea ? `hook awal: ${idea.hook} · wow: ${idea.wow}` : '';
        const script = await generateScript(state.topic, hint, body.note ?? '', id);
        addFeedback(id, 'script', body.note ?? '');
        saveScript(id, script);
        updateState(id, { title: script.youtube.title || script.title });
        return Response.json({ ok: true });
      }
      case 'save-script': {
        if (!body.script) throw new Error('Script kosong');
        saveScript(id, body.script);
        return Response.json({ ok: true });
      }
      case 'approve-script': {
        const script = getScript(id);
        if (!script) throw new Error('Script belum ada');
        applyScript(id, script);
        updateState(id, { step: 'storyboard', title: script.youtube.title || script.title });
        return Response.json({ ok: true });
      }
      // ---- Gate 3: storyboard ----
      case 'generate-storyboard': {
        assertAgentAllowed(id);
        const { shots, sfx } = await generateStoryboard(id, body.note ?? '');
        addFeedback(id, 'storyboard', body.note ?? '');
        const sb = getStoryboard(id) ?? {};
        saveStoryboard(id, { ...sb, shots, sfx, sfxMix: 'natural', music: (sb as { music?: unknown }).music ?? { file: null, volume: 0.12 } });
        return Response.json({ ok: true });
      }
      case 'save-storyboard': {
        if (!body.storyboard) throw new Error('Storyboard kosong');
        saveStoryboard(id, body.storyboard);
        return Response.json({ ok: true });
      }
      case 'approve-storyboard': {
        const sb = getStoryboard(id) as { shots?: { id: string; remotion?: unknown }[] } | null;
        if (!sb?.shots?.length) throw new Error('Storyboard belum ada');
        const gaps = shotSegmentGaps(sb as Parameters<typeof shotSegmentGaps>[0]);
        if (gaps.orphanShots.length || gaps.emptySegments.length) throw new Error('Storyboard belum cocok dengan script (lihat peringatan di atas). Generate ulang atau edit storyboard dulu.');
        updateState(id, { step: 'voice' });
        return Response.json({ ok: true });
      }
      // ---- Scene Builder (adegan 3D baru) & preview still ----
      case 'build-scenes':
        startSceneBuilder(id, body.note ?? '');
        addFeedback(id, 'scene', body.note ?? '');
        return Response.json({ ok: true });
      // ---- Voice: buka lokasi file narasi di Finder (dashboard lokal) ----
      case 'reveal-vo':
        spawn('open', ['-R', voPath(id, body.note ?? '')]);
        return Response.json({ ok: true });
      // Import ulang narasi utuh yang sedang dipakai (mis. import gagal karena koneksi), tanpa upload ulang.
      case 'reimport-vo': {
        if (state.job?.status === 'running') throw new Error('Masih ada job berjalan');
        const v = voHistory(id).find((x) => x.active);
        if (!v) throw new Error('Belum ada narasi yang diupload');
        const voice = path.basename(v.saved).replace(/\.[^.]+$/, '');
        startJob(id, 'import-vo', [{ label: 'Import narasi (import-vo)', args: ['import-vo', '--', '--video', id, '--file', `../videos/${id}/${v.saved}`, '--name', `eleven-web:${voice}`] }], { step: 'render' });
        return Response.json({ ok: true });
      }
      // Hapus narasi yang diupload (duplikat/salah). Ditolak saat job berjalan supaya import-vo tidak kehilangan file.
      case 'delete-vo':
        if (state.job?.status === 'running') throw new Error('Masih ada job berjalan');
        deleteVo(id, body.note ?? '');
        return Response.json({ ok: true });
      case 'continue-scenes':
        // Lanjutkan job adegan yang terhenti; bukan masukan owner, jadi tidak dicatat di feedback.jsonl.
        continueScenes(id);
        return Response.json({ ok: true });
      case 'revise-scenes':
        reviseScenes(id, body.note ?? '', body.shotNotes ?? {});
        addFeedback(id, 'scene', revisionText(body.note ?? '', body.shotNotes ?? {}));
        return Response.json({ ok: true });
      // ---- SFX ----
      case 'prepare-sfx':
        startJob(id, 'siapkan-sfx', [{ label: 'Siapkan SFX (Freesound → ElevenLabs)', args: ['sound', '--', 'ensure', '--video', id] }]);
        return Response.json({ ok: true });
      case 'regen-sfx': {
        const fx = ((getStoryboard(id) as { sfx?: { name?: string; file?: string; prompt?: string; duration?: number }[] } | null)?.sfx ?? []).find((x) => (x.name ?? x.file?.split('/').pop()?.replace('.mp3', '')) === body.note);
        if (!fx) throw new Error('SFX tidak ditemukan');
        const name = fx.name ?? fx.file!.split('/').pop()!.replace('.mp3', '');
        startJob(id, 'sfx-ulang', [{ label: `Generate ulang SFX "${name}" (ElevenLabs)`, args: ['sound', '--', 'gen', name, '--prompt', fx.prompt || `${name} sound effect`, '--duration', String(fx.duration ?? 1.5)] }]);
        return Response.json({ ok: true });
      }
      // Panel Review suara: volume/geser waktu/matikan/hapus SFX. Bukan masukan untuk agent → tidak dicatat di feedback.jsonl.
      case 'update-sfx': {
        if (state.job?.status === 'running') throw new Error('Masih ada job berjalan');
        const sb = (getStoryboard(id) ?? {}) as { sfx?: Record<string, unknown>[] };
        const list = sb.sfx ?? [];
        const nameOf = (fx: Record<string, unknown>) => String(fx.name ?? String(fx.file ?? '').split('/').pop()?.replace('.mp3', ''));
        const drop = new Set<number>();
        const segIds = new Set(((sb as { segments?: { id: string }[] }).segments ?? []).map((s) => s.id));
        for (const e of body.sfx ?? []) {
          const fx = list[e.i];
          // nama dicocokkan supaya edit dari tab lama tidak mengenai SFX yang salah
          if (!fx || nameOf(fx) !== e.name) throw new Error('Daftar SFX sudah berubah, muat ulang halaman');
          if (e.remove) drop.add(e.i);
          if (typeof e.volume === 'number') fx.volume = Math.round(Math.min(2, Math.max(0, e.volume)) * 100) / 100;
          if (typeof e.offset === 'number') fx.offset = Math.round(Math.min(3, Math.max(-3, e.offset)) * 100) / 100;
          if (typeof e.segment === 'string') {
            if (!segIds.has(e.segment)) throw new Error(`Segmen ${e.segment} tidak ada`);
            fx.segment = e.segment;
          }
          if (typeof e.word === 'string' && e.word.trim()) fx.word = e.word.trim();
          if (e.off) fx.off = true;
          else delete fx.off;
        }
        saveStoryboard(id, { ...sb, sfx: list.filter((_, i) => !drop.has(i)) });
        return Response.json({ ok: true });
      }
      // Kartu peringatan: ganti kata sinkron animasi shot (props.<prop>.$word.word) yang hilang dari narasi.
      case 'update-shot-word': {
        if (state.job?.status === 'running') throw new Error('Masih ada job berjalan');
        const sb = (getStoryboard(id) ?? {}) as { shots?: { id: string; remotion?: { props?: Record<string, { $word?: { word: string } }> } }[] };
        const w = sb.shots?.find((s) => s.id === body.shot)?.remotion?.props?.[body.prop ?? '']?.$word;
        if (!w || !body.word?.trim()) throw new Error('Shot/kata tidak ditemukan, muat ulang halaman');
        w.word = body.word.trim();
        saveStoryboard(id, sb);
        return Response.json({ ok: true });
      }
      // Panel Review suara: kata narasi yang dibisukan (dipakai assemble). Daftar lengkap menggantikan yang lama.
      case 'update-vomute': {
        if (state.job?.status === 'running') throw new Error('Masih ada job berjalan');
        const sb = (getStoryboard(id) ?? {}) as { segments?: { id: string }[]; voMute?: VoMute[] };
        const segIds = new Set((sb.segments ?? []).map((s) => s.id));
        const list = (body.voMute ?? []).map((m) => ({ segment: String(m.segment), from: Math.trunc(m.from), to: Math.trunc(m.to) }));
        if (list.some((m) => !segIds.has(m.segment) || m.from < 0 || m.to < m.from)) throw new Error('Rentang kata tidak valid');
        if (list.length) sb.voMute = list;
        else delete sb.voMute;
        saveStoryboard(id, sb);
        return Response.json({ ok: true });
      }
      // Rekomendasi kata pemicu SFX / sinkron animasi yang hilang (Claude hanya menyarankan, owner yang menyimpan).
      case 'suggest-words':
        return Response.json({ ok: true, items: await suggestWords(id) });
      case 'render-stills':
        startJob(id, 'preview-still', [{ label: 'Render still per shot', args: ['still', '--', '--video', id] }]);
        return Response.json({ ok: true });
      // ---- Render ----
      case 'render': {
        const sb = getStoryboard(id) as { shots?: { id: string; remotion?: unknown }[] } | null;
        const missing = (sb?.shots ?? []).filter((s) => !s.remotion).map((s) => s.id);
        if (missing.length) throw new Error(`Shot ${missing.join(', ')} belum punya adegan Remotion. Buat adegannya dulu di tab Storyboard (tombol "Buat adegan dengan Claude").`);
        if (!fs.existsSync(path.join(ROOT, 'videos', id, 'output', 'audio', 's1.json'))) throw new Error('Voice over belum diimport');
        const gaps = shotSegmentGaps(sb as Parameters<typeof shotSegmentGaps>[0]);
        if (gaps.orphanShots.length || gaps.emptySegments.length) throw new Error(`Storyboard tidak cocok dengan script: ${[gaps.orphanShots.length ? `shot ${gaps.orphanShots.join(', ')} memakai segmen yang sudah tidak ada` : '', gaps.emptySegments.length ? `segmen ${gaps.emptySegments.join(', ')} belum punya shot` : ''].filter(Boolean).join('; ')}. Sesuaikan di tab Storyboard.`);
        const badWords = staleShotWords(sb as Parameters<typeof staleShotWords>[0]);
        if (badWords.length) throw new Error(`Kata sinkron animasi tidak ada di narasi: ${badWords.map((w) => `shot ${w.shot} "${w.word}" (${w.segment})`).join(', ')}. Pilih kata baru di kartu peringatan di atas halaman.`);
        const stale = staleVoSegments(id, sb as Parameters<typeof staleVoSegments>[1]);
        if (stale.length) throw new Error(`Narasi segmen ${stale.join(', ')} tidak sama dengan naskah sekarang (script berubah setelah narasi diupload). Rekam ulang lalu upload di tab Voice.`);
        startJob(id, 'render', [
          { label: 'Siapkan SFX yang belum ada', args: ['sound', '--', 'ensure', '--video', id, '--soft'] },
          { label: 'Render animasi (motion)', args: ['motion', '--', '--video', id] },
          { label: 'Rakit video (assemble)', args: ['assemble', '--', '--video', id] },
          { label: 'Buat cover', args: ['cover', '--', '--video', id, '--soft'] },
        ], { step: 'review' });
        updateState(id, { step: 'render' });
        return Response.json({ ok: true });
      }
      // ---- Gate 4 & publish ----
      case 'approve-video':
        updateState(id, { step: 'publish' });
        return Response.json({ ok: true });
      case 'mark-published':
        updateState(id, { step: 'done' });
        return Response.json({ ok: true });
      case 'set-step':
        if (!body.step || !STEPS.includes(body.step)) throw new Error('Step tidak valid');
        updateState(id, { step: body.step });
        return Response.json({ ok: true });
      default:
        throw new Error(`Aksi tidak dikenal: ${body.action}`);
    }
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}

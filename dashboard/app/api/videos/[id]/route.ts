import { readJobLog } from '@/lib/jobs';
import { freesoundReady, sfxStatus, shotSegmentGaps, staleShotWords, staleVoSegments } from '@/lib/sfx';
import { fileExists, getScript, getState, getStoryboard, listFiles, readJson, readText, videoPath } from '@/lib/store';
import { videoUsage } from '@/lib/usage';
import { getWordSuggestions } from '@/lib/wordSuggest';
import { voHistory } from '@/lib/voHistory';

/** Kata narasi per segmen dari timing import (output/audio/<seg>.json), indeksnya sama dengan wordsFromAlignment di pipeline. */
function voWords(id: string) {
  const segs = (getStoryboard(id) as { segments?: { id: string }[] } | null)?.segments ?? [];
  const out: Record<string, string[]> = {};
  for (const s of segs) {
    const meta = readJson<{ alignment?: { characters: string[] } } | null>(videoPath(id, 'output', 'audio', `${s.id}.json`), null);
    if (meta?.alignment) out[s.id] = meta.alignment.characters.join('').split(/\s+/).filter(Boolean);
  }
  return out;
}

export async function GET(_req: Request, ctx: RouteContext<'/api/videos/[id]'>) {
  const { id } = await ctx.params;
  const state = getState(id);
  if (!state) return Response.json({ error: 'Video tidak ditemukan' }, { status: 404 });
  return Response.json({
    state,
    script: getScript(id),
    storyboard: getStoryboard(id),
    naskah: readText(videoPath(id, 'vo', 'naskah.txt')),
    voFiles: listFiles(id, 'vo').filter((f) => /\.(mp3|wav|m4a)$/i.test(f)),
    voHistory: voHistory(id),
    usage: videoUsage(id, state.createdAt),
    audioReady: fileExists(id, 'output', 'audio', 's1.json'),
    voWords: voWords(id),
    shotWordsStale: staleShotWords(getStoryboard(id) as Parameters<typeof staleShotWords>[0]),
    segGaps: shotSegmentGaps(getStoryboard(id) as Parameters<typeof shotSegmentGaps>[0]),
    wordSuggest: getWordSuggestions(id),
    voStale: staleVoSegments(id, getStoryboard(id) as Parameters<typeof staleVoSegments>[1]),
    clips: listFiles(id, 'output', 'clips').filter((s) => fileExists(id, 'output', 'clips', s, 'remotion.mp4')),
    stills: listFiles(id, 'output', 'stills').filter((f) => f.endsWith('.png')).map((f) => f.replace('.png', '')),
    kontak: listFiles(id, 'output', 'stills', 'kontak').filter((f) => f.endsWith('.jpg')).map((f) => f.replace('.jpg', '')),
    sfx: sfxStatus(getStoryboard(id) as Parameters<typeof sfxStatus>[0]),
    freesound: freesoundReady(),
    hasFinal: fileExists(id, 'output', 'final.mp4'),
    log: readJobLog(id),
  });
}

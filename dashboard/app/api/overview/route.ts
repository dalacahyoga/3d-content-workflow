// Ringkasan untuk halaman Home: statistik, daftar "perlu tindakanmu", job berjalan, ide terbaru.
import { jobLabel, jobText } from '@/lib/steps';
import { STEPS, Step, VideoState, fileExists, getScript, getStoryboard, listIdeas, listVideos } from '@/lib/store';

type Action = { videoId: string; title: string; step: Step; text: string; who: 'kamu' | 'claude' | 'sistem'; urgent: boolean; job: VideoState['job'] | null };

function nextAction(v: VideoState): Action {
  const base = { videoId: v.id, title: v.title, step: v.step, job: v.job ?? null };
  if (v.job?.status === 'running') return { ...base, text: jobText(v.job), who: 'sistem', urgent: false };
  if (v.job?.status === 'error') return { ...base, text: `${jobLabel(v.job.name)} gagal, cek log`, who: 'kamu', urgent: true };
  switch (v.step) {
    case 'script':
      return getScript(v.id) ? { ...base, text: 'Review & approve script', who: 'kamu', urgent: true } : { ...base, text: 'Generate script', who: 'claude', urgent: false };
    case 'storyboard': {
      const sb = getStoryboard(v.id) as { shots?: { remotion?: unknown }[] } | null;
      if (!sb?.shots?.length) return { ...base, text: 'Generate storyboard', who: 'claude', urgent: false };
      const need = sb.shots.filter((s) => !s.remotion).length;
      return need ? { ...base, text: `${need} adegan 3D perlu dibuat di Claude Code`, who: 'claude', urgent: true } : { ...base, text: 'Review & approve storyboard', who: 'kamu', urgent: true };
    }
    case 'voice':
      return { ...base, text: 'Generate narasi di ElevenLabs & upload', who: 'kamu', urgent: true };
    case 'render':
      return fileExists(v.id, 'output', 'final.mp4') ? { ...base, text: 'Render ulang atau lanjut review', who: 'kamu', urgent: false } : { ...base, text: 'Mulai render', who: 'kamu', urgent: true };
    case 'review':
      return { ...base, text: 'Tonton & approve video', who: 'kamu', urgent: true };
    case 'publish':
      return { ...base, text: 'Upload ke semua platform', who: 'kamu', urgent: true };
    default:
      return { ...base, text: 'Sudah tayang', who: 'sistem', urgent: false };
  }
}

export async function GET() {
  const videos = listVideos();
  const ideas = listIdeas();
  const byStep = Object.fromEntries(STEPS.map((s) => [s, videos.filter((v) => v.step === s).length])) as Record<Step, number>;
  const actions = videos.filter((v) => v.step !== 'done').map(nextAction);
  return Response.json({
    stats: {
      active: videos.filter((v) => v.step !== 'done').length,
      waiting: actions.filter((a) => a.urgent && a.who === 'kamu').length,
      published: byStep.done,
      ideas: ideas.filter((i) => i.status === 'new').length,
    },
    byStep,
    actions: actions.sort((a, b) => Number(b.urgent) - Number(a.urgent)),
    jobs: videos.filter((v) => v.job?.status === 'running').map((v) => ({ id: v.id, title: v.title, job: v.job })),
    recentVideos: [...videos].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5),
    recentIdeas: ideas.filter((i) => i.status === 'new').slice(-4).reverse().map(({ id, topic, hook, wow }) => ({ id, topic, hook, wow })),
  });
}

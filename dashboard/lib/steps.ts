// Tahap konten (dipakai server & browser).
export const STEPS = ['script', 'storyboard', 'voice', 'render', 'review', 'publish', 'done'] as const;
export type Step = (typeof STEPS)[number];
export const STEP_LABEL: Record<Step, string> = {
  script: 'Script',
  storyboard: 'Storyboard',
  voice: 'Voice over',
  render: 'Render',
  review: 'Review video',
  publish: 'Upload',
  done: 'Tayang',
};

/** Nama job yang mudah dibaca (state.job.name → label di UI). */
export const JOB_LABEL: Record<string, string> = {
  'import-vo': 'Import voice over',
  'preview-still': 'Render still per shot',
  render: 'Render video',
  'scene-builder': 'Membuat adegan 3D',
  'scene-revisi': 'Revisi adegan 3D',
  'scene-lanjut': 'Melanjutkan adegan 3D',
  'upload-youtube': 'Upload ke YouTube',
};
export const jobLabel = (name: string) => JOB_LABEL[name] ?? name;

/** Job Scene Builder (satu sesi Claude yang sama): kalau gagal, bisa dilanjutkan lewat tombol "Lanjutkan". */
export const SCENE_JOBS = ['scene-builder', 'scene-revisi', 'scene-lanjut'];

/** "Render video · Rakit video (assemble) (2/2)" — label job + langkah yang sedang dikerjakan. */
export function jobText(job: { name: string; step?: string; stepNo?: number; steps?: number }) {
  const n = job.steps && job.steps > 1 && job.stepNo ? ` (${job.stepNo}/${job.steps})` : '';
  return job.step ? `${jobLabel(job.name)} · ${job.step}${n}` : jobLabel(job.name);
}

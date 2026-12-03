// Gaya visual video (jenis video). Data murni (tanpa fs) supaya bisa dipakai komponen klien & kode agent.
//   kartun    = pemeran cerita tokoh kartun sederhana
//   realistis = pemeran cerita tokoh manusia realistis
// Tokoh dibuat sendiri di remotion/src/library/ (template tidak menyertakan tokoh). Aturan untuk agent: docs/konten/panduan.md bagian "Gaya video"
// dan remotion/SCENE_GUIDE.md bagian "Gaya video".
export const GAYA = ['kartun', 'realistis'] as const;
export type Gaya = (typeof GAYA)[number];

export const GAYA_LABEL: Record<Gaya, string> = { kartun: 'Kartun', realistis: 'Realistis' };
export const GAYA_INFO: Record<Gaya, string> = {
  kartun: 'Tokoh kartun sederhana. Cocok untuk cara kerja benda, alat, alam.',
  realistis: 'Tokoh manusia realistis (wajah, ekspresi). Cocok untuk tubuh, perilaku, psikologi, kebiasaan.',
};

export const isGaya = (x: unknown): x is Gaya => typeof x === 'string' && (GAYA as readonly string[]).includes(x);

/** Gaya sebuah video. Video tanpa field `gaya` = kartun; `eksperimen: true` (field lama) = realistis. */
export const gayaOf = (v: { gaya?: string; eksperimen?: boolean } | null | undefined): Gaya =>
  isGaya(v?.gaya) ? v.gaya : v?.eksperimen ? 'realistis' : 'kartun';

/** Storyboard & adegan video ini ditulis manual lewat sesi Claude Code: tombol agent storyboard/adegan dikunci. */
export const adeganManual = (v: { adeganManual?: boolean; eksperimen?: boolean } | null | undefined) => !!(v?.adeganManual ?? v?.eksperimen);

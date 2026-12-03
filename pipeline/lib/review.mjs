import fs from 'node:fs';
import path from 'node:path';
import { loadStoryboard, outDir } from './util.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Halaman review lokal (tidak dipublikasikan): video final + klip per shot beserta teks VO-nya. */
export function writeReview(id) {
  const sb = loadStoryboard(id);
  const out = outDir(id);
  const segText = Object.fromEntries(sb.segments.map((s) => [s.id, s.text]));

  const shots = sb.shots
    .map((shot) => {
      const clip = `clips/${shot.id}/remotion.mp4`;
      const video = fs.existsSync(path.join(out, clip)) ? `<video src="${clip}" controls loop muted playsinline></video>` : '<p class="muted">Belum dirender.</p>';
      return `<section><div>${video}</div><div><h2>Shot ${shot.id} <small>${shot.segment}${shot.overlay ? ` · label: ${esc(shot.overlay)}` : ''}</small></h2>
<p>${esc(shot.visual)}</p><p class="vo">🎙 ${esc(segText[shot.segment])}</p>
<p class="muted">${esc(shot.remotion?.composition)} ${esc(JSON.stringify(shot.remotion?.props ?? {}))}</p></div></section>`;
    })
    .join('\n');

  const final = fs.existsSync(path.join(out, 'final.mp4')) ? `<h2>Video final</h2><video class="final" src="final.mp4" controls playsinline></video>` : '';
  const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Review ${esc(id)}</title><style>
body{font:15px/1.5 system-ui,sans-serif;margin:0 auto;max-width:1000px;padding:16px;background:#111;color:#eee}
h1{font-size:22px}h2{font-size:17px;margin:0 0 4px}h2 small{color:#999;font-weight:400}
section{display:grid;grid-template-columns:180px 1fr;gap:16px;border-top:1px solid #333;padding:14px 0}
video{width:100%;aspect-ratio:9/16;background:#000;border-radius:8px}video.final{max-width:320px}
.vo{color:#7fd1ff}.muted{color:#777;font-size:13px;word-break:break-all}
</style></head><body><h1>Review — ${esc(sb.title)}</h1>${final}${shots}</body></html>`;
  const p = path.join(out, 'review.html');
  fs.writeFileSync(p, html);
  return p;
}

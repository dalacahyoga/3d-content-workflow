// Buat ulang halaman review (video final + klip per shot) lalu buka di browser.
// Contoh: npm run review -- --video 01-contoh
import { execFile } from 'node:child_process';
import { parseArgs } from 'node:util';
import { writeReview } from '../lib/review.mjs';

const { values: o } = parseArgs({
  options: { video: { type: 'string', default: '01-contoh' }, 'no-open': { type: 'boolean', default: false } },
});
const p = writeReview(o.video);
console.log(p);
if (!o['no-open'] && process.platform === 'darwin') execFile('open', [p]);

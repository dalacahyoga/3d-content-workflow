// Generate sound effect ke assets/sfx/<name>.mp3 (dipakai ulang lintas video).
// Gratis  : npm run sfx -- --synth            (klik mekanis disintesis ffmpeg)
// Berbayar: npm run sfx                       (ElevenLabs sound effects)
//           npm run sfx -- --name whoosh --prompt "fast airy whoosh transition" --duration 1
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { soundEffect } from '../lib/eleven.mjs';
import { ASSETS, loadEnv, run } from '../lib/util.mjs';

loadEnv();
const { values: o } = parseArgs({
  options: {
    name: { type: 'string', default: 'klik' },
    prompt: { type: 'string', default: 'a single crisp mechanical click of a rice cooker switch lever snapping up, close-up, dry, short, no reverb' },
    duration: { type: 'string', default: '0.8' },
    synth: { type: 'boolean', default: false },
    force: { type: 'boolean', default: false },
  },
});

const dest = path.join(ASSETS, 'sfx', `${o.name}.mp3`);
if (fs.existsSync(dest) && !o.force) {
  console.log(`Sudah ada: ${dest} (pakai --force untuk generate ulang)`);
  process.exit(0);
}
fs.mkdirSync(path.dirname(dest), { recursive: true });

if (o.synth) {
  // Dua ledakan noise pendek (klik + klak) yang difilter, menyerupai saklar plastik/logam.
  await run('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'anoisesrc=d=0.012:c=white:a=0.9:r=44100',
    '-f', 'lavfi', '-i', 'anoisesrc=d=0.02:c=pink:a=0.6:r=44100',
    '-filter_complex',
    '[0:a]highpass=f=1800,lowpass=f=9000,afade=t=out:st=0.002:d=0.01[a];' +
      '[1:a]highpass=f=700,lowpass=f=4000,afade=t=out:st=0.004:d=0.016,adelay=38[b];' +
      '[a][b]amix=inputs=2:duration=longest:normalize=0,apad=pad_dur=0.25,volume=2.5',
    '-ac', '2', dest,
  ]);
} else {
  fs.writeFileSync(dest, await soundEffect({ text: o.prompt, durationSeconds: parseFloat(o.duration) }));
}
console.log(`✓ ${dest}`);

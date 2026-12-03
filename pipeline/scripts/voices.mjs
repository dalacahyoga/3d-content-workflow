// Langkah 4: pilih suara narator.
//   npm run voices -- list                       → daftar suara di akun ElevenLabs (My Voices)
//   npm run voices -- test --ids id1,id2,id3     → sampel hook + setup per suara ke assets/voice-samples/
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { listVoices, ttsWithTimestamps } from '../lib/eleven.mjs';
import { ROOT, loadEnv, loadStoryboard } from '../lib/util.mjs';

loadEnv();
const { positionals, values: o } = parseArgs({
  allowPositionals: true,
  options: { ids: { type: 'string' }, video: { type: 'string', default: '01-contoh' } },
});
const cmd = positionals[0] ?? 'list';

const voices = await listVoices();
const byId = Object.fromEntries(voices.map((v) => [v.voice_id, v]));

if (cmd === 'list') {
  for (const v of voices) {
    const labels = Object.entries(v.labels ?? {}).map(([k, val]) => `${k}=${val}`).join(', ');
    console.log(`${v.voice_id}  ${v.name}  [${v.category}]  ${labels}`);
  }
  console.log(`\n${voices.length} suara. Tambah suara Indonesia dari Voice Library (filter Language: Indonesian) ke "My Voices" agar muncul di sini.`);
} else if (cmd === 'test') {
  if (!o.ids) throw new Error('Isi --ids id1,id2,...');
  const sb = loadStoryboard(o.video);
  const text = sb.segments.slice(0, 2).map((s) => s.text).join(' ');
  const dir = path.join(ROOT, 'assets', 'voice-samples');
  fs.mkdirSync(dir, { recursive: true });
  for (const voiceId of o.ids.split(',').map((s) => s.trim())) {
    const name = (byId[voiceId]?.name ?? voiceId).replace(/[^\w-]+/g, '_');
    const { audio } = await ttsWithTimestamps({ voiceId, text });
    const dest = path.join(dir, `${name}-${voiceId}.mp3`);
    fs.writeFileSync(dest, audio);
    console.log(`✓ ${dest}`);
  }
  console.log(`\nDengarkan semua, lalu isi ELEVENLABS_VOICE_ID di pipeline/.env dengan suara pilihan.`);
} else {
  throw new Error(`Perintah tidak dikenal: ${cmd} (pakai list atau test)`);
}

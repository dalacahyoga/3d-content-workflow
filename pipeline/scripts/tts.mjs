// Voice over per segmen + timing kata (untuk subtitle & SFX).
// Gratis : npm run tts -- --provider edge --voice id-ID-ArdiNeural   (atau id-ID-GadisNeural)
// Berbayar: npm run tts                                              (ElevenLabs, voice dari ELEVENLABS_VOICE_ID)
// Segmen yang teks/suaranya berubah otomatis di-generate ulang.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { edgeTts } from '../lib/edge.mjs';
import { ttsWithTimestamps } from '../lib/eleven.mjs';
import { loadEnv, loadStoryboard, logUsage, outDir, readJson, requireEnv, writeJson } from '../lib/util.mjs';

loadEnv();
const { values: o } = parseArgs({
  options: {
    video: { type: 'string', default: '01-contoh' },
    provider: { type: 'string', default: process.env.TTS_PROVIDER ?? 'eleven' },
    voice: { type: 'string' },
    rate: { type: 'string', default: '+5%' },
    force: { type: 'boolean', default: false },
  },
});

const id = o.video;
const sb = loadStoryboard(id);
const edge = o.provider === 'edge';
if (!edge && o.provider !== 'eleven') throw new Error(`--provider harus edge atau eleven`);
const voice = o.voice ?? (edge ? 'id-ID-ArdiNeural' : requireEnv('ELEVENLABS_VOICE_ID'));
const voiceKey = `${o.provider}:${voice}${edge ? `:${o.rate}` : ''}`;
const dir = outDir(id, 'audio');

for (const [i, seg] of sb.segments.entries()) {
  const mp3 = path.join(dir, `${seg.id}.mp3`);
  const meta = path.join(dir, `${seg.id}.json`);
  if (!o.force && fs.existsSync(mp3) && fs.existsSync(meta)) {
    const prev = readJson(meta);
    if (prev.text === seg.text && prev.voiceId === voiceKey) continue;
  }
  const { audio, alignment } = edge
    ? await edgeTts({ voice, text: seg.text, rate: o.rate })
    : await ttsWithTimestamps({ voiceId: voice, text: seg.text, previousText: sb.segments[i - 1]?.text, nextText: sb.segments[i + 1]?.text });
  fs.writeFileSync(mp3, audio);
  writeJson(meta, { voiceId: voiceKey, text: seg.text, alignment });
  logUsage(id, { type: 'tts', provider: o.provider, segment: seg.id, characters: seg.text.length });
  console.log(`✓ ${seg.id}: ${seg.text}`);
}
console.log(`Audio (${voiceKey}) tersimpan di ${dir}`);

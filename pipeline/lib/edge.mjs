// TTS GRATIS via Microsoft Edge (suara Indonesia: id-ID-ArdiNeural, id-ID-GadisNeural). Tanpa akun.
// Layanan tidak resmi, jadi bisa berubah sewaktu-waktu. Cocok untuk draft; untuk produksi bandingkan dengan ElevenLabs.
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { normWord } from './text.mjs';

const ended = (stream) => new Promise((resolve) => { stream.on('end', resolve); stream.on('close', resolve); });

/** Hasilkan audio + alignment per karakter dengan format sama seperti ElevenLabs. */
export async function edgeTts({ voice, text, rate = '+5%' }) {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, { wordBoundaryEnabled: true });
  const { audioStream, metadataStream } = tts.toStream(text, { rate });
  const chunks = [];
  const bounds = [];
  audioStream.on('data', (d) => chunks.push(d));
  metadataStream.on('data', (d) => {
    for (const m of JSON.parse(d.toString()).Metadata ?? []) {
      if (m.Type === 'WordBoundary') bounds.push({ text: m.Data.text.Text, start: m.Data.Offset / 1e7, end: (m.Data.Offset + m.Data.Duration) / 1e7 });
    }
  });
  await ended(audioStream);
  await Promise.race([ended(metadataStream), new Promise((r) => setTimeout(r, 2000))]);
  tts.close?.();
  if (!chunks.length) throw new Error('Edge TTS tidak mengembalikan audio');
  return { audio: Buffer.concat(chunks), alignment: toAlignment(text, bounds) };
}

/** Cocokkan kata dari Edge (tanpa tanda baca) ke token teks asli, lalu sebar waktu per karakter. */
function toAlignment(text, bounds) {
  const tokens = text.split(/\s+/).filter(Boolean);
  const timed = [];
  let b = 0;
  for (const raw of tokens) {
    const target = normWord(raw);
    if (!target || b >= bounds.length) {
      if (timed.length) timed.at(-1).raw += raw; // token tanda baca saja, misalnya "…"
      continue;
    }
    const start = bounds[b].start;
    let acc = '';
    let end = bounds[b].end;
    while (b < bounds.length && acc.length < target.length) {
      acc += normWord(bounds[b].text);
      end = bounds[b].end;
      b++;
    }
    timed.push({ raw, start, end });
  }
  const al = { characters: [], character_start_times_seconds: [], character_end_times_seconds: [] };
  for (const [i, w] of timed.entries()) {
    const chars = [...w.raw];
    const step = (w.end - w.start) / chars.length;
    chars.forEach((c, k) => {
      al.characters.push(c);
      al.character_start_times_seconds.push(w.start + k * step);
      al.character_end_times_seconds.push(w.start + (k + 1) * step);
    });
    if (i < timed.length - 1) {
      al.characters.push(' ');
      al.character_start_times_seconds.push(w.end);
      al.character_end_times_seconds.push(w.end);
    }
  }
  return al;
}

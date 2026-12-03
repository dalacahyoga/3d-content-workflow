import { TTS } from '../config.mjs';

const BASE = 'https://api.elevenlabs.io/v1';

/**
 * Semua kunci ElevenLabs dari pipeline/.env, urut: ELEVENLABS_API_KEY, ELEVENLABS_API_KEY_2, _3, …
 * Kunci pertama dipakai dulu; kalau ditolak karena kuota/akses, otomatis pindah ke kunci berikutnya.
 */
export function elevenKeys() {
  const keys = [];
  if (process.env.ELEVENLABS_API_KEY) keys.push(process.env.ELEVENLABS_API_KEY);
  for (let n = 2; n <= 9; n++) if (process.env[`ELEVENLABS_API_KEY_${n}`]) keys.push(process.env[`ELEVENLABS_API_KEY_${n}`]);
  return [...new Set(keys)];
}

const label = (i) => (i === 0 ? 'ELEVENLABS_API_KEY' : `ELEVENLABS_API_KEY_${i + 1}`);

/**
 * fetch ke ElevenLabs dengan rotasi kunci. `init.headers` tanpa xi-api-key (ditambahkan di sini).
 * Respons 401/402/403 (kuota habis, kunci salah) → coba kunci berikutnya; respons lain dikembalikan apa adanya.
 */
export async function elevenFetch(url, init = {}) {
  const keys = elevenKeys();
  if (!keys.length) throw new Error('ELEVENLABS_API_KEY belum di-set. Isi di pipeline/.env (lihat .env.example).');
  let last;
  for (let i = 0; i < keys.length; i++) {
    const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), 'xi-api-key': keys[i] } });
    if (![401, 402, 403].includes(res.status)) return res;
    last = res;
    if (i < keys.length - 1) {
      const why = (await res.clone().text()).slice(0, 120);
      console.log(`⚠ ${label(i)} ditolak (${res.status}: ${why}) → pakai ${label(i + 1)}…`);
    }
  }
  return last;
}

async function check(res, what) {
  if (!res.ok) throw new Error(`ElevenLabs ${what} ${res.status}: ${await res.text()}`);
  return res;
}

const json = { 'Content-Type': 'application/json' };

export async function listVoices() {
  const res = await check(await elevenFetch(`${BASE}/voices`), 'list voices');
  return (await res.json()).voices;
}

/** TTS + timing per karakter (dipakai untuk subtitle & posisi SFX). */
export async function ttsWithTimestamps({ voiceId, text, previousText, nextText }) {
  const body = { text, model_id: TTS.model, voice_settings: TTS.voiceSettings };
  if (previousText) body.previous_text = previousText;
  if (nextText) body.next_text = nextText;
  const res = await check(
    await elevenFetch(`${BASE}/text-to-speech/${voiceId}/with-timestamps?output_format=${TTS.outputFormat}`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify(body),
    }),
    'TTS',
  );
  const j = await res.json();
  return { audio: Buffer.from(j.audio_base64, 'base64'), alignment: j.alignment };
}

export async function soundEffect({ text, durationSeconds }) {
  const res = await check(
    await elevenFetch(`${BASE}/sound-generation`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ text, duration_seconds: durationSeconds, prompt_influence: 0.6 }),
    }),
    'sound effect',
  );
  return Buffer.from(await res.arrayBuffer());
}

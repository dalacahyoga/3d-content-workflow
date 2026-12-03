// Konfigurasi TTS (ElevenLabs) & perakitan video.

export const TTS = {
  model: 'eleven_multilingual_v2',
  outputFormat: 'mp3_44100_128',
  voiceSettings: { stability: 0.45, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true, speed: 1.05 },
};

export const ASSEMBLY = {
  width: 1080,
  height: 1920,
  fps: 30,
  segmentGap: 0.18, // jeda antar kalimat (detik)
  tailHold: 0.8, // tahan frame terakhir (detik)
  maxStretch: 1.5, // jaga-jaga: klip yang lebih pendek dari shot diperlambat maks 1.5x
  // SFX natural (storyboard.sfxMix = "natural"): tiap file SFX disetel ke `target` LUFS (narasi ±-20 LUFS, jadi ±10 dB
  // di bawah suara narator) lalu dikali `volume` di storyboard (1 = level natural). Puncak dibatasi `maxPeak` dBFS
  // supaya bunyi tajam (klik, ding) tidak "nyeplak".
  sfxMix: { target: -30, maxPeak: -14 },
  // Gaya teks default (netral, ganti sesuai identitas channel-mu). Font di assets/fonts (relatif ke root project).
  fonts: { Subtitle: 'assets/fonts/Poppins-SemiBold.ttf', Label: 'assets/fonts/Poppins-Bold.ttf' },
  // case: 'none' | 'lower' | 'upper'. stroke = garis tepi (null = tanpa).
  subtitle: { font: 'Subtitle', case: 'none', maxWords: 3, maxChars: 22, y: 0.72, fontSize: 72, color: '#FFFFFF', stroke: '#000000', strokeWidth: 0.08, shadow: null },
  // Label = teks penegas di atas layar (angka/nama bagian), muncul dengan animasi "pop".
  // Gaya stiker juga didukung text.mjs: tambahkan `box: { color, padX, height, radius, rotate }`.
  overlay: {
    font: 'Label', case: 'none', y: 0.2, fontSize: 72, color: '#FFFFFF', stroke: '#000000', strokeWidth: 0.1,
    shadow: null,
    // skala per frame saat muncul (30 fps)
    pop: [0.7, 0.9, 1.04, 1.0],
  },
};

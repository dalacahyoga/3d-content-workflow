// Menyajikan file lokal dengan dukungan Range (agar video/audio bisa di-seek) dan aman saat request dibatalkan.
import fs from 'node:fs';
import path from 'node:path';

const TYPES: Record<string, string> = {
  '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.srt': 'text/plain; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json',
};

function stream(file: string, start: number, end: number) {
  const rs = fs.createReadStream(file, { start, end });
  return new ReadableStream<Uint8Array>({
    start(c) {
      rs.on('data', (chunk) => {
        try {
          c.enqueue(new Uint8Array(chunk as Buffer));
        } catch {
          rs.destroy();
        }
      });
      rs.on('end', () => {
        try {
          c.close();
        } catch {}
      });
      rs.on('error', (e) => {
        try {
          c.error(e);
        } catch {}
      });
    },
    cancel() {
      rs.destroy();
    },
  });
}

/** Sajikan `parts` di bawah folder `base`. Menolak path di luar base. */
export function serveFile(req: Request, base: string, parts: string[]) {
  const file = path.resolve(base, ...parts);
  if (!file.startsWith(base + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response('Not found', { status: 404 });
  const size = fs.statSync(file).size;
  const headers: Record<string, string> = { 'Content-Type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  const range = req.headers.get('range');
  if (range) {
    const m = range.match(/bytes=(\d*)-(\d*)/);
    const start = m?.[1] ? parseInt(m[1], 10) : 0;
    const end = m?.[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
    return new Response(stream(file, start, end), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) } });
  }
  return new Response(stream(file, 0, size - 1), { headers: { ...headers, 'Content-Length': String(size) } });
}

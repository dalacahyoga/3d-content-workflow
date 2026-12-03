// Dokumentasi project (folder docs/) ditampilkan di dashboard. ?path=konten/panduan.md
import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';
import { ROOT } from '@/lib/store';

const DOCS = path.join(ROOT, 'docs');

function walk(dir: string, rel = ''): string[] {
  return fs.readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    const r = rel ? `${rel}/${f}` : f;
    return fs.statSync(p).isDirectory() ? walk(p, r) : f.endsWith('.md') ? [r] : [];
  });
}

export async function GET(req: Request) {
  const want = new URL(req.url).searchParams.get('path') || 'README.md';
  const file = path.resolve(DOCS, want);
  const files = walk(DOCS).sort((a, b) => (a === 'README.md' ? -1 : b === 'README.md' ? 1 : a.localeCompare(b)));
  if (!file.startsWith(DOCS + path.sep) || !fs.existsSync(file)) return Response.json({ files, error: 'Dokumen tidak ditemukan' }, { status: 404 });
  const md = fs.readFileSync(file, 'utf8');
  const title = md.match(/^#\s+(.+)$/m)?.[1] ?? want;
  // Link antar dokumen (.md) diubah jadi link di dashboard.
  const dir = path.dirname(want);
  const html = (await marked.parse(md)).replace(/href="([^"#:]+\.md)(#[^"]*)?"/g, (_m, href: string) => {
    const target = path.normalize(path.join(dir, href));
    return target.startsWith('..') ? `href="#" title="${href}"` : `href="/docs?path=${encodeURIComponent(target)}"`;
  });
  return Response.json({ files, path: want, title, html });
}

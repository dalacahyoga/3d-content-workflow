// Halaman video. Komponen klien dibungkus Suspense (syarat Next.js 16 dengan cacheComponents).
import { Suspense } from 'react';
import VideoClient from './VideoClient';

export default function VideoPage() {
  return (
    <Suspense fallback={<p className="text-muted">Memuat halaman…</p>}>
      <VideoClient />
    </Suspense>
  );
}

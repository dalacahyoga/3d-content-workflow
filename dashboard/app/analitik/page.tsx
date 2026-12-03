'use client';
import { ChartColumn } from 'lucide-react';
import { EmptyState, PageHeader } from '@/components/ui';

export default function Analitik() {
  return (
    <div>
      <PageHeader icon={ChartColumn} title="Analitik" />
      <EmptyState icon={ChartColumn} title="Segera hadir: Fase 3">
        Views, retensi penonton, dan CTR per video dari YouTube, plus hook mana yang paling ditonton, sebagai masukan untuk agent ide & script. Butuh koneksi YouTube API.
      </EmptyState>
    </div>
  );
}

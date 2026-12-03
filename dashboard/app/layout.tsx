import type { Metadata } from 'next';
import { IBM_Plex_Mono, Space_Grotesk } from 'next/font/google';
import { Suspense } from 'react';
import Shell from '@/components/Shell';
import { themeInitScript } from '@/components/ThemeToggle';
import './globals.css';

const sans = Space_Grotesk({ variable: '--font-ui', subsets: ['latin'], display: 'swap' });
const mono = IBM_Plex_Mono({ variable: '--font-code', subsets: ['latin'], weight: ['400', '500', '600'], display: 'swap' });

export const metadata: Metadata = {
  title: 'Media Workflow',
  description: 'Dashboard produksi video',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    // suppressHydrationWarning: kelas .dark dipasang skrip sebelum React hidrasi.
    <html lang="id" className={`${sans.variable} ${mono.variable} antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="font-sans">
        <Suspense>
          <Shell>{children}</Shell>
        </Suspense>
      </body>
    </html>
  );
}

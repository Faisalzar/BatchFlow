import localFont from 'next/font/local';
import './home-ostrel.css';
import { HomeOstrelClient } from '@/components/home/HomeOstrelClient';

const interTight = localFont({
  src: [
    { path: './fonts/inter-tight-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: './fonts/inter-tight-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: './fonts/inter-tight-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: './fonts/inter-tight-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-inter-tight',
  display: 'swap',
});

const instrumentSerif = localFont({
  src: [
    { path: './fonts/instrument-serif-latin-400-italic.woff2', weight: '400', style: 'italic' },
  ],
  variable: '--font-instrument-italic',
  display: 'swap',
});

export default function HomePage() {
  return (
    <div className={`${interTight.variable} ${instrumentSerif.variable}`}>
      <HomeOstrelClient />
    </div>
  );
}

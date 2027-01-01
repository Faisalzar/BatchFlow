import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { Toaster } from 'sonner';
import { GlobalErrorReporter } from '@/components/providers/GlobalErrorReporter';
import { ThemeProvider } from '@/components/providers/ThemeProvider';
import { DataProvider } from '@/lib/data-provider';
import './globals.css';

const poppins = localFont({
  src: [
    { path: './fonts/poppins-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: './fonts/poppins-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: './fonts/poppins-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: './fonts/poppins-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-poppins',
  display: 'swap',
});

const jetbrainsMono = localFont({
  src: [
    { path: './fonts/jetbrains-mono-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: './fonts/jetbrains-mono-latin-600-normal.woff2', weight: '600', style: 'normal' },
  ],
  variable: '--font-mono',
  display: 'swap',
});

const anton = localFont({
  src: [{ path: './fonts/anton-latin-400-normal.woff2', weight: '400', style: 'normal' }],
  variable: '--font-anton',
  display: 'swap',
});

const caveatHand = localFont({
  src: [
    { path: './fonts/caveat-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: './fonts/caveat-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-handwriting',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://batchflow-app.vercel.app'),
  title: 'BatchFlow — Multi-Tenant Tuition & Coaching Management SaaS',
  description:
    'Built for modern Indian tutors & coaching institutes — KG to 10th, 11th–12th Jr. College, JEE/NEET, College & Skill Academies. Zero-fee UPI & Cash ledger, attendance, homework, PDFs & WhatsApp alerts.',
  manifest: '/manifest.json',
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
  openGraph: {
    title: 'BatchFlow — Less paperwork. More teaching.',
    description:
      'Complete multi-tenant management platform for Indian coaching classes — smart attendance, zero-fee UPI & Cash fees, sibling switcher & 1-tap WhatsApp updates.',
    type: 'website',
    siteName: 'BatchFlow',
    locale: 'en_IN',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'BatchFlow — Tuition & Coaching Management OS',
    description:
      '20s QR attendance, zero-commission UPI & cash fee ledger, and isolated Tutor, Parent & Student portals.',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'BatchFlow',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#BE123C',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${poppins.variable} ${jetbrainsMono.variable} ${anton.variable} ${caveatHand.variable}`}
    >
      <body
        suppressHydrationWarning
        className={`${poppins.variable} ${jetbrainsMono.variable} ${anton.variable} ${caveatHand.variable} font-sans antialiased min-h-screen bg-[#EBE3E2] text-[#1B0D11] dark:bg-[#0E0307] dark:text-[#FDF2F4]`}
      >
        <ThemeProvider>
          <DataProvider>
            <GlobalErrorReporter />
            {children}
            <Toaster richColors position="top-center" closeButton />
          </DataProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

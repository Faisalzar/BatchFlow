import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Poppins } from 'next/font/google';
import { Toaster } from 'sonner';
import { ThemeProvider } from '@/components/providers/ThemeProvider';
import { DataProvider } from '@/lib/data-provider';
import './globals.css';

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-poppins',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '600'],
  variable: '--font-mono',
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
    images: ['/icon.svg'],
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
  themeColor: '#4F46E5',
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
      className={`${poppins.variable} ${jetbrainsMono.variable}`}
    >
      <body
        className={`${poppins.variable} ${jetbrainsMono.variable} font-sans antialiased min-h-screen bg-[#F8F9FC] text-[#0F172A] dark:bg-[#09090B] dark:text-slate-50`}
      >
        <ThemeProvider>
          <DataProvider>
            {children}
            <Toaster richColors position="top-center" closeButton />
          </DataProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

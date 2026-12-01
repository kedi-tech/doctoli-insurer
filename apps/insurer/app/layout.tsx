import type { Metadata } from 'next';
import { Geist_Mono, Inter } from 'next/font/google';

import { AppShell } from '@/components/app-shell';
import { AuthGate } from '@/components/sign-in';
import { Toaster } from '@doctoli/console-ui/sonner';
import { SessionProvider } from '@/lib/session';
import { StoreProvider } from '@/lib/store';

import './globals.css';

const inter = Inter({ variable: '--font-inter', subsets: ['latin', 'latin-ext'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'DÔCTÔLI — Portail assureur',
  description:
    'Consommations par entreprise et par assuré, alertes de fraude, validation et règlement des réclamations du réseau de soins.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="fr" className={`${inter.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="bg-background min-h-full">
        {/* The store mounts inside the gate: no member or claim is loaded
            before there is a staff member to be accountable for reading it. */}
        <SessionProvider>
          <AuthGate>
            <StoreProvider>
              <AppShell>{children}</AppShell>
            </StoreProvider>
          </AuthGate>
          <Toaster />
        </SessionProvider>
      </body>
    </html>
  );
}

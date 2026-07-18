import type { Metadata } from 'next';
import { Cormorant_Garamond, Lora } from 'next/font/google';
import '@/styles/globals.css';

// Heading face: Cormorant Garamond, weight 400 at display sizes — never bold.
// The system loads no italic face and never synthesizes one.
const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['400', '500'],
  style: ['normal'],
  variable: '--font-cormorant',
  display: 'swap',
});

const lora = Lora({
  subsets: ['latin'],
  weight: ['400', '500'],
  style: ['normal'],
  variable: '--font-lora',
  display: 'swap',
});

export const metadata: Metadata = {
  title: "L'Essence Pilates — Reformer Pilates in Northcote",
  description:
    'Reformer Pilates in Northcote. 50-minute classes, 12 reformers, 3 instructors. Intro offer: 3 classes for $45.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${cormorant.variable} ${lora.variable}`}>
      <body>{children}</body>
    </html>
  );
}

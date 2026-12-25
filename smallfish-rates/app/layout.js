import './globals.css';
import '@/taillight/taillight.css'; // after Tailwind, so that the design system has the last word
import './rates.css';
import { EMBED_SCRIPT } from '@/taillight/embed.js';
import { TL } from '@/taillight/tokens.js';

export const metadata = {
  title: 'Rates regime | small fish macro',
  description: 'US rates: futures path, fair value of inflation, yield curve, curve and liquidity regimes.',
};

export const viewport = { themeColor: TL.page };

export default function RootLayout({ children }) {
  // the script adds a class to <html> before React wakes up
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: EMBED_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

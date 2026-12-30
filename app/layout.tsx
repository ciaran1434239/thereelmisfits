// app/layout.tsx
import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import localFont from "next/font/local";
import { Providers } from "@/components/layout/providers";
import { AppShell } from "@/components/layout/app-shell";
import "./globals.css";

// Keep the existing typefaces local so development and production builds
// do not need a connection to Google Fonts.
const bebasNeue = localFont({
  src: "./fonts/bebas-neue-latin.woff2",
  weight: "400",
  variable: "--font-display",
  display: "swap",
});
const bitter = localFont({
  src: "./fonts/bitter-latin.woff2",
  weight: "100 900",
  variable: "--font-editorial",
  display: "swap",
});
const headline = localFont({
  src: [
    {
      path: "./fonts/source-serif-4-latin.woff2",
      weight: "200 900",
      style: "normal",
    },
    {
      path: "./fonts/source-serif-4-italic-latin.woff2",
      weight: "200 900",
      style: "italic",
    },
  ],
  variable: "--font-headline",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "The Reel Misfits — YouTube film criticism, aggregated",
    template: "%s · The Reel Misfits",
  },
  description:
    "Honest film scores from the YouTube critics you actually trust. Not invited. Never stopped us.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable} ${bebasNeue.variable} ${bitter.variable} ${headline.variable}`}
      suppressHydrationWarning
    >
      <body className="antialiased bg-bg text-ink">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}

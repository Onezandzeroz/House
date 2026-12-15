import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Geist, Geist_Mono, Cormorant_Garamond } from "next/font/google";
import da from "../../messages/da.json";
import en from "../../messages/en.json";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { Providers } from "@/components/providers/providers";
import { LOCALE_COOKIE, localeFromCookie, type Locale } from "@/i18n/config";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const cormorant = Cormorant_Garamond({
  variable: "--font-serif",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: "House — Family Reserve",
  description:
    "House is a private bankroll operating system for one family. " +
    "Semi-automatic by design. Regime-aware allocation, dry-powder discipline, " +
    "policy-gated execution. The AI is a later service — it never sits on the keys.",
  keywords: [
    "House",
    "bankroll",
    "family reserve",
    "crypto",
    "policy engine",
    "non-custody",
    "intent schema",
  ],
  authors: [{ name: "House" }],
  robots: { index: false, follow: false },
};

/** Every language's texts. Danish is the pattern the others follow. */
const messages: Record<Locale, typeof da> = { da, en };

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The language comes from the cookie so the texts and `lang` are right
  // on the first paint. Reading it makes every page render on request
  // instead of ahead of time — House is one page behind a login, so
  // nothing is lost by that.
  const store = await cookies();
  const locale = localeFromCookie(store.get(LOCALE_COOKIE)?.value);

  // No theme class here on purpose: next-themes (see Providers) adds
  // `dark` to <html> before the first paint, from the stored choice or
  // the system setting. `suppressHydrationWarning` covers that change.
  return (
    <html lang={locale} suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${cormorant.variable} antialiased bg-background text-foreground`}
      >
        <Providers locale={locale} messages={messages[locale]}>
          {children}
          <Toaster />
        </Providers>
      </body>
    </html>
  );
}

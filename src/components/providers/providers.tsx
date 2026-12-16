"use client";

import * as React from "react";
import { SessionProvider } from "next-auth/react";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { ThemeProvider } from "next-themes";

import type { Locale } from "@/i18n/config";

/**
 * NextAuth SessionProvider wrapper (Task 42-45).
 *
 * `SessionProvider` is a Client Component — it reads the JWT cookie via
 * `useEffect` + `fetch`, which is not allowed in a Server Component. The
 * root layout (`src/app/layout.tsx`) must stay a Server Component (it
 * owns fonts and metadata which are Server-only), so we wrap
 * `SessionProvider` in this small Client Component and import THAT from
 * the layout instead.
 *
 * Children pass through unchanged — the layout still owns the page tree,
 * this just adds the React Context that `useSession()` reads from.
 *
 * ThemeProvider (next-themes) sits next to it: it keeps the chosen theme
 * in the browser, follows the system setting until a choice is made, and
 * puts `class="dark"` on <html> when dark is active. Every colour in
 * `globals.css` switches on that class.
 *
 * NextIntlClientProvider hands the language and its texts to
 * `useTranslations()` everywhere below. Both come from the root layout,
 * which reads the language from the cookie (see src/i18n/config.ts).
 */

export interface ProvidersProps {
  children: React.ReactNode;
  /** The language the layout chose for this visitor. */
  locale: Locale;
  /** That language's texts. */
  messages: Messages;
}

export function Providers({ children, locale, messages }: ProvidersProps) {
  return (
    <SessionProvider>
      <ThemeProvider
        attribute="class"
        defaultTheme="system"
        enableSystem
        disableTransitionOnChange
      >
        {/* `timeZone` is for next-intl's own date formatting, which the
            texts do not use (dates are written by src/lib/format.ts).
            Without one it warns on the server in development, because
            its formatting could differ between server and browser. UTC
            is the zone the book keeps its times in. */}
        <NextIntlClientProvider
          locale={locale}
          messages={messages}
          timeZone="UTC"
        >
          {children}
        </NextIntlClientProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}

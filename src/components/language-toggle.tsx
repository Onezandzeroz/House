"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Languages } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { isLocale, localeCookie, locales, type Locale } from "@/i18n/config";

/**
 * LanguageToggle — Dansk / English, in one small menu.
 *
 * It sits next to the theme switch, in the same three places: the
 * dashboard header, the onboarding wizard and the sign-in card. The
 * choice is written to the cookie the root layout reads, and the page is
 * fetched again from the server — so every text changes at once, while
 * whatever the visitor had typed stays as it is.
 *
 * Each language is named in itself ("Dansk", "English"), so someone who
 * arrived in the wrong one can still find their own.
 */

/** What the button shows: the language's own two letters. */
const SHORT: Record<Locale, string> = { da: "DA", en: "EN" };

export function LanguageToggle({ className }: { className?: string }) {
  const t = useTranslations("language");
  const locale = useLocale();
  const router = useRouter();

  const choose = (next: string) => {
    if (!isLocale(next) || next === locale) return;
    document.cookie = localeCookie(next);
    router.refresh();
  };

  const name = `${t("label")}: ${t(locale)}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn("gap-1.5 px-2", className)}
          aria-label={name}
          title={name}
        >
          <Languages className="size-4" aria-hidden />
          <span className="font-mono text-xs uppercase tracking-[0.15em]">
            {SHORT[locale]}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="text-xs text-muted-foreground">
          {t("label")}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup value={locale} onValueChange={choose}>
          {locales.map((code) => (
            <DropdownMenuRadioItem key={code} value={code}>
              {t(code)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

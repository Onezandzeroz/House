"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";
import { Monitor, Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * ThemeToggle — Light / Dark / System, in one small menu.
 *
 * `next-themes` stores the choice in the browser and applies it before
 * the page is painted, so nothing flashes. "System" follows the
 * computer's own setting. The choice is the same on every screen; this
 * component is placed in the header, the onboarding wizard and the
 * sign-in card.
 *
 * The names of the three choices are texts like any other (the "theme"
 * group in messages/); `label` is the key to look them up by.
 *
 * Until the component has mounted, `theme` is undefined (the server
 * does not know the stored choice). The System icon is shown then, so
 * the server and the browser render the same markup.
 */

const OPTIONS = [
  { value: "light", label: "light", Icon: Sun },
  { value: "dark", label: "dark", Icon: Moon },
  { value: "system", label: "system", Icon: Monitor },
] as const;

type ThemeValue = (typeof OPTIONS)[number]["value"];

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const t = useTranslations("theme");

  const current = OPTIONS.find((option) => option.value === theme);
  const CurrentIcon = current?.Icon ?? Monitor;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={className}
          aria-label={t("label")}
          title={t("label")}
        >
          <CurrentIcon className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={theme ?? "system"}
          onValueChange={(value) => setTheme(value as ThemeValue)}
        >
          {OPTIONS.map(({ value, label, Icon }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              <Icon className="size-4" aria-hidden />
              {t(label)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

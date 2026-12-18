"use client";

import { ToggleGroup, ToggleGroupItem } from "@shoebox/ui/components/toggle-group";
import { useState } from "react";

type Theme = "system" | "light" | "dark";

/** Lets the Design system page be checked in light and dark. */
export function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>("system");
  function choose(value: string) {
    if (!value) return;
    const next = value as Theme;
    setTheme(next);
    if (next === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", next);
  }
  return (
    <ToggleGroup type="single" variant="outline" size="sm" value={theme} onValueChange={choose}>
      <ToggleGroupItem value="system">System</ToggleGroupItem>
      <ToggleGroupItem value="light">Light</ToggleGroupItem>
      <ToggleGroupItem value="dark">Dark</ToggleGroupItem>
    </ToggleGroup>
  );
}

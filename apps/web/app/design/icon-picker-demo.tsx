"use client";

import { useState } from "react";
import { IconPicker } from "@shoebox/ui/shoebox/icon-picker";

/** The category icon picker (spec 4.2), with a made-up Recent row. */
export function IconPickerDemo() {
  const [icon, setIcon] = useState("croissant");
  return (
    <div className="flex max-w-md flex-col gap-space-2">
      <IconPicker value={icon} onChange={setIcon} recent={["croissant", "server", "plane"]} />
      <p className="type-small text-ink-3">Picked: {icon}</p>
    </div>
  );
}

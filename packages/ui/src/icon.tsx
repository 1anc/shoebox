import type { LucideIcon, LucideProps } from "lucide-react";
import { cn } from "./lib/utils";

/** The five icon sizes from tokens.css. Never size an icon by hand. */
export type IconSize = "xs" | "sm" | "md" | "lg" | "xl";

const sizeClass: Record<IconSize, string> = {
  xs: "size-icon-xs", // 12px, inside tags
  sm: "size-icon-sm", // 14px, grey meta lines and status labels
  md: "size-icon-md", // 16px, default
  lg: "size-icon-lg", // 20px, top bar, tab bar, floating button
  xl: "size-icon-xl", // 40px, empty states and big covers
};

type IconProps = Omit<LucideProps, "size" | "strokeWidth"> & {
  icon: LucideIcon;
  size?: IconSize;
  /** 1.25px line for 12px icons beside 12px text (category labels). */
  thin?: boolean;
  /** Text for screen readers. Leave out when the icon sits next to text. */
  label?: string;
};

/** A Lucide icon at one of the token sizes, with the token line thickness. */
export function Icon({ icon: Glyph, size = "md", thin, label, className, ...rest }: IconProps) {
  return (
    <Glyph
      className={cn(sizeClass[size], "shrink-0", thin && "icon-thin", className)}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
      {...rest}
    />
  );
}

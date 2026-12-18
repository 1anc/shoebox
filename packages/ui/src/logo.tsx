import { useId } from "react";

/* The Shoebox logo (design-decisions.md, Logo, 2026-12-14): a box lid over a
   bookmark, where the lid and box overlap in a third colour. Colours come from
   the --logo-* tokens. The master files, all four colour sets, are in
   design/logo/; apps/web/app/icon.svg is the favicon. */

const BOX =
  "M22 37.58Q22 31.58 28 31.58L72 31.58Q78 31.58 78 37.58L78 76.58Q78 82.58 72.71 79.75L50 67.58L27.29 79.75Q22 82.58 22 76.58Z";
const LID =
  "M13.47 30.98Q12.84 25.02 18.81 24.39L78.48 18.12Q84.44 17.49 85.07 23.46L86.53 37.38Q87.16 43.35 81.19 43.97L21.52 50.25Q15.56 50.87 14.93 44.91Z";

/** Pass `decorative` when the name "Shoebox" is already written next to it. */
export function Logo({
  className,
  decorative = false,
}: {
  className?: string;
  decorative?: boolean;
}) {
  const clip = useId();
  const a11y = decorative ? { "aria-hidden": true } : { role: "img", "aria-label": "Shoebox" };
  return (
    <svg className={className} viewBox="0 0 100 100" {...a11y}>
      <defs>
        <clipPath id={clip}>
          <path d={BOX} />
        </clipPath>
      </defs>
      <rect width="100" height="100" rx="22" fill="var(--logo-tile)" />
      <path d={BOX} fill="var(--logo-box)" />
      <path d={LID} fill="var(--logo-lid)" />
      <path d={LID} fill="var(--logo-overlap)" clipPath={`url(#${clip})`} />
    </svg>
  );
}

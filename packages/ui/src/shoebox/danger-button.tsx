import type { ComponentProps } from "react";
import { Button } from "../components/button";
import { DialogFooter } from "../components/dialog";
import { cn } from "../lib/utils";

type DangerButtonProps = Omit<ComponentProps<typeof Button>, "variant"> & {
  /**
   * True only for the last "can't be undone" button in a confirm dialog,
   * such as "Empty Trash" or "Delete forever". It is solid red.
   * Everywhere else, leave it off: the button is outlined with red text.
   */
  final?: boolean;
};

/**
 * A button that removes or ends something (design-decisions.md, 2026-12-14,
 * option D). Everyday risky buttons, like Empty Trash in a top bar or Sign out
 * in Settings, look like a normal outlined button with red text. Solid red is
 * kept for the final confirm, so it stands out as the one step you can't undo.
 * Use this instead of shadcn's `variant="destructive"` directly.
 *
 * It always sits apart from positive buttons such as Open or Done
 * (design decision 2026-12-19, 010-general-look-and-feel): on a screen, red on
 * the left and the positive ones on the right; in a confirm dialog, use
 * `DangerDialogFooter`.
 */
export function DangerButton({ final = false, className, ...rest }: DangerButtonProps) {
  return (
    <Button
      data-danger={final ? "final" : "everyday"}
      variant={final ? "destructive" : "outline"}
      className={cn(
        // Keep the text red on hover (the outline style would turn it green).
        !final && "text-danger hover:text-danger focus-visible:ring-danger/20",
        // shadcn's dark hover goes back to bright red, where white text is hard
        // to read (3.5:1). Go a little darker instead (8:1).
        final && "dark:hover:bg-destructive/50",
        className,
      )}
      {...rest}
    />
  );
}

/**
 * The footer of a dialog that asks before removing something (option C,
 * design decision 2026-12-19). Put Cancel first and the red `DangerButton`
 * second: Cancel sits at the left edge and the red button at the right edge,
 * with space between, on desktop and phone alike (one row, never stacked).
 */
export function DangerDialogFooter({ className, ...rest }: ComponentProps<typeof DialogFooter>) {
  return (
    <DialogFooter
      data-danger-footer=""
      className={cn("flex-row justify-between sm:justify-between", className)}
      {...rest}
    />
  );
}

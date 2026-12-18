**2026-12-14: The AI colour is a little darker in light mode.** `--ai` in light mode moved from `--amber-600` to `oklch(52% 0.13 60)`.

Why: the accessibility scan found that amber text on white (the AI's "New category" chip) was below the 4.5:1 contrast that small text needs. Dark mode is unchanged.

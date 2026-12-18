**2026-12-14: The app shell is built before saving works, with made-up bookmarks in previews.** The library, sidebar and bookmark panel (#46) are built now with a sample library, behind the first feature switch, `sampleLibrary` (pattern 13, `packages/core/flags`). It is on in previews and on a developer's computer, and always off in live. It is removed when real bookmarks load (#5). Sidebar sections appear only once their features exist (spec 1b).

Also: grey text (`--ink-3`) in light mode moved from shadcn's 55.6% to 52% lightness, because the accessibility scan found grey text on grey surfaces (the sidebar, a selected row) just under the 4.5:1 contrast small text needs.

Why: The owner asked the coordinator to set the order of work, and the coordinator chose the shell next. The sample lets the owner click through the shell on the preview while the data side is built.

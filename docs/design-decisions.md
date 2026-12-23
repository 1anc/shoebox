<!-- Made by scripts/decision-log.mjs from docs/design-decisions/. Don't edit this page: add a file to docs/design-decisions/ instead (see docs/design-decisions/README.md). -->

# Design decisions

Every UI and UX decision the owner has made, grouped by screen, so feedback never has to be given twice. `docs/design-decisions.md` joins them all into one page. That page is made by `scripts/decision-log.mjs` every night (and on demand from the Actions tab), so never edit it by hand.

How to use these files:

- Read `docs/design-decisions.md` before any UI work, in the prototype or the app. Decisions added since last night's page are only in the folders, so also look at the screen's folder.
- Each screen has a folder, such as `090-categories/`. Its `_section.md` holds the heading and the decisions made before 2026-12-18.
- When the owner makes a new decision, add a new file to the screen's folder in the same change, named `YYYY-MM-DD-HHMM-short-name.md` (today's date and the current time in UTC). It holds one dated bullet, written as before, for example `- 2026-12-18 (the owner): …`. Files are added after `_section.md` in name order.
- For a new screen, add a folder named with a number and a short name, such as `200-reminders/`, with a `_section.md` that holds just its heading (`## Reminders`). The number sets where it sits on the page.
- If a decision replaces an older one, mark the old bullet "Replaced (date): see below" and add the new one as a new file. Don't delete old bullets.
- Bigger technical choices go in `docs/decisions/`. Behaviour still goes in `docs/spec.md`.

The clickable prototype lives in `design/prototype/` on `main`. It is a reference for the screens, not app code. What the app does is in `docs/spec.md`.

---

## General look and feel

- 2026-12-13: The app is called **Shoebox** (the owner chose it over Dogear, Bowerbird, Hindsight, Flotsam, Cairn and Magpie). It replaces the working name "Bookmarks" in the sidebar, sign-in screen and Android share menu. A quick web search found no bookmarking app with this name; this was not a trademark check. The logo is not decided yet, so the prototype keeps the bookmark icon for now. (Logo decided 2026-12-14: see Logo below.)
- 2026-12-13: Use shadcn/ui (Radix underneath) with its default "neutral" theme: white background, near-black primary, Geist font. (Font replaced 2026-12-13: Hanken Grotesk and Literata, see Typography.) Theme only through the central tokens file. Never edit the copied shadcn component files.
- Replaced (2026-12-14): see below. 2026-12-13: Accent colour is final: near-black, shadcn's neutral default (the owner chose it after comparing slate blue and indigo on real screens). No brand colour. The colour swatches on the Design system page stay only for trying things out.
- 2026-12-14: The accent colour is the **deep green of the logo's lid** (the owner chose it over keeping near-black, and over violet, after seeing all three on the prototype's library and bookmark screens, light and dark). It shows on the main button, selected tabs and rows, and the phone's floating button. Light mode: dark green with white text. Dark mode: a lighter green with near-black text, so text on it stays easy to read. Red stays for warnings and delete, so the tomato red of the logo is not used as the accent.
- 2026-12-13: Fixed: a coloured accent's light fill (selected tab, selected row) is now mixed in sRGB, so it stays a light tint of the accent instead of turning beige.
- 2026-12-13: All colours, sizes and spacing come from `tokens.css`. No one-off styling.
- 2026-12-13: Dense UI. Smaller spacing, rows and controls than the defaults, but touch targets stay at least 48dp (invisible padding).
- 2026-12-13: No heavy rounding (shadcn's 10px radius, 8px on buttons and inputs).
- 2026-12-13: Fields must stand out from the page (outlined, with a light shadow). No low-contrast fields, such as a search bar that blends into the background.
- 2026-12-13: No warm beige "AI-app" backgrounds.
- 2026-12-13: Extra explanations go in (i) info tips, not as sentences on the screen.
- 2026-12-13: Every setting that's hard to understand or remember gets an (i) tip saying what it does and why you'd want it (the owner asked).
- 2026-12-13: foldable Android phone: the cover screen uses the phone layout; unfolded shows the list and the bookmark side by side, like desktop. Folding never loses state (the owner agreed).
- 2026-12-13: Never show the same information twice close together.
- 2026-12-13: Top bars show only commonly used actions. Everything else goes in a ⋯ dropdown under its button (not a bottom sheet).
- 2026-12-13: Navigation: the whole nav item or tab is highlighted when selected, not just its icon.
- 2026-12-13: The owner likes simplifications, but wants suggestions listed first and picks which to do.
- 2026-12-13: The UI never shows the owner's name ("the owner").
- Open (suggested 2026-12-13, not picked yet, don't apply unasked): cap content width on desktop; move remaining on-screen sentences (Review banner, Rediscover swipe hint, Settings helper lines) into (i) tips; one neutral grey thumbnail tile instead of coloured tints.
- 2026-12-13: Icons come in five sizes only, set in `tokens.css`: 12px inside tags, 14px in grey meta lines and status labels, 16px default (buttons, menus, chips, sidebar, lists), 20px in the top bar, phone tab bar and floating button, 40px in empty states and big covers. Never set an icon size by hand.
- 2026-12-13: Every icon has the same thin line (1.5px), whatever its size. (Exception 2026-12-13: 12px icons in category labels use 1.25px, see Library list.)
- 2026-12-13: An icon next to text always has the same colour as that text (for example the category icon in list rows, sidebar icons, menu icons, AI notes). Icons that stand alone, such as empty-state pictures and trailing chevrons, keep their own colour.
- 2026-12-13: In every tab bar, the selected tab's underline sits directly on the grey line under the tabs (not above it). Set once in the shared tab component.
- Replaced (2026-12-13): see below. Every segmented control (Insights range, Categories sort, Settings, Review, Text size) has equal-width segments. This is set once in the shared component, not per screen, so new screens get it automatically.
- 2026-12-13: Segmented controls use flex widths everywhere (the owner chose this over equal widths): each segment fits its label with the same padding on both sides, and the control is only as wide as its segments. Set once in the shared component; no per-screen overrides.
- 2026-12-13: Icons line up with their text. In a one-line row the icon is centred on the text. Next to text that can wrap (a settings row with a helper line, an AI note), the icon sits centred on the first line, and the control on the right stays centred on the row. Small text uses whole-pixel line heights so icons centre exactly. (Checked by measuring every icon on every screen.)
- 2026-12-13: Empty states use our own line drawings, not an outside illustration library (the owner chose "just do custom drawings"). Libraries checked and not chosen: unDraw, Open Peeps, Storyset, ManyPixels, Open Doodles, DrawKit, Humaaans, IRA Design. They look generic, are mostly colourful people, and some licences stop redistribution, AI training or use inside an app, or need a credit. The drawings use the icons' 1.5px round grey line, a quiet grey fill and one muted accent (slate blue, `--series-1`). They are 120 × 96, and their colours and size are tokens in `tokens.css` (`--ill-*`). There are five scenes, in `illustrations.js`: empty Inbox, no search results, Review all done, Trash empty and offline. Use them through `U.empty({ ill })`. Other empty states keep the 40px icon. The Design system page shows all five.
- 2026-12-14: Danger buttons (the owner chose option D of four, after comparing light and dark). Everyday risky buttons, such as Empty Trash in a top bar or Sign out in a settings row, are outlined like a normal button, with red text. Solid red with white text is used only for the final "can't be undone" button in a confirm dialog. The old light red fill read as beige and is gone. Red text with no border, and solid red everywhere, were not chosen. Menu items that delete stay red text. In the app this is the `DangerButton` component (`final` for the solid red confirm), and a lint rule stops anyone using shadcn's solid red button directly (Issue #77).
- 2026-12-13: ✨ means AI and nothing else. Rediscover uses the shuffle icon.
- 2026-12-13: AI tags look like normal tags. A small grey ✨ replaces the # as the only AI hint (no dashed amber border).
- 2026-12-13 (prototype only): the Prototype tour button is not in any top bar. Desktop has it in the sidebar; phone has a small floating button at the bottom left.
- 2026-12-19 (the owner): Red danger buttons (Move to Trash, Delete forever, Empty Trash, Undo an import) always use the `DangerButton` style and sit apart from positive buttons, everywhere. On a screen or popup, the red button is on the left and Open, Done and similar are on the right, with empty space between. In a confirm dialog, which has only Cancel and the red button, Cancel is at the left edge and the red button at the right edge, in one row on desktop and phone alike (option C; in the app, `DangerDialogFooter`). Chosen over keeping Cancel and the red button side by side on the right (the buttons touch) and over red on the left with Cancel on the right (phones, Windows and Macs put the confirm button on the right, so Cancel would get hit by habit). Downsides accepted: in dialogs the red button is on the right, unlike on screens; on a phone the dialog buttons no longer stack; on a wide window the buttons of a row end up far apart. Menus keep the red item last, after a dividing line. The small × on chips and tags and Skip on AI suggestions are not danger buttons. Prompted by the save sheet mock-up, where Move to Trash sat next to Open it and Done.

### Logo (decided 2026-12-14)

- 2026-12-14: The logo is a **box lid over a bookmark**: a bookmark-shaped box with a wider, deeper lid tipped slightly up to the left. Where the lid crosses the box, the two overlap in a third, darker colour, like layers of printing ink ("overprint"). Outer corners are softly rounded; the bookmark's V notch stays a sharp point (the owner picked "6d" after ten rounds of options, Issue #50).
- 2026-12-14: The logo is bold flat colour on a coloured tile, not thin lines. The owner rejected logos drawn in the app's own thin-line icon style (they looked like just another menu icon), and flat blue and yellow on white (too much like a Google app icon).
- 2026-12-14: There are four colour sets. **Tomato on mint** is the default (favicon, sidebar, Android). The others are Coral on violet, Tangerine on teal and Ink on pink. The owner wants to switch between them in Settings later (Issue #78, not built yet). The colours are `--logo-*` tokens in `tokens.css`. The logo is the one place the app uses strong colour. The UI accent is the lid's deep green (see General look and feel).
- 2026-12-14: Master files for all four sets are in `design/logo/` (rounded tile, and square for Android adaptive icons). The favicon is `apps/web/app/icon.svg`. In the app, use the `Logo` component from `@shoebox/ui/logo`. A test keeps all three the same shape and colours.
- 2026-12-14: The desktop sidebar shows the logo before "Shoebox", replacing the placeholder bookmark icon.
- Not chosen (2026-12-14), so they don't come back: thin-line box and bookmark icons; a Literata "s" monogram; the "Keepsake" lifted-lid box; a mascot face (googly eyes, wink, ribbon tongue: The owner liked them but kept the plain shape); pixel art; hand-drawn; badge; words only; soft 3D. Sketch sheets for every round are in the project's shared files under `logo/`.

### Typography (decided 2026-12-13)

- 2026-12-13: Text uses a small set of named text styles ("type roles") from `tokens.css`, and nothing else: display, page, heading, title, body, control, small, section, meta, label and reader. A screen never sets its own font size or line height. A weight token may follow a role to make one piece stronger.
- 2026-12-13: Font sizes are whole pixels only, on shadcn's scale (12, 13, 14, 15, 16, 18, 20, 24, 32). The smallest is 12px.
- 2026-12-13: Body text is 15px on phone and 14px on desktop (denser).
- 2026-12-13: Three font weights only: regular, medium and semibold. No bold.
- 2026-12-13: Section headings look the same everywhere (13px semibold), for example "Browse" in the sidebar and "Account" in Settings.
- 2026-12-13: Counts and other numbers that sit in a column use equal-width digits so they line up. Running text keeps normal digits.
- 2026-12-13: The Reader tab is set for long reading: 17px text with more line spacing and its own reader font (Aa still offers smaller and larger). The Reddit post text in Reader uses the same style.
- 2026-12-13: Big titles get slightly tighter letter spacing; the gap between page title (20px) and item titles (15/14px) is clear.
- Replaced (2026-12-13): see below. The UI should feel hand-made rather than generic. The owner is comparing a different main font (Geist, Instrument Sans, Schibsted Grotesk, Hanken Grotesk, Onest) and an optional second font for titles and the Reader (Newsreader, Literata, Instrument Serif) with a font switcher on the prototype's Design system page. Open: which fonts to keep. Until they pick, Geist stays.
- 2026-12-13: The UI should feel hand-made rather than generic. Fonts: **Hanken Grotesk** for the whole UI, and **Literata** (a serif) for page titles, headings and the Reader tab. Code stays in Geist Mono. The prototype's font switcher stays for now so other fonts can still be compared.
- 2026-12-13 (final): The owner confirmed Hanken Grotesk and Literata as the final fonts. The font switcher is removed from the prototype; the Design system page now just shows the two fonts. Both are free under the SIL Open Font License.
- 2026-12-13: Small motion: the save sheet's tick pops in and draws itself; a Rediscover card shows a "Keep" or "Archive" stamp while it's swiped, and the next card rises in. All motion stays off when the system's "reduce motion" setting is on.

## Saving and creating

- 2026-12-13: One "+ New" button (sidebar on desktop, floating button on phone) replaces separate "Save a link" and "New note". A link becomes a bookmark, text becomes a note, and a link with text becomes a bookmark with the text as its note (same rule as the share sheet).
- 2026-12-13: The save sheet says "Saved to library" and has a "Done" button.
- 2026-12-13: The save sheet has no AI chip. Category suggestions there come only from recent and frequent categories. AI suggestions go to Review.
- 2026-12-13: Saving again never removes categories.
- 2026-12-18 (Claude, for the owner to try; Issue #18): the phone's save sheet, from the top: "Saved to library" (or "Saved as a note") with the title or link under it and × on the right; "Categories" with the shared picker (search, suggested chips = most used, Browse all); "What caught your eye?" (two lines); a full-width Done. It sits at the bottom over the app the owner shared from; tapping above it is the same as Done. After it closes, the short "Saved · Undo" notice shows. Remind me is left out until reminders are built (Phase 5). If the phone isn't connected yet, the sheet still opens and says the save is kept on the phone.
- 2026-12-18 (the owner, after trying build 19): the phone's save sheet layout is kept as it is. (Claude, for the owner to try; spec 2.1, SAVE-4): when the link is already saved, a line under the title says "Already saved · first on (date) · saved (n) times", counting this save; the categories it's in start ticked; its note shows above "Categories" under "Your note", 3 lines with "more"; after the sheet closes, the notice says "Saved again · Undo".
- 2026-12-20: On the phone's save sheet, the "Already saved" line is a link with a › at its end: tapping it keeps the save and opens that bookmark in the Shoebox app (the owner's follow-up #7 to the banner). A link still waiting on the phone to upload shows the same line ending "· waiting to upload", not tappable.

## Library list and thumbnails

- 2026-12-13: Adding many bookmarks to a category (the owner agreed): the bottom selection bar shows the last 3 categories as one-tap chips next to Add to category; Shift-click and Ctrl-click select on desktop; right-click a bookmark › Add to category…. Drag and drop onto the sidebar and the C shortcut come in Phase 6.
- 2026-12-13: Share sends the title and cleaned link (a note's text, or the file), never the note. Settings has a Notifications row to allow them.
- 2026-12-13: The filter chips under the library search are smaller (28px tall, 13px text) and show no counts, because the "16 bookmarks" line already shows the result. The Filters button still shows how many filters are on. 
- 2026-12-13 (later): The filter chips use the quiet style: light grey fill, no border or shadow, grey text, 14px icons. A filter that is on turns dark.
- 2026-12-13: List rows show categories but no tags (for now). Tags show on the bookmark's Details tab. The owner may bring them back if they use tags a lot.
- 2026-12-13: Category labels in list rows use a 12px icon with a slightly thinner line (1.25px), so the icon matches the 12px text and doesn't look heavy.
- 2026-12-13: Prefer simple category icons that stay clear at 12px. The AI should suggest those (Bread uses a croissant, not a wheat ear).
- 2026-12-13: Keep the small thumbnails in the list. They show the page's cover picture; the type icon only appears when there's no picture. On Rediscover, a card with a picture shows it large.
- 2026-12-13: The meta line shows the site's small favicon before the site name, instead of the type icon (the type icon already shows in the thumbnail when there is no picture). Text notes keep the note icon. The prototype uses grey letter squares as stand-ins.
- 2026-12-13: A bookmark with no cover image shows its content-type icon (Reddit, article, PDF, video, image, note), not its category icon. One shared icon map.
- 2026-12-13: Small thumbnails show no site text, because the site is already in the meta line.

## Bookmark page (details view)

- 2026-12-13: On desktop, the bookmark panel on the right of the library has a close (×) button at the left end of its top bar, away from the Star and ⋯ buttons so it is not clicked by accident (the owner asked). Closed, the library list fills the full width until a bookmark is clicked again. The app remembers whether the panel was left open or closed.
- 2026-12-13: Tabs under the top bar: **Page · Reader · Saved copy · Details**.
  - **Page**: the live site shown inside the app. This is the default, for Reddit too.
  - **Reader**: clean text and pictures in the app's own style, with a text-size (Aa) button. For Reddit: our saved post, the full nested comments and "Links mentioned".
  - **Saved copy**: the snapshot, showing the page as it looked when saved. Reddit gets one too.
  - **Details**: title and meta, status banners (needs details, reminder), categories, tags, note, save history.
- 2026-12-13: Reader is its own tab. A switch inside Saved copy was considered and rejected.
- 2026-12-13: A bookmark always opens on Page (for now). A search match inside a Reddit comment opens Reader at that comment.
- 2026-12-13: A small dot on the Details tab means the bookmark has a note.
- 2026-12-15: The Save history sits at the bottom of the Details tab, as in the prototype: one row per save with a device icon, the date and time ("15 Dec, 08:12", with the year for other years) and where it came from ("Phone", "Vivaldi extension", "Web app", "Imported"), the first marked "first save". Open: Claude's call while the owner was asleep, following the prototype; the owner to confirm.
- 2026-12-15 (Claude's choice, the owner can change it): Reader's Aa button opens a small popover with Small · Medium · Large, not a bottom sheet as in the prototype, because it is one control. The size is kept on each device. A thin bar above the text says "From the page as read on <date>".
- 2026-12-15 (Claude's choice): Reader shows the bookmark's own title (which the owner may have edited), then one meta line: site · author · date · N min read. Text sits in a column about 70 characters wide. Pictures load from the site for now.
- 2026-12-15 (Claude's choice): Every link bookmark shows the Reader tab. While the page is being read it says "Getting the Reader text"; a page with no article says "No Reader text for this page" and points to the Page tab.
- 2026-12-13: Text notes have no page, so they show Details only.
- 2026-12-13: If a site doesn't allow being shown inside the web app, Page shows "can't be shown here", with buttons for Saved copy and Open in new tab. The Android app's built-in browser can show any site.
- 2026-12-13: The top bar has Back, Open original, Star and ⋯. "Open saved copy" was removed from the ⋯ menu because it's now a tab.
- 2026-12-18: A favorite's star is a filled (solid) star everywhere, in the list rows as well as the bookmark's top bar, so it reads as "on" (the owner asked; the list showed an outline star).
- 2026-12-13: One meta line, tag pills with the × inside, and "Add a note" collapsed until it's used.
- 2026-12-13: One notes field per bookmark (no separate "why I saved it" field).
- 2026-12-14: If a note was changed on two devices before they synced, the note keeps both texts, oldest first, each under a small grey stamp such as "Phone · Today 08:12, offline". No banner and no "pick a version" panel (the owner chose this over a banner with a picker, an automatic merge, and "newest wins").
- 2026-12-18 (Claude, the owner agreed to showing it): the Details tab shows the description (the page's summary) in small grey text under the meta line.
- 2026-12-19 (the owner): On the Details tab, a new tag shows the moment it's added (Enter or an offered chip) and the box clears for the next one, while the save runs in the background; if the save fails, the tag is taken off again with the reason. A bookmark's tags stay in the order they were added, not A to Z, which was confusing while adding several. Chosen after the owner found adding tags slow (about a second per tag). Downside accepted: a rare failed save shows the tag briefly, then removes it.
- 2026-12-19 (the owner): A tag has no page of its own. Right-click a tag on the computer, or long-press it on the phone, to Rename…, Merge into… or Remove it, wherever the tag shows; the screen stays where it is. Tapping a tag will show the library filtered by that tag (a "#tag" filter chip), not a separate list. This follows the owner's general rule: avoid one-off screens, reuse the library with a filter, and manage things by right-click or long-press. Downside accepted: right-click and long-press are less visible than a ⋯ button, so a first-time user may not find them straight away.
- 2026-12-19: On the phone, swiping left or right in an open bookmark moves to the next or previous tab (Page · Reader · Saved copy · Details), following the thumb and snapping into place, also when the swipe starts on the live page in the Page tab. Tapping a tab still works. The owner asked for it so common actions work with one thumb. Desktop doesn't swipe.
- 2026-12-21 (the owner): Removing a tag (× or the right-click menu), renaming or merging it, and pressing Undo all change the screen at once, with the Undo notice showing straight away; the save runs in the background. Chosen after the owner found the notice took a long time to appear and the tag took a while to come back after Undo. Downside accepted: a rare failed save shows the change briefly, then puts it back with the reason.

## Rediscover

- 2026-12-13: The bookmark's note is labelled "Note" (not "What caught your eye"), matching the one notes field.
- 2026-12-13: A card with no cover picture shows a short strip with the content-type icon, not a big empty block.

## Review

- 2026-12-13: Each bookmark is one compact row: small type icon, title on one line, then small suggestion chips with ✓ and ✗, and the AI's reason in small grey text underneath (no ✨ icon on the reason).
- 2026-12-18 (Claude's choice, the owner can change it): Review sits in the desktop sidebar under Browse, after Library, with the waiting count in the AI colour (amber). On the phone it is the third tab, after Library and Categories, with the same count as a small amber badge (spec 1b). Each approve or skip shows the usual Undo notice; "Approve all n" sits at the top.

## Categories

- 2026-12-14: An open category is a "place", not a chip (the owner chose this after comparing previews). The category's name is the page title, with a Back arrow, and it is not repeated as a filter chip under the search box. Other filters inside it (such as Favorites) still show as chips, and Clear all keeps the category. Its ⋯ holds Select many and the category's own actions. Rejected: title "Library" with the category only as a chip; showing both.
- 2026-12-14: Phone: opening a category from the Categories tab stays inside the Categories tab (it stays highlighted), and Back returns to the tree (the owner chose this, option A). Categories = browse by where things live; Library = everything, search and filters. Rejected: dropping the Categories tab for a "Categories" button on Library (option B).

- 2026-12-13: Sidebar: pinned categories first, above a divider, then the full collapsible tree straight away. The tree remembers which branches are open.
- 2026-12-13: A search icon next to the sidebar's Categories heading opens a "Find a category" box.
- 2026-12-15: A "Collapse all" button (two chevrons pointing together) sits next to the sidebar's Categories heading, beside the search icon. It closes every open branch and only shows while at least one branch is open (the owner asked).
- 2026-12-15: Clicking a place in the sidebar marks it straight away and fades the list until the new list arrives, so a slow answer never looks like a missed click (the owner found switching categories slow).
- 2026-12-15: The sidebar stays on screen while moving between the Library, the Inbox and categories; only the list next to it reloads (the owner chose this to make switching faster).
- 2026-12-13: The sidebar heading reads "118 Categories" (count before the word) and opens the All categories page. No separate expand icon, and no "All categories" link under the tree.
- 2026-12-13: The All categories page (also the phone's Categories tab) has search, sort (A–Z, Most used, Recent), a "Show empty" switch, Pinned, and the tree.
- 2026-12-13: The sidebar and the Categories page keep separate open/closed state. Sort only affects the page, and the sidebar is always A–Z. Changes to the categories themselves (pin, rename, move, icon) show in both.
- 2026-12-13: The pin icon sits before the count, and only on pinned rows. Unpinned rows show no faint "ghost" pin, and there's no pin on hover. Pin and unpin through the right-click menu.
- 2026-12-13: Manage a category through a right-click menu, and a ⋯ button on an open category (for phone): Pin, Change icon, Rename, Move to… (searchable, hides places deeper than 3 levels), Move to Trash.
- 2026-12-13: Moving a category to Trash asks first, takes its subcategories with it, and shows an undo toast. Bookmarks left with no other category go back to Inbox.
- 2026-12-15: No dragging to reorder categories for now; they are always A to Z (the owner decided).
- 2026-12-15: The Undo notice is a dark bar at the bottom centre with the text and an Undo button. It disappears after 15 seconds, and waits while the pointer or keyboard focus is on it (the owner found 8 seconds too quick). Built without a toast library.
- 2026-12-15: Move to and Rename also show the Undo notice ("Moved “Bread” into “Homelab”", "Renamed to “Baking”"); Undo puts it back (the owner chose this over a notice for Trash only).
- Replaced (2026-12-15): see below. 2026-12-13: Category icons come from Lucide icons plus emoji. The picker is searchable and browsable by group. AI suggests icons and the owner approves them.
- 2026-12-15: Category icons are **Lucide icons only, no emoji** (the owner: they don't like how emoji look in the interface). The picker is searchable, browsable by group, with a Recent row; the selected icon is filled with the accent green. AI suggestions (Phase 3) stay.
- 2026-12-15: Creating a category stays one tap. Then a "Created 'X'" line offers an optional **Choose icon** button that opens the icon grid with Skip and Use this icon (the owner chose option A; rejected: an icon required before creating, option C).
- 2026-12-15: The Categories page (built): title, a "Find a category" box, then the sort (A–Z, Most used, Recent) and the Show empty switch on one line, Pinned, a line, and the tree. Rows are full list height with the icon, name, a pin (only when pinned) and the count. Search lists matches with their grey path, as in the sidebar. Collapse all sits in the top bar while a branch is open. The pin before the count now also shows in the sidebar.
- Open: The owner may prefer a dropdown for the sort control on the Categories page.

## Insights

- 2026-12-13: Insights get their own screen (not only the weekly digest or a yearly report). Backlog: Issue #37.
- 2026-12-13: The Insights screen must be interactive, so the owner can dig deeper. Surface-level numbers alone are not enough.
- 2026-12-13: Digging deeper works two ways. Tapping a category zooms the whole Insights screen into it (and its sub-categories). Tapping a bar, square, number or row opens those bookmarks in the normal library list, with a filter chip and a back arrow to Insights. Detail panels inside Insights and "library list only" were considered and not chosen.
- 2026-12-13: Insights follows the same polish rules as the rest of the app (the owner asked). Card titles use the heading style, sub-headings like "Rising" use the section style, and rows use body text with 16px icons in the text's colour. Chart sizes (height, 2px gap, bar thickness, rounded ends, sparkline size) are tokens in `tokens.css`, not one-off values. A button never repeats a number shown just above it ("Show", not "Show 38"), and the Per week tile doesn't repeat the Saved tile's change.
- Replaced (2026-12-13): see below. The owner found the first (bright) chart colours jarring. The prototype now defaults to a "Muted" set: six soft hues at similar lightness (slate blue, sand, plum, sage, clay, teal), with a matching slate-blue heat map. It's checked for colour blindness in light and dark. Open: The owner to confirm Muted, or ask for something else. The bright set stays as a comparison switch (bottom of Insights and the Design system page).
- 2026-12-13: Chart colours are the "Muted" set (the owner chose it over the bright one): slate blue, sand, plum, sage, clay and teal, with a slate-blue heat map. The bright set and its comparison switch are removed.
- 2026-12-13: An icon beside a heading (Literata), such as the (i) or ✨ next to an Insights card title, sits 2px lower than the line's middle, so it looks centred on the lowercase letters. The nudge is a token (`--heading-icon-nudge`).
- 2026-12-13: Fixed icon and text alignment on Insights: the change figure inside a sentence (Reports) now sits on the text line, and the Kept/Archived bars are centred on their row.
- 2026-12-13: "Interests over time" is a line chart (the owner agreed), not stacked bars: one line per top-six category on the same baseline, so rises and fades are easy to compare. Tapping a time shows each category's count there (with "before" counts when Compare is on), and each count opens those bookmarks. Tapping a name zooms in. Pointing at a name highlights its line and shows a dashed line for the period before. Bars stay for side-by-side counts and for shares of a whole ("What you save").
- 2026-12-13: Line charts use smooth curves (the owner asked), drawn so a curve never bends above a real peak or below zero.
- 2026-12-13: No Compare switch on Insights (the owner chose this). Comparisons with the period before always show where they exist: the Saved and Opened tiles, "before" counts on the line chart, and Rising and fading.
- 2026-12-13: Insights controls sit in one row (the owner asked): category on the left, time range switch on the far right. The Interests/Habits/... tabs stay on their own row below (the owner rejected putting them in the same row). If a deep category path doesn't fit, the time range wraps to the next line.
- 2026-12-13: The Insights category filter shows as a filled chip once a category is chosen (the owner picked option 2 of 4 previews): same filled look as Library filter chips, the path inside (each part zooms there), × clears it back to All categories. With no category chosen it stays a plain "All categories" label plus the filter icon. Rejected: dropdown buttons for both controls, a "Showing ... over ..." sentence, a grey band behind the controls.
- 2026-12-13: The heatmap's Fewer/More colour key sits in the card header, right of the title, not under the chart (the owner asked, saves vertical space).
- 2026-12-13 (the owner confirmed): the Insights screen in the prototype has five tabs (Interests, Habits, Forgotten, Sources, Reports) that cover all 20 ideas from Issue #37, with made-up data for about 9,000 bookmarks since 2018.
  - Shared controls at the top apply to every tab: time range (12 months, 3 years, All time) and a category breadcrumb to zoom into a category and its sub-categories.
  - Every bar, square, number and row can be tapped. It either zooms the whole screen into that category or time span (an AI "era" sets the time span), or opens the matching bookmarks in the normal library list, with a filter chip and a back arrow to Insights.
  - Desktop shows a tooltip on hover; on phone a tap selects a bar and shows Show / Zoom in.
  - Charts are hand-made from HTML and CSS (no chart library). Chart colours are new tokens in `tokens.css` (`--series-1` to `--series-8`, `--seq-0` to `--seq-6`), from a colour-blind-checked palette. A category keeps its colour when the range changes; the rest is grey "Other".
  - Navigation: Insights is a 5th tab on the phone tab bar and a link under Browse in the desktop sidebar.

## Trash and first run

- Replaced (2026-12-14): see below. On the phone, the Categories tab's top bar shows only New category and a ⋯ menu. Trash and Settings are in that ⋯ menu (the owner chose this over three icons in the bar).
- Partly replaced (2026-12-19): desktop now has Trash in the same ⋯ menu, see below. 2026-12-14: On the phone, Trash and Settings live only on the Library tab, in a ⋯ menu on its top bar, together with Select many (the owner moved Select into the menu too). The Categories tab's top bar has only New category. Inside a category, the ⋯ holds Select many and the category's actions, but not Trash and Settings, so "Move to Trash" and "Trash" never sit side by side. While selecting, the bar shows × to stop. Desktop keeps its Select icon, and has Trash and Settings in the sidebar.
- 2026-12-14: In Trash, each row has a Restore button. Delete forever sits in the row's ⋯ menu and shows a 6-second Undo (the owner agreed). Empty Trash is the only action that asks first.
- 2026-12-14: The Get started card's "Install the Android app" steps on desktop show a QR code to scan with the phone, as well as a link (the owner confirmed it's useful).

- 2026-12-14: A photo or PDF bookmark has two tabs: Picture (or File) and Details. A photo shows large. A PDF shows its first page with the page count, size and an Open button that uses the phone's PDF viewer (the owner chose this over scrolling every page inside Shoebox). The top bar has Download instead of Open original.
- 2026-12-18 (the owner): Empty Trash asks once AND then shows the Undo notice. Everything leaves the list at once, and Trash is emptied only when the notice goes without Undo (closing the page first leaves everything in Trash). Chosen over "ask only" (the one place without Undo) and "Undo only" (missing the notice means everything is gone with nothing stopping you first). Downside accepted: one more step than either alone.
- 2026-12-19 (the owner): The desktop sidebar has no Quick filters section any more: Favorites is already the quick chip under the search box, and Archived is in the Filters panel. Trash moves to a ⋯ menu in the Library's top bar, on desktop as well as the phone, with how many items are in it. Claude's details: the ⋯ shows only on the Library itself (not the Inbox or a category), and while Trash is open the sidebar marks Library, as the phone marks the Library tab. Select many and Settings join this menu when they are built.

## Settings

- 2026-12-14 (the owner agreed): Account lists each signed-in device as its own row with Sign out. If the list ever grows long, it moves to its own "Signed-in devices" page.
- 2026-12-14 (the owner agreed): Background work shows each failed job as a row with Retry. With more than 3, it shows a "Retry all" row and the newest 3.
- 2026-12-14 (the owner agreed): Usage shows a grey bar for each free limit (database, file storage, AI today) that turns amber at 80%, the same point at which the app shows a notice.

## Sign-in

- 2026-12-18: On previews only, the sign-in screen has a "Quick sign-in (preview only)" button under the heading, above the email field, with a line saying it uses the test database and which email (the owner chose this over setting up an email sender now or a test password). Live shows only the email form. Issue #119.
- 2026-12-14: Sign-in is link only for now (the owner chose this over setting up an email sender). The screen asks for an email, then says "Check your email" and to open the link in the same browser. The 6-digit code step comes back before the phone app (Issue #63).

## "+ New"

- 2026-12-14: Saving a link that is already saved keeps the "+ New" box open with "Already in your library. Your note was added to it." (or "Nothing new to add.") and an "Open it" button. Interim until the save sheet's "Already saved" banner (spec 2.1).
- 2026-12-19: After Save, the "+ New" box stays open as a save sheet (Saved to library, title, Categories, Note, Done). AI category suggestions appear inside the Categories row, not in a separate "Suggested" row: small dashed amber chips (24px, no fill); press a chip to add it, its × to skip it. A ✓ at the front of a chip was confusing (it looked already added), so there is none. A suggested new category shows a folder-with-plus icon instead of "+ new:" text. Inbox is never shown as a chip. Help text sits behind an ⓘ next to "Categories" instead of always showing. Every category chip has a ×: a quiet grey × with no divider line, a grey circle on hover, and a larger invisible touch area. "+ Choose" (no "…") sizes to its text. Open it and Move to Trash sit in a ⋯ menu at the top right (Open it, a line, then Move to Trash in red), so Done is the only button: a big red button for something just saved made no sense, and Open it won't be used much (the owner, mockups v1 to v6, and the same choice as for the Vivaldi popup).

## Search

- 2026-12-14: While a search is on its way, a spinner replaces the magnifier in the search box, from the first keystroke until the results show (the owner asked for an indicator after trying PR 76).
- 2026-12-14: The list narrows the moment you type, by filtering the bookmarks already on screen, and the server's full results replace it when they arrive (the owner chose this after trying search). While waiting, "Nothing found" is not shown, so it never flashes before the server has answered.
- 2026-12-18 (the owner asked why a result matched; look chosen by Claude, open to change): when a search result's title doesn't show the searched words, a small grey line under its site and date says where they were found ("In the description:", "In your note:" or "In the link:"), then a snippet of up to two lines with the words in bold.

## Filters and sort

These follow the prototype's Filters sheet and Sort menu. Claude chose the details below while building Issue #13 (2026-12-15); the owner hasn't tried them yet, so each is open to change after the preview.

- 2026-12-15 (Claude, from the prototype): The row under the search box starts with a quiet "Filters" chip that shows how many filters are on, then one dark chip per filter with a × (tap to remove), then "Clear all". With no filter on, it shows one-tap chips instead: Reddit, Has notes, Needs details. Favorites and Reminders join them when those features exist.
- 2026-12-15 (Claude, from the prototype): The Filters panel is a bottom sheet on the phone and a panel on the right on desktop, as wide as the bookmark panel. Sections from top to bottom: Show only (switches: Has notes, Needs details, Archived), Content type, Saved, Sites and subreddits, Categories. Every option shows its count in grey; a choice applies to the list at once, and the bottom button reads "Show 16 bookmarks". Clear all sits next to it.
- 2026-12-15 (Claude): Sites show the 12 biggest, plus a "Search sites" box for the rest. Categories show the full tree with a "Find a category" box; inside an open category, only its subcategories; in the Inbox, no Categories section.
- 2026-12-15 (Claude): "Pick dates" opens two date boxes (From, To) using the phone's or browser's own date picker, and "Use these dates". No calendar library was added (it would need the owner's OK). The chip reads like "1 Jan – 31 Mar 2024".
- 2026-12-15 (Claude, from the prototype): Sort sits on the right of the "16 bookmarks" line, as a small button with the current sort ("Newest"). Its menu lists Newest, Oldest, Title and Random; with Random on, that item reads "Shuffle again". While searching, the button is hidden and the line says "best match first".
- 2026-12-15 (Claude): When filters leave nothing, the list says "No bookmarks match these filters" with a "Clear all filters" button.
- Partly replaced (2026-12-19): there is no Favorites place any more, see below. 2026-12-18 (the owner): Favorites is a quick filter: a "Favorites" chip with a star comes first among the one-tap chips, and a Favorites switch sits at the top of "Show only" in the Filters panel. Inside the Favorites place both are left out.
- 2026-12-18 (the owner): the filter chips sat too close to the search box; there is now a gap of about 10px (the space-3 token) between them.
- 2026-12-18 (Claude): the Sort menu lists Newest, Oldest, Last opened, Title, Random, in the spec's order.
- 2026-12-18 (the owner): the sort button stays while searching. Best match is the default for each search, and the other sorts can be picked too. The count line keeps the number of results ("12 bookmarks for “rye”"); ", best match first" is added only while on Best match.
- 2026-12-19 (the owner): A filtered view is never a screen of its own; it reuses the Library list with the filter on. So Favorites is the Library with the Favorites chip on (`/?favorite=1`), and Archive is the Library with the Archived switch on in the Filters panel (`/?archived=1`). The old `/favorites` and `/archive` addresses open those. The page title stays "Library" and the filter shows as a chip. Trash and Review stay separate screens, because they have their own actions (Restore, Approve). Claude's details: with only one of these filters on and nothing found, the list keeps its own words ("No favorites yet", "Nothing archived"); Favorites and Archive now share the Library's remembered sort.
- 2026-12-21 (Claude, following the owner's "a filtered view is never its own screen"): tapping a tag on the Details tab shows the Library filtered by that tag, with a "#tag" chip under the search box (tap it to remove). On the phone the bookmark closes first, and Back returns to the whole Library. The Filters panel has a Tags section with a "Find a tag" box: chosen tags first, then the 20 biggest tags (or up to 40 that match what's typed), each with its count. Tags that were removed from a bookmark, merged away or deleted don't count.
- 2026-12-21 (Claude, following "a choice applies to the list at once" above and product rule 6): switching on Favorites, Has notes, Needs details, a content type or a site hides the bookmarks on screen that it leaves out at once, the same way typing in search narrows the list before the server answers. The server's full list follows. Before, the list waited for the server, and when an earlier change (such as a star) was still saving, it waited for that change too, for several seconds on a slow connection (Issue #126). A category, a date, Archived, or taking a filter off still waits for the server, because the screen doesn't have those bookmarks yet.

## Phone tab bar

- 2026-12-15 (Claude chose, following the prototype; the owner may change any of these): the phone tab bar shows only the tabs whose features are built, so for now Library and Categories. Rediscover, Review and Insights join with their phases. The selected tab has a light green background behind its icon and label, as in the prototype; the others are grey. Hidden on wide screens, where the sidebar does the same job.
- 2026-12-15 (Claude chose): on the phone every category belongs to the Categories tab and the Inbox to Library. Back in a category reads "Back to Categories" there; on desktop it still goes back to the Library.
- 2026-12-15 (Claude chose): Back to Categories finds the page as it was left: open branches, sort, Show empty and the search box. The sort and switch are kept until the page is reloaded.
- 2026-12-15 (Claude chose, as in the prototype): an open bookmark keeps the tab bar at the bottom, and tapping a tab closes the bookmark. The floating "+ New" button sits just above the tab bar.
- 2026-12-18 (the owner): tried the tab bar on the foldable phone and kept the choices above. A tab must open at once: the Categories page shows from what the phone already has while the server catches up.

## Pull to refresh

- 2026-12-18 (the owner asked; look chosen by Claude, open to change): pull to refresh on all list screens, phone only (touch). A small round button with a down arrow follows the finger at half speed from the top; the arrow turns up once letting go will refresh, and it spins while the list reloads. It replaces the browser's own pull to refresh, so the Android app and a phone browser behave the same.
- 2026-12-18 (Claude, from the owner's report): lists also reload by themselves when the owner returns to the app or tab, and in the Android app when a shared save has uploaded. No message is shown for this.

## Import

- 2026-12-15 (Claude's first version, for the owner to confirm or change): the import screen is its own page, `/import`, reached from "Import from Raindrop" at the bottom of the desktop sidebar until Settings exists. It follows the prototype's steps: choose the file, the dry run (counts, the "new + already saved + skipped = rows" check, problems, bookmarks per category), importing, then the finished screen with the count check, a spot-check of 20 random rows next to their original row, and "Undo this import" (an everyday red button, with a confirm dialog whose final button is solid red). Earlier imports are listed under the file button, each with Undo. The page says plainly whether it is the test library (previews) or the real one.
- 2026-12-18 (the owner): every long step of the import shows a progress bar with a count and, where it can be worked out, the time left ("About 30 seconds left", after a second or two of work; "Working out the time left…" before that). That covers reading the file and checking which links are already saved, uploading the rows, and importing on the server. While uploading, the page says in plain words to keep it open until the upload finishes; once importing on the server, it says the page can be closed. The owner chose this over sending the whole file to the server first (option B), which stays an option if the wait still feels long.

## Vivaldi extension
- 2026-12-18 (the owner): The popup's button that takes back a just-saved page is a trash icon ("Move to Trash"), not ×, because the page goes to Trash. × in Shoebox means only closing or removing, never a destructive action. The popup also has an "Open library" button, and the toolbar button's right-click menu has "Open library".
- 2026-12-19 (the owner): Move to Trash in the popup goes inside a ⋯ menu at the top right, as a red menu item, like Move to Trash in the app's ⋯ menus. It is no longer a visible icon. Open library goes in the same menu, above a dividing line, because a big Open library button gets in the way and won't be used much (Open library also stays in the toolbar button's right-click menu). Done is the one button at the bottom. The owner chose this because taking back a page you've just saved is rarely wanted and shouldn't be promoted up front. Chosen over a red outlined button with words at the bottom left (too loud for something just saved), a red trash icon at the bottom left, and a red trash icon at the top right. Downsides accepted: two clicks to take back an accidental save,. Replaces the trash icon from the 2026-12-18 decision.
- 2026-12-19: While the extension saves a Reddit post's comments, a progress ring fills around the toolbar icon, and the popup shows the count ("Saving comments: 120 of 1,299. Keep this tab open.", then "Saved 423 of 1,299 comments."). The owner chose a ring over a number on the icon (the badge has room for about four characters, and a picture reads faster). The ring never looks full until the capture is done, so "done" stays clear even when a big thread stops short. The logo inside the ring is a full circle that meets the ring with no gap, and the ✓ badge is hidden while the ring fills and comes back when the comments are done (both the owner's calls, so the icon never says "done" twice or shows a gap).
- 2026-12-19 (the owner): The first item in the toolbar button's right-click menu, "Shoebox" (drawn by the browser), opens Shoebox instead of the Chrome Web Store. This is done by setting the extension's home page (`homepage_url` in the manifest) to the Shoebox address. The extra "Open library" item there is removed, since it did the same thing. Downsides accepted: the browser's item always opens a new tab (the old item switched to an open Shoebox tab), and its address is fixed when the extension is built, so it doesn't follow a different address typed on the Connect screen.
- 2026-12-19: Hovering over the toolbar icon while Reddit comments are saved shows the count ("Shoebox: saving comments, 274 of 3,708"), and after it's done says how many were kept (the owner asked for hover details). The ring now fills by comments loaded or by time used, whichever is further along: on big threads the capture stops at its time limit, and counting comments alone left the ring near a third and then jumped to done (the owner noticed). Loading speeds itself up while Reddit keeps answering and slows down as soon as it doesn't, because the owner found the fixed pace slow but Reddit blocks fast clicking.
- 2026-12-21: The popup gets the same category picker as the phone's save sheet (spec 2.2), between the page and "What caught your eye?": search or create, the most used categories as chips, Browse all. Its heading has the same weight as the note box's label. It shows the extension's own copy of the categories, so it never waits for Shoebox. Built after the owner asked for extension work to carry on without waiting on them.

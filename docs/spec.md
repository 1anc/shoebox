# Functional spec: Shoebox

This file is the single description of what the app does. Code must match it. When behaviour changes, this file changes in the same pull request.

**Status: v1.2, waiting for the owner's approval.** v1 and v1.1 were approved by the owner on 2026-12-13. v1.1 added the design phase: the app's name, screens and navigation, the bookmark page tabs and Insights. v1.2 adds the answers from the gap review of 2026-12-13: free-tier limits, sync and conflicts, photos and files, first run, Trash, Account and Background work in Settings, and many smaller gaps. Any item still marked **OPEN** needs a decision from the owner before the phase that uses it.

The app is called **Shoebox**. This file says what it does. How it looks is in `docs/design-decisions.md` and the clickable prototype in `design/prototype/`, which is a reference for the screens and is not shipped.

## How to read this

- **Priority:**
  - **Must:** the app isn't done without it.
  - **Should:** planned within Phases 1 to 6.
  - **Later:** after Phase 6. The data model already has room for it.
  - **Parked:** not planned.
- **Phase:** the roadmap phase that builds it (see the end of this file).
- **Acceptance checks:** each has an id such as `SAVE-3`. A test or a manual check on the phone refers to that id.
- **Musts are specified in full.** Should and Later features get enough detail to show the design can hold them. Each one is expanded here, in its own pull request, before it is built.

---

## 1. Global UX rules (apply everywhere)

- The app opens straight to the bookmark list, loaded from a copy on the device, then syncs in the background. No blocking spinner on start.
- Every tap gets visible feedback within 100 ms. An action shows its result at once (a star fills in, a bookmark leaves the list, a tag appears) while the server confirms in the background. If the server refuses, the screen goes back and a notice says what happened in plain English. Closing or reloading the page while a change is still being saved asks "Leave page?" first. Only actions whose result the server must work out first, such as signing in, imports and AI suggestions, show a "working…" state instead.
- No change is lost without a word when the server doesn't answer (added 2026-12-24, Issue 168):
  - After about 10 seconds a notice says "Not saved yet. Trying again…", next to Undo if that still shows. Shoebox tries again by itself for 2 minutes. Changes to other things, and moving around the app, go on as usual meanwhile. Once everything is saved it says "Everything is saved" for 4 seconds.
  - After 2 minutes, or if the app was closed before the answer came, Shoebox no longer saves a change by itself. The screen goes back and a notice asks, and stays until the owner chooses: "Not saved: Move “Rye loaf” to Trash" with Details and Save now, or "3 changes weren't saved" with See them. The list shows each change and any text typed. Save now saves them; Don't save drops them, with Undo.
  - Changes that aren't saved yet are kept in the browser's or the Android app's own storage, so they survive closing or swiping away the app. Only the person who made them sees them, and they are never saved while someone else is signed in.
  - A change sent twice is made once. An older change never overwrites a newer one to the same thing; a notice says it wasn't saved. Of a change to several bookmarks, only the ones changed again since are left as they are.
  - Text the owner typed is also kept, and asked about in the same way, when the server refuses it.
  - Deleting forever is never tried again by itself: if it isn't clear that it happened, Shoebox finds out and says so. It is not done at all when something the owner brought back from Trash before it couldn't be saved.
  - Nobody is asked about a change that was undone meanwhile.
- `LOST-1` A change whose answer never comes is saved once when the connection returns within 2 minutes, and otherwise asked about; changes to other things aren't held up at all, and later changes to the same thing by no more than about 10 seconds once the connection works (up to a minute and a half in the rare case that the server itself was cut off half-way).
- `LOST-2` A change that wasn't saved when the app was swiped away is asked about when it opens again.
- Use Undo instead of "Are you sure?" dialogs. Destructive actions show a 6-second Undo bar. Emptying Trash is the one exception: it asks once, and then also shows the Undo bar.
- No spinner ever blocks saving.
- Every screen defines four states: empty, loading, offline and error. An error says what happened and what the owner can do, in plain English.
- Phone: important controls sit within thumb reach, with large tap targets (at least 48 dp). Desktop: keyboard shortcuts for the main actions (Should, Phase 6).
- Light and dark theme follow the system setting.
- A bookmark that is still being processed shows a small "processing" dot. A bookmark with failed details shows "needs details".
- The look comes from one design system (shadcn/ui themed through one tokens file; see `docs/architecture.md`). Every UI decision the owner has made is in `docs/design-decisions.md`.
- Accessibility: text follows the phone's text-size setting, every icon-only button has a label for screen readers, and colour contrast is checked in light and dark.
- Layouts: The owner's phone is a foldable Android phone (Android 17).
  - Cover screen: the phone layout, portrait-first.
  - Unfolded: the list and the open bookmark side by side, like desktop.
  - Folding or unfolding never loses what the owner is doing, such as an open save sheet or a half-typed note.
  - The desktop layout starts at 1024 px wide. Other tablets aren't designed for.
- `FOLD-1` Unfolding the phone with the save sheet open keeps everything picked on it.
- Features that aren't built yet are hidden: their tabs, filters, settings and menu items appear when they ship.

**Sync and offline**
- The phone keeps a copy of the library (titles, notes, categories, tags and saved links) so it opens at once, saves offline and checks for duplicates offline.
- Changes sync both ways in the background. Deleted items reach the other devices too.
- If the same bookmark was changed on two devices while one was offline, the latest change wins for each simple field (title, categories, star and so on).
- For the note, both versions are kept in the note itself, one after the other, oldest first. Each starts with a small grey stamp saying which device and when, such as "Phone · 08:12". There is no banner and nothing to pick; the owner tidies the note whenever they like. Nothing they typed is lost. (Changed 2026-12-14: replaced the "2 versions" banner and picker.)
- `SYNC-1` Editing a note offline on the phone and differently on desktop keeps both texts in the note, each under its device-and-time stamp.

## 1b. Screens and navigation (Must, Phase 1)

Each screen and tab appears once the feature behind it is built.

**Phone**
- A bottom tab bar with five tabs: Library, Categories, Rediscover (Phase 5), Review (Phase 3, with a badge counting pending suggestions) and Insights (Phase 6).
- A floating "+ New" button.
- A bookmark opens as its own screen (section 6.1).
- Opening a category from the Categories tab stays inside that tab: the category's bookmarks show there, and Back returns to the tree where the owner left it. On the phone every category belongs to the Categories tab, and the Inbox to Library. "Where the owner left it" includes the open branches, the sort, Show empty and the search box.
- A bookmark's screen keeps the tab bar at the bottom. Tapping a tab leaves the bookmark for that tab's list.
- (Changed 2026-12-15: the tab bar moved from Phase 2 to Phase 1, so the Categories page can be reached on the phone. The owner asked for it with the overnight work.) The Categories tab is for browsing by where things live; Library is for everything, searching and filtering.
- Pull to refresh on every list screen (Library, Inbox, Trash, categories and the Categories page): pulling down at the top shows a small circle, and letting go past the mark reloads the screen. (Added 2026-12-18, the owner asked after trying the Android app.)
- A list also reloads by itself when the owner comes back to the app or the browser tab, and, in the Android app, as soon as a save from the share sheet has uploaded, so a shared link shows without restarting the app. (Added 2026-12-18, the owner found a shared link only showed after a restart.)
- The Library tab's top bar has a ⋯ menu with Select many, Trash and Settings. Inside a category, that ⋯ holds Select many and the category's own actions instead. (Changed 2026-12-14: was the Categories tab's top bar.) Desktop has the same ⋯ menu in the Library's top bar (changed 2026-12-19). Trash shows how many items are in it. Select many and Settings join the menu with their features.

**Desktop (web app in Vivaldi)**
- A sidebar with, from the top:
  - the app name and the "+ New" button
  - Browse: Library, Rediscover, Review and Insights
  - (No Quick filters section. Changed 2026-12-19, the owner: Favorites is the quick chip under the search box, Archived is in the Filters panel, and Trash is in the Library's ⋯ menu.)
  - Categories: pinned categories first, then the full collapsible category tree (section 4.1)
  - Settings
- The library list sits in the middle. A clicked bookmark opens in a panel on the right (section 6.1).
- The right panel can be closed with a × at the left end of its top bar. Closed, the list fills the full width until a bookmark is clicked again. The app remembers whether the panel was left open or closed.

**"+ New"** is the one way to add something by hand, on phone and desktop. A link becomes a bookmark, text becomes a text note (section 2.5), and a link with text becomes a bookmark with the text as its note. This is the same rule as the share sheet.

The "+ New" box is also a small save sheet, like the share sheet (section 2.1): the box for the link or note, Categories, a Note box, and Save, which turns into Done once pressed, because the bookmark is then saved. A one-line status under the title says "Saving…", then "Saved to library" or "Already in your library"; how the box works is behind an ⓘ next to the title. After Save, the link gives way to the title once it arrives. Open it and Move to Trash wait in a ⋯ menu at the top, red item last, since neither is used much right after saving (added 2026-12-19, the owner chose this layout).
- The box shows Categories and the Note box from the moment it opens, so they can be filled in before Save. Pressing Save changes only the status line and the button: nothing moves, and the real title and the suggestions fill in where they belong. The box is held near the top of the screen, so what fills in never shifts it, and on a small screen it scrolls inside so Save stays reachable. The new bookmark shows in the list as soon as the save answers, with the categories ticked so far. Categories and a note chosen before the save answered are added to the bookmark once it is known, never replacing anything: a link that was already saved keeps its categories, and the new note goes after its old one. This also happens when the box is closed first. If the save fails, the box keeps the link, the categories and the note and says so, and Save tries again. When no answer comes, the status line says "Not saved yet. Trying again…", then "Not saved. Your text is still here." with Save now. If the box was already closed, the notice about unsaved changes (section 1) asks about it, with everything that was typed (added 2026-12-23, the owner's idea; changed 2026-12-24).
- Categories shows the bookmark's categories as small chips, each with a × to remove it, then a "+ Choose" chip that opens the category picker. Inbox is not shown as a chip: it only means "no category".
- A few seconds after Save, the AI's category suggestions (section 4.4) appear in the same row as dashed amber chips. Pressing one adds it; its × skips it. A suggested new category shows a folder with a plus instead of its own icon, and is made when the owner adds it. An ⓘ next to "Categories" explains this. Suggestions left alone wait in Review.
- The note is kept a moment after typing stops, and when the sheet closes in any way.
- Open it closes the sheet and opens the bookmark. Done, Escape or clicking outside just close it. Move to Trash closes it, with an Undo notice.

- `NAV-1` "+ New" with a link saves a bookmark, with text saves a text note, and with both saves a bookmark whose note is the text.
- `NAV-2` After Save, the save sheet shows the AI's category suggestions within about 5 seconds when AI is set up; pressing one adds the category, its × skips it, and untouched ones stay in Review.
- `NAV-3` Categories and a note chosen before Save are added to the bookmark (never replacing what a link saved before has), and pressing Save doesn't move the box or anything in it.

**Library** shows every bookmark except archived and trashed ones, newest first. Inbox items are included.

## 1c. First run (Must, Phase 1; phone steps Phase 2)

- Sign-in screen, then an empty Library with a short "Get started" card:
  - Import from Raindrop (from Phase 3)
  - Install the Vivaldi extension, with step-by-step instructions
  - Install the Android app, with a download link and instructions (from Phase 2)
  - On the phone: set Shoebox's battery use to "Unrestricted", with a button that opens that setting, so the phone never puts it to sleep
- Each item ticks itself off when done. The card can be dismissed and is reachable again from Settings.
- On the phone, the app asks for notification permission only the first time the owner sets a reminder, never at first launch.
- **App updates (Phase 2):** the Android app installs once by hand. After that, when a newer build of the app (built from main) is on GitHub, the app shows "Update available" with Update and Later. Update downloads it and opens Android's own install screen to confirm. The first time, Android asks once to allow Shoebox to install updates. Later doesn't ask about that build again for a day. Builds made to try a change before it merges are never offered. The app checks at most once an hour, when it opens, by reading a small file from GitHub that isn't subject to the 60-checks-an-hour limit GitHub puts on its API. If it hears nothing (no signal, a wifi login page), it tries again after a few minutes instead of an hour.

---

## 2. Saving and capture

### 2.1 Android share sheet (Must, Phase 2)

**Flow**
1. In any app, the owner taps Share and then the app's icon.
2. A small save sheet slides up showing:
   - the title, or the link while the title is unknown
   - categories: suggested chips (guesses for this page, see below) plus a category search
     - Typing in the search box filters all categories instantly, even offline. Nested ones show their path, such as "Food › Recipes". Tap to tick, and any number can be ticked. While the picker is open, the chips stay where they are when ticked or unticked, so ticking several in a row never moves the next one (added 2026-12-23).
     - If no category matches exactly, the top result is "+ Create '(typed name)'". One tap creates it and ticks it. It is created at the top level, with an "inside…" option to pick a parent. Several new categories can be created this way. After creating, a "Created '(name)'" line offers an optional "Choose icon" button; it opens the icon picker with Skip and Use this icon (the owner, 2026-12-15). Without an icon, the category shows a folder.
     - The same picker is used in the Vivaldi popup and when editing any bookmark.
     - "Browse all" opens the full category list (most of the screen, search box at the top) as an indented tree: icon and name per category, a ▸ arrow to expand or collapse those with children, and children indented under their parent. Tapping the name ticks it.
     - Ticking a parent ticks only that parent. A collapsed parent shows "(n) ticked inside" when something inside it is ticked.
     - The suggested chips are guesses for this page (the owner, 2026-12-23 and 2026-12-24): the categories that fit it best, at most 4. A category fits when bookmarks already in it share this page's words (title, description, note, address) more than bookmarks in general do, when its whole name is on the page, or when it was used for the same site or subreddit. Weak guesses are left out, so there may be fewer than 4, or none: the last used or biggest categories never fill the gap. A library with 6 categories or fewer shows them all. A category already waiting as an amber AI chip on the save sheet isn't offered again in its picker. The guesses come from the owner's own past choices, not from AI. The web app's picker does this now; the phone's sheet and the Vivaldi popup offer the biggest ones until they follow (Issue #137). "Browse all" comes first, and guesses that arrive while the picker is open join at the end, so nothing moves from under a finger.
     - Searching filters the tree and opens the branches with matches. The tree remembers which branches were left open, and opens the most-used ones the first time.
     - "+ New category" at the bottom, or "+ New inside" on a category's long-press, creates one in place. Done returns to the save sheet, with the ticked categories shown as chips.
   - an optional "What caught your eye?" box
   - a "Remind me" button (arrives with reminders, section 7.2, Phase 5)
   - a header that says "Saved to library" (or "Saved as a note"), because the bookmark is already saved when the sheet appears
   - a Done button and a Cancel (X) button
3. Tapping Done, swiping the sheet away, or pressing Back all keep the bookmark, with whatever the owner picked on the sheet (categories, note, reminder). Interacting with the sheet counts as wanting to save, so no Done tap is needed. With nothing picked, the bookmark goes to the Inbox. Only the Cancel (X) button closes the sheet without saving.
4. The sheet closes and the owner is back in the app they came from.
5. After a save, a short "Saved · Undo" notice appears for a few seconds. Tapping Undo removes the bookmark.

**Behaviour**
- The bookmark is written to the phone's local store at once, before any network call. What the owner picks on the sheet is kept with it and sent after it.
- The phone keeps its own copy of the category list (fetched after each upload and when the app opens), so the sheet's search works offline. Creating a category needs a connection.
- A background job (Android WorkManager) then:
  - sends the bookmark to the server
  - fetches page or Reddit details (section 3)
  - triggers the snapshot (section 8.3)
- If the phone is offline, the job retries when the connection returns. Saves are never lost.
- If text is shared:
  - text with a link: the first link is saved, and the rest of the text goes into the note. Exception: if the text before the link matches the page's title (YouTube, X and others share "title + link"), it is used as the title and the note stays empty.
  - text with several links: the first link is saved and the rest go into the note. Saving each link separately is a later idea (Issue #48).
  - text with no link: it is saved as a text note (section 2.5)
- If a photo, screenshot or file is shared, it is saved as a bookmark with the file attached (section 2.7).
- Each save gets its own id on the phone before it is sent. If a retry sends the same save twice, the server keeps one.
- If the link is already saved (checked instantly, even offline, against the phone's copy of saved links), the usual save sheet opens with a banner: "Already saved · first on (date) · saved (n) times". The count includes this save. Nothing is ever duplicated.
  - Tapping the banner keeps the save and what was picked, then opens that bookmark in the Shoebox app.
  - A link shared earlier that is still waiting on the phone to upload (offline) counts as saved too: the banner says "… · waiting to upload" and can't be tapped yet, since the bookmark isn't in Shoebox yet.
  - The phone's copy of saved links holds each link with its first save date, save count, categories and note. It is fetched after each upload and when the app opens, and downloaded again only when something changed. The phone checks its shares against it itself, so what it shares is never sent to be checked.
  - The categories it's already in are pre-ticked.
  - The existing note shows under the banner, first 3 lines, with "more" to expand it.
  - The "What caught your eye?" box is empty. Text typed there is added below the note under a dated line ("Saved again on 18 Dec 2026", in the phone's own time), so the earlier note is never overwritten.
  - Swipe away, Back or Done records the save in its Save history (date, time, device) and adds any new categories, note text or reminder. Existing categories are never removed.
  - Tapping the banner opens the existing bookmark, to read it, edit the old note, or see the full Save history.
  - Cancel (X) records nothing.
  - A "Saved again · Undo" notice confirms it. Undo takes this save out of the Save history; the bookmark stays.
  - The bookmark shows a "Save history": the first save, then each later save with date, time and device (phone, Vivaldi or web). Repeat saves count as interest, so Rediscover surfaces those items a little more.
  - The first entry is the bookmark's own save date, which never changes. Saving the same link again from "+ New" in the web app or from the Vivaldi extension adds an entry too, already in Phase 1. The same save sent twice (a lost connection) adds only one entry.

**Acceptance checks**
- `SAVE-1` From share tap to being back in the source app takes under 1 second on the owner's phone.
- `SAVE-2` A save made in airplane mode appears in the list at once and reaches the server once back online.
- `SAVE-3` Swiping the sheet away or pressing Back saves the bookmark, keeping any categories, note or reminder picked on the sheet. With nothing picked, it goes to the Inbox.
- `SAVE-4` Sharing an already-saved link shows the "Already saved" banner with the existing categories pre-ticked and the existing note visible, and never creates a second bookmark.
- `SAVE-5` Text in the "What caught your eye?" box becomes the first line of the note.
- `SAVE-6` The Cancel (X) button closes the sheet and saves nothing.
- `SAVE-7` Tapping Undo on the "Saved · Undo" notice removes the bookmark just saved.
- `SAVE-8` Saving a link a second time adds a dated entry to its Save history, and the first save date stays unchanged.
- `SAVE-9` On the save sheet, typing part of a category name finds it, and typing a new name creates and ticks that category in one tap.
- `SAVE-10` A save that is sent twice (for example after a lost connection) still creates only one bookmark.
- `SAVE-11` Sharing "Title https://…" from YouTube saves the title as the title, with an empty note.

### 2.2 Vivaldi extension (Must, Phase 1)

- A toolbar button saves the current page. A right-click menu saves any link on the page.
- The popup shows the same fields as the phone's save sheet: the category picker (search or create, the most used ones as chips, Browse all) and "What caught your eye?". The extension keeps its own copy of the categories, fetched again each time the popup opens, so the picker shows at once and works offline; only "+ Create" needs Shoebox. Ticked categories are added when Done is pressed or the popup closes, or sent with a save that waited for a connection; they are only ever added, never taken away. On an already-saved page, the categories it's already in start ticked (SAVE-4).
- The toolbar badge shows a mark when the current page is already saved.
- On reddit.com, the extension reads the post and its comments from the open, logged-in tab (section 3). This is the most reliable capture route.
  - Right after a Reddit post is saved from the popup, the extension opens the post's hidden "more replies" pieces in that tab, as clicking them would, without moving the page. It opens a couple at a time, opens more each round while Reddit keeps answering, and slows down and tries a piece once more when Reddit doesn't answer, so Reddit doesn't block it. If Reddit still says "rate limited", it opens nothing more and sends what has loaded. It stops at the comment cap, after a minute, or when nothing new loads. Then it sends the post, the comments and the links mentioned to Shoebox. A later capture of the same post adds to the earlier one. While it works, a ring around the toolbar icon fills up (by comments loaded or by time used, whichever is further along), hovering over the icon shows the count ("Shoebox: saving comments, 274 of 3,708"), and the popup says how many comments have loaded ("Saving comments: 120 of 1,299. Keep this tab open."). The ✓ waits while the ring fills. When it's done, the ring goes, the ✓ comes back, and the popup says how many were saved, or that they couldn't be.
- When a "needs details" bookmark is opened in Vivaldi, the extension fills in the missing details automatically.
- Opening the popup saves the page at once, as the share sheet does. Done or clicking away keeps it, with the note typed; Move to Trash (in the popup's ⋯ menu) takes back a page the popup has just saved (it goes to Trash). A page that was saved before is never taken back or changed, except for new note text added below the old note.
- The popup never waits for Shoebox: it says "Saved to library" at once (or "Already saved", from the extension's own list), and the note box, Done and Move to Trash work straight away. The save is kept inside the extension first and sent in the background. If the browser keeps the popup open after Done or Move to Trash, it says "Saved" or "Moved to Trash". Done, Move to Trash and the note still work if the browser stops the extension's background while the popup is open.
- If Shoebox can't be reached, the save is kept inside the extension ("Saved, waiting to send") and sent once it can be: every minute, and whenever the popup opens.
- The right-click save confirms with a short system notification.
- The library opens from the extension in two ways: "Open library" in the popup's ⋯ menu (it keeps the save, like Done), and "Shoebox", the first item in the toolbar button's right-click menu. The popup item switches to a Shoebox tab already open, or opens a new one. The right-click item is drawn by the browser itself (it opens the extension's home page, Shoebox's address, in a new tab), so there is no separate "Open library" item there.
- The toolbar mark is a ✓ on the button. The extension keeps the list of saved links itself and checks each page against it, so the pages the owner visits are never sent to Shoebox. Vivaldi describes this as "read your browsing history".
- Connecting: the popup asks for Shoebox's address (the owner's own copy is filled in), then opens Shoebox's connect page, where the owner presses Connect once.
- The extension is installed unpacked, in Vivaldi's Developer mode.
- Site access: by default only the current tab (when the owner clicks the button or menu) and reddit.com.
  - Auto-fill for "needs details" bookmarks needs access to every site the owner visits, so it is an opt-in switch in the extension's settings, with an (i) tip. Vivaldi asks once to allow it.
  - The switch is "Fill in missing details" in the popup's ⋯ menu, with an ⓘ tip. It is on exactly while the extension has access to all sites; turning it off gives that access back. The extension only sends a page that is in its own copy of the "needs details" list (fetched with the saved links), each one at most once while the browser runs, and Shoebox reads the details from it as the background job would. A link that redirects (a Reddit share link) is matched by the address the tab started from, and the ✓ and the popup use that address too, so opening such a page never saves it a second time.

**Acceptance checks**
- `EXT-1` Saving the current page confirms in under 1 second.
- `EXT-2` The badge shows on already-saved pages.
- `EXT-3` Saving a Reddit thread from Vivaldi captures the title, subreddit, body, images and comments.

### 2.3 Automatic details (Must, Phase 1)

- For each new bookmark, a background job fetches:
  - title, description, cover image, site name and the site's favicon (stored once per site, shown before the site name)
  - type: article, video, image, PDF, Reddit post or other (text notes have type "note")
  - readable page text, stored in `page_content`
- Where the page provides them, OpenGraph and standard meta tags are read first.
- If fetching fails, nothing is lost: the bookmark stays saved and works with its link (and the title, if the share included one). Retries only affect the extra details:
  - Quick retries after about 1 minute, 10 minutes and 1 hour.
  - Then it is marked "needs details" and shows a small badge.
  - Slow retries once a day for 7 more days.
  - It also gets fixed when the link is opened in Vivaldi (the extension fills in the details), for a Reddit post once the phone or Vivaldi has read it (section 3), with a Retry now button on the bookmark, or by editing the title by hand.
  - A "Needs details" filter lists all of them, with a count.
- `DET-1` A bookmark whose details can't be fetched stays saved and usable, is marked "needs details" after the quick retries, and is fixed automatically by a later successful retry, by opening it in Vivaldi, or (for a Reddit post) once the phone or Vivaldi has read the post's comments.

### 2.3b Clean links (Must, Phase 1)

- When saving, known tracking parameters are removed from the link, for example `utm_*`, `fbclid`, `gclid`, `igshid`, `mc_cid` and `si` (YouTube's share code).
- Only parameters on a fixed list of known tracking codes are removed. Unknown parameters are always kept, so a link that needs them, such as a video start time (`t=`) or a search query, still works.
- The link exactly as shared is kept too.
- After cleaning, the background job checks that the cleaned link opens the same page (same final address and title). If it doesn't, the bookmark goes back to the link as shared.
- A bookmark's menu always offers "Open link as originally shared".
- `LINK-1` A shared link with `utm_source` and `fbclid` is saved without them and still opens the same page.
- `LINK-2` A link whose page breaks without its parameters is kept exactly as shared.

### 2.4 Inbox (Must, Phase 1)

- A bookmark is in the Inbox when it has no category. This is the only rule: there is no separate Inbox flag.
- The Inbox shows like a built-in category that can't be deleted or renamed.
- Adding a category to a bookmark removes it from the Inbox.
- Inbox and Review are different. Inbox = no category yet. Review = AI suggestions waiting for the owner. An Inbox bookmark with a suggestion shows the suggestion chip in both places, and approving it in either place removes it from both.

### 2.5 Text notes (Must, Phase 2)

- A text note is an item with no link. It uses the same note field as every bookmark: there is no separate field, just no link.
- The first line of the text becomes its title.
- It has type "note", and like any bookmark it gets categories, AI tags, search, favorites, reminders and Rediscover. It has no snapshot, link check or detail fetching, because there is no page.
- Ways to create one:
  - sharing text with no link from any app
  - the "+ New" button in the app, on phone and desktop (section 1b)
- `NOTE-1` Sharing text with no link saves a text note, and its first line becomes the title.
- `NOTE-2` A text note can be found by search and filtered by type.

### 2.6 Should and Later

- Save all open tabs as one dated group (Should, Phase 6).
- Paste many links at once (Should, Phase 6).

### 2.7 Photos and files (Must, Phase 2; text reading Phase 3)

- Sharing a photo, screenshot, PDF or other file saves it as a bookmark with type "image", "PDF" or "file". The original file is stored in R2.
- It works like any bookmark: categories, note, tags, reminders, search by title and note. The title is the file name until the owner edits it.
- The bookmark page shows the picture or opens the file. There's no Page tab, because there's no web page.
- Files over 50 MB are refused with a plain message, so the free storage isn't used up by one video.
- From Phase 3, AI reads the text in pictures and PDFs, so search finds them by what they say.
- `FILE-1` Sharing a screenshot saves it as an image bookmark, and it can be opened from the library.
- `FILE-2` (Phase 3) A word that appears only inside a screenshot finds that bookmark.

---

## 3. Reddit capture (Must, Phases 0 to 2)

**What is captured for a Reddit post**
- The post:
  - title, subreddit, author, body text, post type (text, image, gallery, video or link)
  - the linked URL, score, comment count, flair, NSFW flag and posting time
- Images: downloaded and stored in our own file storage, so a deleted post still shows them. The device that read the post downloads them (Reddit often refuses servers) and sends them to Shoebox one at a time, after the comments: JPEG, PNG, GIF or WebP from Reddit's own picture addresses, up to 4 MB each. Each picture is kept once per post, however often the post is captured; one that fails is tried again at the next capture.
- Comments: as many as possible, stored as a tree.
  - Fields per comment: text, author, score, time, parent comment, depth, and whether it was edited.
  - Expanding hidden replies: the job keeps opening Reddit's hidden "load more" branches until the whole thread is saved or a cap is reached. The cap starts at 1,000 comments and can be changed in Settings. A long capture shows a small "Saving comments…" notification, so Android lets it finish. It runs on any connection.
- Links mentioned: every link in the post or its comments is extracted and listed under the bookmark as "Links mentioned", and included in search. Each link can be:
  - opened
  - saved as its own bookmark
  - snapshotted, in one tap

**Reddit links**
- A Reddit post is recognised by its post ID, whatever form its link takes: with or without its title words, any subreddit spelling, `old.`/`m.`, `redd.it/…`, a gallery link or a single comment's link. So sharing the same post from a Reddit app and from the browser finds the one bookmark.
- Short share links from the Reddit app (`reddit.com/r/…/s/…`) are followed to the real post before the duplicate check. (Today they are followed by the background job after saving, so a second copy can still be made if the post was saved before under another link; the copy is not merged automatically.)
- A link to a single comment saves the whole post, and the bookmark opens Reader at that comment.

**Capture routes, most reliable first**
1. The Vivaldi extension reads the open page.
2. The Android background job loads the page from the phone.
   - It starts once a newly saved Reddit post has reached Shoebox, opens the post in a hidden browser on the phone, and opens its hidden replies the same gentle way as the extension (a few at a time, stopping when Reddit says it is rate limited).
   - It runs for up to 3 minutes, or to the 1,000-comment cap, with the "Saving comments…" notification (the app asks Android once for permission to show notifications); it is tried again later if Shoebox can't be reached or Reddit never finishes showing the post, and the reader is started again if Reddit reloads the page. A post saved again is not read again (re-capture covers it).
3. The server tries once, with no retries: first Reddit's oEmbed answer, then the page itself. Reddit often shows servers only a general page, so a general title such as "Reddit" is never used.
4. If all of them fail, the bookmark is marked "needs details". The owner can always edit the title by hand.
   - Once route 1 or 2 has read the post, the bookmark takes the post's title, its subreddit as site name and its post key (so a share link is then found as that post, unless that post is already saved under another link), and is no longer "needs details". This works whether the read finishes before or after the server's own try. A title the owner typed is kept; one made from the address is replaced. AI category suggestions for a share link with no title wait for this title.
   - Until then it still gets a readable title from its link: a post's title words (`/r/Sourdough/comments/…/my_first_loaf/` becomes "My first loaf"), with the subreddit ("r/Sourdough") as its site name.
   - A link to a subreddit or a user is complete from its link alone: its title is "r/Sourdough" or "u/name", and it is not marked "needs details".

**Re-capture.** Comments are captured again about 1 day and about 7 days after saving.
- New comments are added.
- Comments since deleted on Reddit are kept and marked "removed on Reddit".

**Reader** (the bookmark's Reader tab, section 6.1; Must, Phase 2)
- The post shows its body and images, then the comment tree, then "Links mentioned".
- Replies are collapsible, as on Reddit.
- A search hit inside a comment opens the Reader tab at that comment and highlights it.

**Acceptance checks** (the Phase 0 test, on the owner's phone)
- `RED-1` 9 of 10 real Reddit shares get the right title, subreddit, body and images. The 10 should mix text, image, gallery, video and link posts.
- `RED-2` For 2 or 3 big threads (500+ comments), report how many comments arrive, whether the nesting is correct, and whether "load more" branches expand.
- `RED-3` Links inside comments appear under "Links mentioned".
- `RED-4` Searching a word that appears only in a deep reply finds the bookmark and jumps to that comment.
- `RED-5` For 5 of the Reddit posts from `RED-1`, the cloud snapshot job (section 8.3) saves a copy of the Reddit page that opens and shows the post. Report which ones worked, and how many comments each copy shows.

**Settled in Phase 0:** route 2 works (an invisible browser on the phone loads the post and its "load more" branches), so paid options are not needed. Reddit blocks GitHub's machines, so route 3 rarely succeeds for Reddit (see `docs/decisions.md`, 2026-12-18).

---

## 4. Organizing

### 4.1 Categories (Must, Phase 1)

- A bookmark can be in any number of categories.
- Categories can be nested up to 3 levels deep. They are always listed A to Z; reordering by dragging is left out for now (the owner, 2026-12-15). The owner's Raindrop library uses at most 3 levels. "Move to…" hides places that would go deeper. If an import has deeper nesting, the dry run (section 8.0) reports it before anything is written.
- Each category has:
  - a name (unique among its siblings, ignoring capitals)
  - an optional icon
  - an optional colour
  - a layout and sort choice (the layout choice is Should, Phase 6)
- Create, rename and move a category. Restoring a category from Trash puts back the category, its subcategories and their bookmark links, and those bookmarks leave the Inbox again. If its parent is still in Trash, it comes back at the top level.
- Delete moves it to Trash. Its bookmarks stay in their other categories, and any bookmark left with no category returns to the Inbox.
  - Moving a category to Trash takes its subcategories with it. It asks once first, saying how many subcategories go and how many bookmarks return to the Inbox, then shows an Undo notice.
- A category can be pinned. Pinned categories show first, above the tree, in the desktop sidebar and on the Categories page.
- A category is managed from a right-click menu, or a ⋯ button on an open category (phone): Pin, Change icon, Rename, Move to… (searchable) and Move to Trash. Rename and Move to also show an Undo notice (the owner, 2026-12-15).
- The desktop sidebar shows the full tree, always A to Z, and remembers which branches are open. Its heading, "(n) Categories", opens the Categories page. A search icon next to it opens a "Find a category" box.
- The Categories page (also the phone's Categories tab) has a search box, a sort (A to Z, most used, recent), a "Show empty" switch, the pinned categories and the tree. Its sort and open branches are separate from the sidebar's. "Most used" orders by bookmark count and "Recent" by when a bookmark was last put in the category (or when it was made), at every level of the tree, with ties A to Z. "Show empty" is off at first: categories with no bookmarks are hidden unless something inside them has some. Pinned categories and search results always show, empty or not.
- Every category link records who added it: the owner, the import, or approved AI.

### 4.2 Category icons (Must, Phase 1; AI suggestions Phase 3)

- Icons come from the free Lucide icon set only, no emoji (the owner, 2026-12-15: emoji look out of place in the interface). The database refuses anything that isn't a Lucide icon name.
- The icon picker offers about 580 Lucide icons suited to categories (no arrows, layout or text icons, and no crossed-out or "plus" variants). It has:
  - instant keyword search, by the icon's name and Lucide's tags (for example "pastry" or "bread" finds the croissant)
  - browsing by group: Popular, Food & drink, Travel & places, Nature & animals, Home & life, Tech, Work & money, Health & science, Sports & games, Media & art, People & social, Tools & things
  - a "Recent" row of icons picked lately on this device
- Change icon is in the category's right-click and ⋯ menu. Picking an icon shows an Undo notice.
- In Phase 3, AI suggests an icon when a category is created or renamed, and for every imported category. The owner approves or changes each suggestion.
  - The suggestions wait in Review's Icons tab: Approve uses the AI's icon, Change opens the icon picker. Both show an Undo notice. A new category that the owner already gave an icon gets no suggestion. A newer suggestion for the same category replaces one still waiting.
- The AI prefers simple icons that stay clear at 12px (for example a croissant rather than a wheat ear for Bread).

### 4.3 Tags (Must, Phase 1; AI auto-tags Phase 3)

- Tags are cross-cutting labels such as format (tutorial, review, discussion), purpose (to-try, reference), places and products.
- The owner can add, rename, merge and remove tags. Tapping a tag shows the library filtered by that tag (section 5.2); a tag has no page of its own.
  - On the Details tab, "Add tag" offers existing tags as the owner types, or makes a new one. A typed "#" is dropped. Tag names are unique ignoring capitals.
  - A new tag shows the moment it is added, and the box clears for the next one; the save runs in the background. A bookmark's tags stay in the order they were added.
  - Right-clicking a tag on the computer, or long-pressing it on the phone, opens its menu: Rename…, Merge into… and Remove tag, each with an Undo notice. Managing a tag never leaves the current screen. Every change, and its Undo, shows at once while the save runs in the background; a failed save puts the screen back and says why. Renaming to a name another tag has is refused, with a pointer to Merge.
  - Merging keeps the old name as an alias of the merged tag, so typing the old name later picks the merged tag.
- For now, tags show on the bookmark's Details tab, not in the library list. Search (`#tag`) and the tag filter still work.
- AI auto-tag rules:
  - AI tags are added without asking, in the background right after the category suggestions for a saved link (section 4.4). The AI is shown the same bookmark details as for categories, the owner's existing tags (most used first) and the category names, including new categories the AI has just suggested.
  - A bookmark is tagged once. If it has ever had an AI tag, kept or removed, it isn't tagged again.
  - Imported bookmarks are not tagged yet: they wait for the 100-bookmark trial below.
  - It reuses existing tags first. A new tag is created only if it would clearly fit other bookmarks too.
  - At most 4 tags per bookmark, lowercase, in a consistent form. A tag never repeats a category name.
  - Near-duplicates are merged, such as "recipe" and "recipes", or "to-try" and "to try". When the AI writes a variant of an existing tag, the existing tag is used and the variant is kept as its alias.
  - AI tags look slightly different from the owner's tags. One tap removes a tag, and a removed tag is never re-added to that bookmark.
  - Before all 9,000 imported bookmarks are tagged, the rules run on 100 of them and the owner reviews the result.
  - A monthly tidy-up suggests merges and removal of rarely used tags (Should, Phase 6).
- `TAG-1` A removed AI tag does not come back after re-processing.
- `TAG-2` No bookmark gets more than 4 AI tags.

### 4.4 AI category suggestions (Must, Phase 3)

- After a bookmark's details arrive, AI receives:
  - the bookmark itself: URL and site name, title, description, type, the owner's note, the start of the page text, and for Reddit the subreddit, post text and top comments (trimmed to keep the request small)
  - The owner's category list, with each category's full path and a few example titles from it
  - examples of the owner's past choices
  - The owner's note is included, unless the owner turns off Settings › AI › "Include my notes for AI" (on by default). On the free Gemini tier, Google may use what is sent.
- AI returns:
  - the best existing categories
  - up to 2 proposed new categories, shown with a "+ new" label
- Suggestions never apply themselves. They wait in a Review list. The owner approves or skips each one, singly or in bulk.
- Saving from "+ New" in the web app runs the details and then the suggestions straight away, so they appear in the open save sheet a few seconds later (section 1b) and can be added or skipped there. The Vivaldi popup and the phone's share sheet get the same later (2026-12-19, the owner chose web and Vivaldi first).
- AI is asked once per bookmark, so a skipped suggestion never comes back. It returns at most 3 existing categories, never one the bookmark is already in, and drops weak guesses. A "+ new" category that already exists becomes a suggestion of that category.
- Approving a "+ new" suggestion that other bookmarks also got creates the category once; their suggestions then point at it.
- Review is in the desktop sidebar under Browse and is a tab on the phone, each showing the number of waiting suggestions. Each approval or skip shows an Undo notice; Undo of a "+ new" approval also puts the new category in Trash if nothing else is in it. "Approve all" approves every waiting suggestion at once.
- If AI isn't set up yet, is rate-limited, or today's AI budget is used up, the bookmark simply waits and is asked later. Saving is never affected.
- For the Raindrop import:
  - each Raindrop collection becomes a category, and bookmarks stay where they were
  - imported bookmarks get no one-by-one suggestions, so Review isn't flooded
  - instead AI proposes new categories in groups, for example "38 bookmarks could go in Sourdough". Each group is approved or skipped in one tap, and the owner can untick single bookmarks first.
  - this runs in the background over several days, within the AI's daily budget
- `CAT-3` After the Raindrop import, Review shows grouped suggestions, not thousands of single ones.
- `CAT-1` No AI action ever removes a bookmark from a category.
- `CAT-2` Approving a "+ new" suggestion creates the category and adds the bookmark to it.

### 4.5 Other organizing features (Must, Phase 1)

- **Favorites:** a star on any bookmark, plus a Favorites filter. Favorites is not a screen of its own: it is the Library with the Favorites filter on, and the old `/favorites` address opens that (the owner, 2026-12-19: a filtered view reuses the Library list instead of being a separate screen).
- **Notes:** one Markdown note field per bookmark. The save sheet's "What caught your eye?" text fills its first line.
  - The editor shows formatted text, not Markdown symbols, and saves Markdown behind the scenes.
  - It has 8 buttons: bold, italic, strikethrough, link, bullet list, numbered list, checklist and heading. On the phone they sit in a slim bar above the keyboard.
  - Pasting a link makes it a link. Typing "- ", "1. " or "[ ] " starts a list or checklist.
  - A "Has notes" filter toggle (section 5.2) shows only bookmarks with a note. Text notes (section 2.5) also have their own type filter.
- **Editing:** The owner can edit a bookmark's title, link (with a warning that it changes what is saved), cover (pick another picture from the page, or none), note, categories and tags.
- **Share:** "Share" in the ⋯ menu opens the phone's normal share menu. It sends the title and the cleaned link. A text note sends its text. A photo or file bookmark sends the file. The note is never included.
- **Select many:** select several bookmarks, then add a category or tag, add them to Favorites (or take them out, when all have a star), archive, or delete them.
  - The selection bar sits along the bottom (on desktop, under the list), light on dark like the Undo notice, which shows just above it. It has no separate shortcut buttons for recent categories: the Add to category picker lists them first (the owner, 2026-12-24).
  - The selection stays after Add to category, Add tag and Favorites, so several actions can follow on the same bookmarks. Archive and Move to Trash end it, as those bookmarks leave the list.
  - Add to category and Add tag only add: what the bookmarks already have stays. Each action shows an Undo notice that undoes exactly what it changed.
  - Start: the Library's ⋯ menu and an open category's ⋯ menu have Select many, on the phone and on a computer (no separate button). On a computer, Ctrl-click on a bookmark also starts it; on the phone, long-pressing a bookmark selects it (it doesn't open the right-click menu). × on the bar stops selecting.
  - Every action, and its Undo, shows at once while the server saves in the background (spec 1); a refused change goes back with a notice.
  - Desktop: Shift-click selects a range, Ctrl-click adds or removes one bookmark.
  - Right-clicking a bookmark offers "Add to category…" with the same picker.
- **Trash:**
  - Deleted bookmarks and categories go to Trash and can be restored.
  - Emptying Trash removes them for good.
  - Nothing is removed from Trash automatically. Items stay there until the owner empties Trash or deletes them one by one.
  - The Trash screen lists deleted bookmarks and categories, newest first, each with Restore and Delete forever. On the phone and desktop it opens from the Library's ⋯ menu, and shows under the Library (phone tab and sidebar).
  - A category that went to Trash with its subcategories is one row ("Category and 2 subcategories"); Restore and Delete forever cover them all.
  - Delete forever shows the Undo notice first, and the item is removed only once the notice has gone without Undo.
  - Empty Trash asks once, then works the same way: everything leaves the list at once, with an Undo notice, and Trash is emptied only once the notice has gone without Undo.
- **Archive:** archived bookmarks leave the main list but stay searchable when the Archived filter is on. Archive is not a screen of its own: it is the Library with the Archived filter on (in the Filters panel), and the old `/archive` address opens that (the owner, 2026-12-19).

### 4.6 Should

- Merge categories and clean up empty ones (Phase 6).
- Drag bookmarks onto a category in the desktop sidebar, and press C to open the category picker for the selection (Phase 6).

---

## 5. Finding: search, filter and sort

### 5.1 Search (Must, Phases 1 to 2; page text Phase 4)

- Search covers everything except Trash. Archived results show an "Archived" label.

- One search box, always in the same place: the top of the screen on the phone, the `/` key on desktop.
- Searched fields, in ranking order:
  1. title
  2. categories and tags
  3. note
  4. Reddit post text and comments, plus links mentioned
  5. saved page text (from Phase 4)
- Bookmarks the owner opens often get a small boost.
- Matching is forgiving: typos, plurals and word order don't matter.
- Results update as the owner types, aiming for about 300 ms.
  - All search runs on the server, so there is one search engine and one ranked list.
  - Offline, the phone shows matches on titles and categories from its own copy, labelled "Offline: titles only".
  - Typos are handled with trigram matching on titles, categories and tags.
  - The owner saves English and German pages. Each bookmark's language is detected, and word matching handles plurals and word forms in both languages. Other languages are matched word for word.
  - A result the owner is about to tap never jumps out from under their finger.
- Each result shows why it matched, with the matched words highlighted in a snippet, for example "in a comment by u/…" or "in your note".
  - Built so far (2026-12-18): when the title doesn't contain all the searched words, a line under the result says where they were found, "In your note", "In the description" (the page's summary, for example Raindrop's excerpt) or "In the link", followed by a short snippet with the words in bold. Comments and page text join when their search does.
- Tapping the empty box shows recent searches and saved searches. The last 20 searches are kept on each device only.
- When nothing matches, the app suggests removing the narrowest filter. Never a dead end.

**Acceptance checks**
- `SRCH-1` On the 9,000 imported bookmarks, results appear in about 300 ms after typing stops, on the phone and on desktop. Offline, title matches still appear.
- `SRCH-2` Golden set: The owner supplies 20 to 30 real searches, each with the bookmark they expect at the top. They run on every pull request, and a change that worsens any of them can't be merged. The owner supplies them before Phase 1 ends. The real searches stay private; a public set of searches over a made-up library runs alongside them (`tests/golden/`).
- `SRCH-3` A typo of one letter still finds the bookmark.
- `SRCH-4` Searching "Rezept" finds a German page titled "Rezepte", and "recipe" finds "recipes".

### 5.2 Filters (Must, Phase 1)

- Filtering is done mainly by tapping. A Filters button opens a panel: a bottom sheet on the phone, a side panel on desktop. The panel offers:
  - the category tree
  - a searchable tag list
  - content types as icons
  - date presets (today, this week, this month, this year) plus a calendar range
  - sites and subreddits
  - toggles: favorite, unread (Phase 5), has notes, has highlights (Phase 6), archived, needs details, and reminders (Phase 5: upcoming, overdue, done)
  - each option appears once its feature is built
- Filters and sort work the same in every list: the Library, the Inbox and a category. Favorites and Archive are the Library with the Favorites or Archived filter on (changed 2026-12-19), so they share the Library's remembered sort. With only one of them on and nothing found, the list says so in its own words ("No favorites yet", "Nothing archived").
- With no filter on, one-tap quick chips sit under the search box: Favorites, Reddit, Has notes and Needs details.
- Tapping a category or tag anywhere in the app also filters by it.
- Active filters show as chips under the search box.
  - Exception: when exactly one category is on, it is shown as the page's title, with a Back arrow, instead of a chip, so the same thing isn't shown twice. Other filters inside it still show as chips, and Clear all keeps the category.
  - Tapping a chip removes it.
  - Chips don't show counts. The result count above the list (for example "16 bookmarks") already shows the effect, and the Filters button shows how many filters are on.
  - Clear all is one tap.
- Typing `r/Name`, `#tag` or a year turns into the matching chip. This is an optional shortcut.
- `FILT-1` Adding or removing a filter updates the list in about 300 ms (the same target as search).
  - Switching on Favorites, Has notes, Needs details, a content type or a site hides the bookmarks on screen that it leaves out at once, even while an earlier change is still saving; the full list from the server follows. Other changes (a category, a date, Archived, or taking a filter off) need bookmarks the screen doesn't have yet, so they show the list once the server answers.
- `FILT-2` Every filter option shows its result count, so the owner never filters into an empty list without seeing 0 first.
- A count shows what choosing that option would give, with every other filter that is on. Options in one group (for example two content types) mean "any of"; different groups must all match.
- Filters are kept in the page address, so a filtered list survives a reload and Back.

### 5.3 Sort (Must, Phase 1)

- A search starts with its results in best-match order. The sort button stays while searching, with "Best match" first, so the owner can sort the results another way. A sort picked during a search is for that search only: ending the search brings back the place's own sort, and a new search starts on Best match again.
- The count of results stays visible while searching ("12 bookmarks for “rye”").
- The options are: newest, oldest, last opened, title, manual order, or random.
- Each category remembers its own sort choice. The Library and the Inbox remember theirs on each device.
- Random keeps the same order until the owner picks Random again ("Shuffle again").
- Last opened puts the most recently opened bookmark first; bookmarks never opened come after, newest saved first. Manual order arrives with dragging; until then it isn't offered.

### 5.4 Should and Later

- Search shortcuts: "exact phrase", -exclude, type:, date ranges (Should, Phase 6).
- Search by meaning, so "that sourdough thread" finds "My levain keeps dying" (Should, Phase 6).
- Saved searches that act like smart categories (Should, Phase 6).
- Layouts: list, grid, headlines or moodboard, chosen per category (Should, Phase 6).
- Ask the library questions in plain language (Later).

---

## 6. Reading and annotating

### 6.1 The bookmark page (Must, Phase 1; tabs arrive with their features)

- On the phone a bookmark opens as its own screen. On desktop it opens in the right panel (section 1b).
- On the phone, the phone's Back button (or Back gesture) closes the bookmark and returns to the list, in the app and in a phone browser. Closing it with × does the same. In the app, Back otherwise goes back to the previous Shoebox page, and leaves the app only from the first one.
- The open bookmark and its tab are part of the page address, so reloading the page, or opening a copied link, shows the same bookmark on the same tab, in the same place (Library, category, filters, search). A bookmark still opens on Page when the owner opens it from the list. On the phone, Back closes it after a reload too. (Added 2026-12-19, Issue #86: the owner lost their place on a reload.)
- The top bar has Back (phone) or × (desktop, at the left end), then Open original, Star and ⋯. Everything else is in the ⋯ menu.
- Four tabs sit under the top bar: **Page · Reader · Saved copy · Details**.
  - On the phone, swiping left or right moves to the next or previous tab, also when the swipe starts on the live page in the Page tab. A sideways swipe that the shown site uses itself (for example a picture carousel) stays with the site.
  - **Page** (Must, Phase 1): the live site shown inside the app. This is where a bookmark opens, Reddit included.
    - Some sites don't allow being shown inside another web page. The detail job (section 2.3) records whether the site allows it, so the Page tab shows the fallback at once: "can't be shown here", with buttons for Saved copy and Open in new tab.
    - The Android app's built-in browser can show any site.
  - **Reader**: clean text and pictures in the app's own style, with a text-size (Aa) button. For Reddit (Must, Phase 2) it shows the saved post, the full comment tree and "Links mentioned" (section 3). For other pages it is the clean reader view (Should, Phase 4; brought forward by the owner, Issue #106): the article found on the page, read in the background after the details, with "Getting the Reader text" while that runs and "No Reader text for this page" when the page has no article.
  - **Saved copy** (Must, Phase 4): the snapshot, showing the page as it looked when saved (section 8.3). Reddit gets one too.
  - **Details** (Must, Phase 1): the title and one meta line, the description (the page's summary, when it has one), status banners (needs details, reminder), categories, tags, the note and the Save history. A small dot on the tab means the bookmark has a note.
- A tab whose feature isn't built yet is hidden. Text notes have no page, so they show Details only.
- A bookmark always opens on Page, except that a search hit inside a Reddit comment opens Reader at that comment.
- `VIEW-1` A site that refuses to be shown inside the web app shows the fallback on the Page tab straight away, not an empty frame.
- `VIEW-2` A saved article shows its text in the Reader tab without the site's menus, ads or scripts, and Aa changes the text size. A page with no article says so instead of staying empty.

### 6.2 Opening and reading

- **Open the original or the saved copy (Must, Phase 4).** Every bookmark offers "Open original" in the top bar and the Saved copy tab. Opening either records an activity event and updates `last_opened_at`.
- **Track last opened (Must, Phase 1).** Every open updates `last_opened_at` and `open_count`. In the web app, an open is the owner opening a bookmark: clicking it in the list, or "Open it" after saving it again. A new save that shows itself right after saving doesn't count, or every new save would look opened. Switching tabs inside the page doesn't count again, and neither does "Open original" from that page, since the bookmark is already open. Opening it again later counts again. Bookmarks in Trash don't count opens. Opens are known only from when the owner starts using Shoebox: imported bookmarks start unopened.
- **Should:**
  - Clean reader view with theme and text size, in the Reader tab (Phase 4).
  - Unread, reading and read states, with a read queue (Phase 5).
  - Highlights in colours with notes (Phase 6). Highlights work in the reader and on live pages in Vivaldi. Imported Raindrop highlights are kept from Phase 3.
  - AI summary and key points (Phase 6).
- **Later:** read articles aloud; searchable YouTube transcripts.

---

## 7. Rediscovery, reminders and insights

### 7.1 Rediscover feed (Must, Phase 5)

- A Rediscover tab shows 5 bookmarks a day. The number can be changed in Settings.
- They are drawn from three pools:
  - random
  - forgotten (not opened in a long time)
  - on this day in past years
- Each card shows the title, cover, categories and the first line of the note, labelled "Note".
- Swipe or tap to keep, archive, recategorize or snooze.
- Each action is logged in `rediscover_log`, so items the owner skipped repeatedly come back less often.
- A bookmark shown in Rediscover isn't shown again for at least 30 days unless the owner snoozed it.

### 7.2 Remind me later (Must, Phase 5)

- One-tap presets: tonight, tomorrow, this weekend, next week, next month, or pick a date.
- Preset times: tonight = 20:00, tomorrow = 09:00, this weekend = Saturday 10:00, in the owner's time zone. Each can be changed in Settings.
- A reminder can be set from:
  - the save sheet
  - any bookmark
  - Rediscover
- The reminder is scheduled on the phone itself, so it arrives on time even offline. Exact-time reminders need Android's "Alarms and reminders" permission, which Settings › Phone checks. From the notification, the owner can:
  - open the bookmark
  - mark the reminder done
  - snooze it again, using the same presets
- A reminder set on desktop reaches the phone at its next background sync, which Android allows every 15 minutes at most. So a reminder set on desktop for the next few minutes can be late.
- Times are kept in UTC and shown in the owner's time zone (Settings › Account), so daylight-saving changes don't move them.
- Server-sent push (alerts from the server, exact desktop-set reminders, desktop notifications) is a later idea (Issue #47).
- The Reminders filter shows upcoming, overdue and done reminders.
- `REM-1` A reminder set for "tomorrow" arrives at the preset time.
- `REM-2` Snoozing from the notification reschedules it without opening the app.
- `REM-3` A 09:00 reminder still arrives at 09:00 across the March and October clock changes.

### 7.3 Should

- Morning notification with one Rediscover item. It is off by default, with an on/off switch and the owner's choice of time (Phase 5). Scheduled on the phone.
- Weekly digest as a notification, with an on/off switch and the owner's choice of day and time (Phase 5). Scheduled on the phone, using its own copy of the library.

### 7.4 Parked

- Spaced review of items the owner chooses to remember. This is not planned.

### 7.5 Insights (Should, Phase 6)

Insights show what the bookmark history says about the owner's interests, habits and forgotten saves. The full list of 20 ideas is in Issue #37, and the screen design is in the prototype. Like every Should feature, this section is expanded in its own pull request before it is built.

- Insights have their own screen: the 5th phone tab, and a link under Browse in the desktop sidebar.
- Five tabs cover the 20 ideas: Interests, Habits, Forgotten, Sources and Reports.
- Shared controls at the top apply to every tab: a time range (12 months, 3 years, All time) and a category chip that zooms the whole screen into a category and its sub-categories.
- It must be interactive, so the owner can dig deeper. Every bar, square, number and row can be tapped:
  - a category zooms the whole screen into it
  - anything else opens the matching bookmarks in the normal library list, with a filter chip and a back arrow to Insights
- Comparisons with the period before always show where they exist. There is no Compare switch.
- Charts are made by hand from HTML and CSS, with chart colours from the design tokens. No chart library.
- It uses only data the app already keeps. For bookmarks from before the app, only save dates exist: opens and keeps start when the owner starts using Shoebox.
- Not included yet, each needs the owner's yes and a data-model change: a search log, a "read at" time, the article author, and a history of category moves.
- AI-named "eras" need search by meaning (section 5.4, Phase 6).

---

## 8. Library health and data

### 8.0 Import safety rules (Must, apply to every import)

1. **Dry run first.** The whole file is read and checked, and nothing is written. The owner sees the counts (new, already saved, merged, skipped) and every problem found, such as a missing link, a bad date or an unreadable row.
2. **Staging first.** The full import runs on the staging copy. The owner spot-checks it there, and only then does it run on live.
3. **Backup first.** A fresh backup is taken just before the live import.
4. **Nothing silently dropped.** Every row in the file ends up as exactly one of: imported, merged into an existing bookmark, or skipped with a reason. The numbers must add up to the row count, or the import stops. Skipped rows can be downloaded as a list.
5. **Count checks.** Bookmarks per category after the import are compared with the counts in the source (for Raindrop, per collection), and any mismatch is shown. If the check can't run (for example the database doesn't answer), the screen says so and offers Check again, instead of showing counts it didn't make.
6. **Spot-check screen.** 20 random imported items are shown side by side with their original row.
7. **Originals kept.** The uploaded file is stored, and each imported item keeps its original row, so details can be re-read later without re-importing.
8. **Undo a whole import.** Every item is tagged with its import run. "Undo this import" removes what that run added and reverses its merges.
9. **Safe to stop and re-run.** If an import is interrupted, it continues where it stopped. Running it again never creates duplicates.
10. **Tested on real data.** Before the importer is built, the owner provides their export files.
    - Automated tests run on a small anonymised sample covering the awkward cases: non-English text, commas and quotes in titles, nested collections, the same link twice in the file, missing dates, very long notes, and highlights.
    - The full files are test-imported into staging.

11. **Runs in the cloud.** Once the file is uploaded and the owner approves the dry run, the import, the AI suggestions and the snapshot work all run on the server side in batches. The owner's phone and computer can be off. Progress is shown in the app and in Settings › Background work. The app shows a notice when each stage has finished, next time it's opened. The one exception is Reddit comments for imported Reddit links: Reddit blocks servers, so those are fetched later from the phone or Vivaldi (section 3).

- `IMP-4` A dry run writes nothing, and its counts match the real import.
- `IMP-5` Imported + merged + skipped always equals the number of rows in the file.
- `IMP-6` "Undo this import" returns the library to exactly its state before that import.

### 8.1 Raindrop import (Must, Phase 3)

- The owner uploads Raindrop's exported CSV, or its HTML file as a fallback.
- What is kept:
  - links and titles
  - saved dates
  - collections, which become categories with their nesting
  - tags, notes, excerpts and highlights
- How the file's details are read (checked against the owner's real export, 2026-12-14):
  - The CSV is the main source; the HTML has no excerpts or Raindrop ids. The excerpt becomes the bookmark's description.
  - Unsorted bookmarks go to the Inbox (no category).
  - A collection path is split only on `" / "`, so a name that contains `/` stays one name. Collections with the same path become one category, which merges the two `Self / Health` collections (the owner, 2026-12-14). Collections that differ only in capitals ("No Code" and "No code") also become one, because category names are unique ignoring capitals (section 4.1); the dry run lists this.
  - A path deeper than 3 levels keeps its first 2 levels and joins the rest into the third name; the dry run lists it.
  - Tags: `IFTTT` and the `reddit <name>` tag that IFTTT adds beside it are replaced by one tag, `via IFTTT`, and date tags such as `October 17 2023` are dropped (the owner, 2026-12-14).
  - A link saved by a tab-suspender extension (`chrome-extension://…uri=…`) is saved as the real link inside it.
  - A row with no usable link is skipped with its reason. A row with an unreadable date is imported with the import time, and listed in the dry run.
  - A link that appears twice in the file, or is already in the library, is merged into that bookmark: its categories are added (never removed), a new note is added below the old one, and the earliest saved date is kept. The other save goes into the bookmark's Save history (section 2.1) as a 'saved' entry with its own date and device (the import, or the app's own save if that was later); importing the same file again adds no new entries, and Undo removes them.
- The import can be re-run without creating duplicates: bookmarks are matched on `raindrop_id`, then on the normalized URL.
- Progress and results are shown, and stored in `imports`. Each row is stored in `import_items` with its original row and its outcome.
- The rows are read in the browser (the dry run needs nothing but the file and a check of which links are already saved), uploaded, and then turned into bookmarks by the background worker in steps of 1,000 rows. The owner can leave the page once the upload has finished. Each step (reading and checking the file, uploading, importing) shows a progress bar with a count and, once it can be worked out, the time left, and the upload says to keep the page open until it finishes.
- Until tags, favorites and highlights exist in the app (Issue #11 and Phase 6), the import keeps them in each stored row, and they are added from there when those features arrive. Nothing needs re-importing.
- "Undo this import" removes the bookmarks and categories it made and puts merged bookmarks back as they were. Imports are undone newest first, so a later import that merged into an earlier one can't leave anything behind.
- Snapshots are brought across in this order:
  1. Raindrop's own copies, through the API (`GET /rest/v1/raindrop/{id}/cache`, Pro), if the owner's token works. These are plain downloads, run by the normal job worker.
  2. Fresh snapshots of links that still work and have no Raindrop copy. These run only when the owner starts a batch in Settings › Background work › Snapshots ("Run next batch", showing how many are left), so the free GitHub minutes are never used up by surprise.
  3. Wayback Machine copies for dead links.
- `IMP-1` All ~9,000 bookmarks import with their correct categories and saved dates.
- `IMP-2` Running the import twice creates no duplicates.

### 8.1b LifeFeed import (Must, Phase 3)

- The owner uploads LifeFeed's JSON export. The exact fields are checked against a real export file before this is built.
- Each link is matched against the library with the same smart URL matching as the duplicate finder (section 8.5).
  - A link already saved is not added again. Its LifeFeed save date is added to that bookmark's Save history, and any LifeFeed categories or notes are merged in. Existing categories are never removed.
  - A new link becomes a bookmark, keeping its LifeFeed save date.
- Before anything is written, the owner sees a summary, for example "42 found: 30 new, 12 already saved", and confirms.
- `IMP-3` Importing LifeFeed links that are already in the library creates no duplicates and adds a Save history entry instead.

### 8.2 Nightly backup (Must, Phase 1)

- Every night, all bookmarks and their related data are exported as JSON to file storage (R2), encrypted with a passphrase the owner keeps in their password manager. The background-work queue is left out: it only holds work in progress.
- The last 30 backups are kept.
- A manual backup is taken before any migration runs on live data. If it fails, the migration doesn't run.
- Once a month, the latest backup is restored into staging automatically. Each person in the backup is matched by email to their staging account; their staging rows are replaced and other staging accounts are left alone. The restore changes nothing unless every table's row count matches the backup. If that fails, Settings › Background work shows it.
- A failed nightly backup or restore test also opens a GitHub Issue (`bug`, `sev:urgent`), so the owner hears about it before the Settings screen exists.
- Files in R2 (snapshots, images, uploaded files) have one copy, which the owner accepted on 2026-12-13. The full export includes them, so the owner can make a copy at any time.
- `BAK-1` A backup can be restored into the staging database, checked monthly by the automatic restore.

### 8.3 Snapshots (Must, Phase 4)

- New saves are snapshotted in batches: a GitHub Actions run every few hours opens each new page in a headless browser and saves one self-contained HTML file to R2. Batching keeps within the free minutes.
  - Pictures, stylesheets and fonts go inside the copy up to 3 MB; pictures past that are left out.
  - The copy has no scripts. What the page's scripts showed before saving is kept.
  - A copy that fails is tried again after about 4 hours, a day and 3 days, then marked failed.
  - Reddit links are skipped: the phone makes their saved copy (section 3).
  - Pages that can't be copied are marked failed at once, with the reason: a missing page, a file such as a PDF (copies of files come later), or a link into a private network.
- Imported bookmarks are handled as in section 8.1.
- A saved copy is shown from a separate web address, with the page's scripts removed, so a saved page can never act inside Shoebox.
- Pages that need a login are saved by the Vivaldi extension from the open tab.
- Reddit images are stored with the post (section 3).
- Reddit blocks the cloud batch, so a Reddit post's saved copy is made on the phone: the background job that captures the comments (section 3, route 2) saves the finished page, with its comments loaded, as the saved copy. A post saved from Vivaldi gets its copy from the open tab.
- `SNAP-1` A bookmark whose original site is gone still opens its saved copy.

### 8.4 Broken-link checks (Must, Phase 4)

- A weekly job checks every link and flags dead ones. A strictness setting decides how many failures in a row count as dead.
- A dead link with no snapshot gets a Wayback Machine lookup.

### 8.5 Duplicate finder (Must, Phase 4)

- Smart URL matching ignores tracking parameters, `www.`, trailing slashes and mobile subdomains.
- The owner sees groups of duplicates and merges them. Merging keeps the categories, tags and notes from all of them.

### 8.6 Should

- Re-capture details or snapshot on demand (Phase 4).
- Export everything as CSV, HTML or JSON (Phase 6).

---

## 9. Settings (Must, phase as each feature needs)

Settings live on one screen, grouped by area. Every setting that's hard to understand or remember has an (i) tip saying what it does and why the owner might want it. They include:

- the Reddit comment cap
- the link-check strictness
- the morning notification switch and time
- the weekly digest switch, day and time
- the reminder preset times
- the number of Rediscover items per day
- the AI provider (Gemini or Claude)
- **Account:** email, signed-in devices (each can be signed out), time zone, sign out
- **Background work:** jobs waiting and failed (with Retry), the last backup and last monthly restore test, and **Snapshots**: how many bookmarks still need a snapshot, with a "Run next batch" button
- **Usage:** database, R2 storage and AI use against their free limits. A notification appears in the app at 80%.
- **Get started:** reopens the first-run card (section 1c)
- **Phone** (Android only): battery use "Unrestricted", notifications allowed, and "Alarms and reminders" allowed. Each is checked every time the app opens. If one has been switched back (by a phone update or a cleanup app), a warning shows here and in the app, with a Fix button that opens the right phone setting. It also holds the "Shake to report" switch.
- **AI:** "Include my notes for AI" (on by default)
- **Report a problem:** The owner types one line about what happened (optional) and presses Send. Shoebox files a GitHub Issue labelled `bug` in the private repo by itself, with the app version, the device, the current screen and the last few errors attached, never notes or page text. Claude picks it up from there. If filing fails (offline, no key), the report waits and is sent later; desktop also offers Copy as a fallback.
  - On the phone, shaking it opens Report a problem with the current screen filled in. Settings › Phone has a "Shake to report" switch (on by default, with an (i) tip) in case it opens by accident. Whether shake detection works well inside the app is checked in Phase 2.
  - Errors that repeat (3 times in a day, same error) are filed by themselves. Repeats of an already open Issue are added to it as a count, never as new Issues.
  - On a shared or self-hosted install, reports go to the repo set by the person running it; if none is set, Report a problem falls back to Copy.
- **Notifications:** whether the phone allows Shoebox to send notifications, with a button to allow them (or to open the phone's settings if they were turned off there)
- **Trash** (also in the Library's ⋯ menu)

## 10. Accounts, sign-in and multi-user (Must foundations in Phase 1; sharing features in Phase 7)

The app supports two ways of running, from one codebase:
- **Self-hosted:** a person runs their own copy on their own free accounts (Supabase, Vercel, Cloudflare R2, an AI key). Their copy has one user. This is how the owner's own copy starts.
- **Shared:** one copy serves several people, each with their own private library.

A self-hosted copy is simply the shared app with a single user. There is never a second version of the code.

**Foundations (Must, Phase 1)**
- Every row of user data has an owner. The database itself (Supabase Row Level Security) enforces that each person can only read and change their own rows. No query in the app can bypass this.
- All service accounts and keys live in settings or environment variables, never in the code. The AI key can also be set per person, so each user can bring their own.
- Sign-in: Supabase email magic link (a sign-in link sent by email). Each person signs in once on each device and stays signed in. Opening any page while signed out goes to sign-in first, and signing in (by the email link, or quick sign-in on a preview) then opens the page that was asked for, with its address, instead of the plain Library (added 2026-12-21, Issue #103).
- Until Shoebox has its own email sender (before Phase 2), the email holds only the link, because Supabase's free plan doesn't allow changing its built-in sign-in email. The link must be opened in the same browser that asked for it. Issue #63.
- Each device is listed in `devices`, so the owner can see and sign out their devices.
- Sign-in emails: Supabase's built-in sender allows only 2 sign-in emails an hour. That's enough for the owner. Before sharing, an email-sending service is added (Phase 7, the owner's OK needed).
- Quick sign-in on previews (the owner, 2026-12-18, Issue #119): each Vercel preview has its own address, so the sign-in doesn't carry over between previews, and 2 emails an hour runs out quickly. On a preview, the sign-in screen also shows "Quick sign-in (preview only)", which signs in to the staging database as the email set in `PREVIEW_SIGN_IN_EMAIL` (Vercel's Preview environment only), with no email. Live and a developer's computer never show it. Previews stay behind Vercel's own sign-in wall, which keeps the button private.
- The Vivaldi extension signs in through the web app: The owner signs in there once, and it hands the session to the extension.
- The Android app signs in through the web app too, because an emailed link would open the browser instead of the app (the owner, 2026-12-15). The app's start screen opens Shoebox's "Connect the phone app" page in the phone's browser. The owner signs in there if asked and taps Connect, and the browser hands the app its own sign-in through a link that only opens the app. The app keeps it in Android's secure storage. The library inside the app is then signed in as well, and stays so: if it ever shows the sign-in screen, the app signs it in again by itself.
- **Full account export and import (Must, Phase 3, built on the import safety rules in 8.0):** one file holds all of a person's bookmarks, categories, tags, notes, highlights, reminders and Save history, with snapshots alongside. It can be loaded into any copy of the app. This is how someone moves between self-hosted and shared, in either direction.
- `MU-1` A second test user can never see, search or change the first user's data, through the app or the database API.
- `MU-2` Exporting an account and importing it into a fresh copy reproduces the library exactly.

**Sharing features (Phase 7, built only when the owner decides to share)**
- Invite-only sign-up: The owner sends an invite, and nobody can join without one.
- Per-person settings, backups, AI key and usage limits, so one person can't use up the shared free tiers.
- Account deletion that removes all of that person's data and files.
- A simple admin page for the owner: users, storage used, and pending invites.
- Self-hosting guide and setup script: a step-by-step guide plus a script that creates the database tables, storage and settings in a fresh set of free accounts, and a documented way to pull in updates.
- Before going shared: move AI to paid keys or per-person keys (the free Gemini tier may use content to improve Google's products), review hosting plans (Vercel's free Hobby plan is for personal, non-commercial use), and run a security review.

## 11. Desktop and extras

- **Should:** keyboard shortcuts and a command palette (Phase 6).
- **Later:**
  - upload PDFs and EPUBs and read them in the app
  - connect Claude to the library through MCP
  - Watchers that alert when a page or price changes
- **Parked (not planned):**
  - an Android home-screen widget
  - share a category as a public page
  - Vivaldi address-bar search

## 12. Not building (on purpose)

Each person's library is private (section 10), so the app leaves out:

- team members and shared editing
- embeds
- third-party integrations beyond those listed here
- reading streaks
- multiple languages
- an iOS app

---

## Roadmap and phase acceptance

A phase is done when all of its Must checks pass and the owner has tried them on their phone.

| Phase | Scope | Done when |
|---|---|---|
| 0 | Reddit test app on Android, plus a cloud snapshot test of Reddit pages. Also measures the share sheet's cold-start time and whether the owner's 20 most-saved sites can be shown in the Page tab. | `RED-1` to `RED-3` and `RED-5` measured and reported; `SAVE-1` cold start measured; a save made after 3 days without opening the app still uploads; exact-time reminders allowed on the owner's foldable phone |
| 1 | Thin end-to-end slice first (save, background job, store, search, display). Then the design system, the app shell (section 1b) and the bookmark page with its Page and Details tabs, the full data model, sign-in, web list and search, filters, sort, categories, tags, the Vivaldi extension and nightly backup | The owner saves from Vivaldi daily; `EXT-*`, `SRCH-*`, `FILT-*`, `NAV-1`, `VIEW-1`, `BAK-1` pass |
| 2 | Android app, share sheet, offline queue and sync, Reddit capture on the phone, text notes, photos and files, shake to report | The owner stops opening Raindrop to save; `SAVE-*`, `NOTE-*`, `FILE-1`, `SYNC-1`, `RED-4` pass |
| 3 | Raindrop and LifeFeed import, AI categories, icons and tags, AI text reading for photos and PDFs | `IMP-*`, `CAT-*`, `TAG-*`, `FILE-2` pass |
| 4 | Snapshots, open saved copy, link checks, duplicate finder | `SNAP-1` passes; imported snapshots spot-checked |
| 5 | Rediscover, reminders and notifications (scheduled on the phone) | `REM-*` pass |
| 6 | Should features, including Insights (section 7.5), in an order the owner picks | Per feature |
| 7 | Sharing features (section 10), only when the owner decides to share | `MU-*` pass, security review done |

Keep Raindrop Pro until Phase 4 is done and the imported snapshots have been spot-checked.

## Open questions for the owner

All answered on 2026-12-13:
1. Rediscover shows 5 items a day, adjustable in Settings.
2. Reminder presets: tonight 20:00, tomorrow 09:00, weekend Saturday 10:00, adjustable in Settings.
3. Trash is never emptied automatically.
4. The weekly digest is a push notification.
5. Sign-in is an email magic link.

Answered in the gap review on 2026-12-13: see `docs/decisions.md`.

Still OPEN:
- Paid Reddit options, decided only if Phase 0 fails.

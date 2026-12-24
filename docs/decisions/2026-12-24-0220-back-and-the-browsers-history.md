**2026-12-24: An open bookmark's Back step is known by the browser's own name for it, and going back off it is handled without Next.js.**

How the browser's Back closes an open bookmark on every screen size (spec 6.1, `use-back-closes.ts` and `use-open-address.ts`):

- **Finding the step.** Opening a bookmark adds one step to the history. It used to be recognised by a mark in the step's saved state, but Next.js throws that away whenever it writes the address (a filter, a category change), and Back or × then left a stray step. Now it is recognised by the Navigation API's `key`, which stays the same through address changes and reloads. The keys are kept in `sessionStorage` for reloads. Current Chrome, Firefox and Safari all have this API; in an older browser, Back leaves the page, as on any site.
- **Closing without a flash.** The step under the bookmark still holds the address from before it was opened. If Next.js handled that Back, it would fetch and show the older list, and cancel a filter that was still loading. So that one Back is stopped before Next.js sees it, and the step is given the address and page that are on screen.
- **Keeping `?open=` in the address (Issue #148).** The Next.js router doesn't notice a bookmark opening or closing, so whenever it wrote this list's address the bookmark in it was missing or out of date, and after a server action it even added a step for that. Now its address writes for the list on screen pass through one small wrapper (`keepBookmarkInAddress`), which puts the bookmark back and never adds a step to where we already are.

What could break it: the second point copies Next.js's own saved state (`history.state`) from one step to another and relies on our `popstate` listener running first (the capture phase). The third relies on Next.js writing the address with `history.pushState` and `replaceState`, marked with `__NA`. A Next.js upgrade that changes any of this would show up in `e2e/back-closes-bookmark.spec.ts`; read this file before changing those tests to pass.

Not chosen:

- Letting Next.js go back and then putting the filters back with `router.replace` (the first version). It showed the old list for a moment, fetched twice, and lost a search or filter that was still loading.
- Telling the router about `?open=` with a plain `history.replaceState(null, "", address)`, the way Next.js documents. That cancels whatever the router is doing: a list still loading was lost, and a quick Undo after Archive made the bookmark blink.

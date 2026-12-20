**2026-12-19: The open bookmark and its tab live in the page address (`?open=<id>&view=<tab>`), written with the browser's own history calls, not the Next.js router.**

Issue #86, spec 6.1. A reload closed the open bookmark because it lived only in the page's memory. Putting it in the address means a reload, or a copied link, shows the same bookmark on the same tab.

- The address is rewritten in place (`history.replaceState`), so opening a bookmark doesn't add a Back step on desktop. On the phone `use-back-closes.ts` still adds the bookmark's own step, and the address is written into that step.
- Going around the router means the list isn't loaded again from the server each time a bookmark or tab changes. Next.js keeps `useSearchParams` in step with these calls.
- Page, where every bookmark opens, is left out of the address (`view` only appears for Reader, Saved copy or Details).
- After a reload on the phone the browser keeps the bookmark's history mark on the current step; it is taken off before a new step is added, so Back still closes the bookmark.
- Only a bookmark that is in the loaded list can be restored. Today the list holds the first 200, the same ones that can be clicked. When paging arrives (#6), a reload may need to load the open bookmark on its own.

**2026-12-21: Auto-fill sends the open tab's page to Shoebox, which reads it with the same code as the fetch_details job.**

When a "needs details" bookmark is opened in Vivaldi (spec 2.2, DET-1), the extension sends the page as the browser shows it (its HTML, at most 2 million characters) to `POST /api/extension/details`. The server runs `fetchDetailsJob` with a fetcher that returns that page instead of fetching it. So a bookmark fixed in Vivaldi gets exactly the same title, description, site and type as one fixed by a retry, and Reddit links keep their own rules. There is no second details reader in the extension.

- The extension only sends pages on its own copy of the "needs details" list (from `/api/extension/links`), and each one at most once while the browser runs. The server also refuses any page that isn't a bookmark marked "needs details". Pages the owner merely visits are never sent.
- The switch is the "all sites" access itself (`chrome.permissions`), not a separate setting, so it can't be on without the access, or the other way round. Turning it off gives the access back.
- The list is fetched again every 30 minutes, so a bookmark marked "needs details" a moment ago is filled in at the next open after that.

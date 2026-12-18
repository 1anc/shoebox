**2026-12-15: The Vivaldi extension is built with Vite, keeps the saved-links list itself, and queues saves it can't send.**
- Built with Vite (already in the project under Vitest) and Chrome's type definitions. The owner approved both. The extension is TypeScript and reuses the shared link rules (`@shoebox/core/url`) and the design system, so nothing is copied.
- The "already saved" mark: the extension downloads the list of saved links (in their duplicate-spotting form) after connecting and every 30 minutes, and checks each tab itself. Rejected: asking Shoebox about every page the owner opens, which would send their browsing to the server.
- A save that can't reach Shoebox is kept in the extension's storage and retried every minute and whenever the popup opens, like the phone's offline saves (spec 2.1).
- The toolbar mark's colour is worked out from the brand dials in `tokens.css`, because the browser's badge can't read CSS.

**2026-12-19: On the phone, an open bookmark adds a step to the browser history, and the app's Back asks the page first.**

The owner pressed Back on an open bookmark and the app closed (Issue #64). Capacitor's app does nothing with Back by itself, so Android closed the app. On a phone an open bookmark covers the list, so it should behave like its own screen.

- The web app adds a history step (`history.pushState`, keeping Next.js's state) when a bookmark covers the list, and closes the bookmark when that step is taken off. × takes it off too, so Back never reopens a closed bookmark. This also fixes Back in a phone browser, with no app code. A wide screen adds no step: there the bookmark sits beside the list.
- The app's Back calls `window.shoeboxBack()` on the page. If the page handled it (true), that's all. Otherwise the web view goes back a page, but only to a Shoebox page and never to a sign-in step (a used sign-in link would fail). From the first page, Back leaves the app as usual.
- Not chosen: the Capacitor App plugin's back-button event. It would be a new library, and it can't tell a sign-in step from a library page.

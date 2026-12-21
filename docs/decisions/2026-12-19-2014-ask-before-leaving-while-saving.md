**2026-12-19: While a change is still on its way to the server, closing or reloading the page asks "Leave page?" first.**

Why: every action now shows at once and the server confirms about a second later (decision 2026-12-19-1550). Closing the tab inside that second could lose a change that already looks done. The owner chose never to risk losing data, so the instant-action helper (`useInstant`, architecture pattern 14) turns on the browser's own "Leave page?" question while any change is still being saved, and turns it off again once the server has answered.

Downside accepted: the question is the browser's own plain box, and it can show if the owner closes the page right after an action. Moving around inside the app never asks, because the change keeps going.

Tests: `e2e/instant-actions.spec.ts` closes the page mid-save (it asks) and after the save (it doesn't).

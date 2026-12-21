**2026-12-21: Preview test runs use a stand-in AI, and previews get their own Gemini key.**

Live and every preview shared one Gemini key, and Google counts the free daily allowance per Google project. In one hour the preview checks of three branches made 196 Gemini calls (148 icon suggestions for the sample Raindrop import's categories, the rest category suggestions for saved test links) and none came from live, yet live's suggestions stopped until the allowance reset. The app's own budget (`AI_DAILY_BUDGET`) is per owner, so it never capped the total.

The owner chose both fixes:

- The preview check's test account is marked `app_metadata.ai = "stand-in"`. On previews its AI jobs get each task's fixed stand-in answer instead of calling Gemini. Live ignores the mark. Only the admin key can set it. One step in `saving.check.ts` switches the mark off and checks that real suggestions still arrive.
- Previews get a second free key from a separate Google project (`GEMINI_API_KEY` for Vercel's Preview environment only), so nothing on previews can use up live's allowance.

Downside: imports and most saves in test runs no longer exercise the real AI. The one real step keeps the AI path itself covered.

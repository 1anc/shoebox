**2026-12-14: Phase 0 test setup.**
- The test app has two share targets, so their speed can be compared on the owner's phone: "Shoebox fast" (a tiny native Android screen, no web view) and "Shoebox web" (the Capacitor web view with the send-intent plugin, now published as `@mindlib-capacitor/send-intent`).
- The phone's background job reads each Reddit post three ways (Reddit's JSON pages, old.reddit.com, www.reddit.com) and keeps the raw answers, so Phase 0 shows which way works from a phone.
- The cloud snapshot test uses Playwright, a free headless-browser library (the owner approved). Phase 4's snapshot job is expected to use it too.
- The test APK is signed with a throwaway key kept in the repo (`phase0-test-only.keystore`), so each new test build installs over the last one without losing test data. It is never used for the real app, whose key lives in GitHub's encrypted secrets.
- Test builds are attached to GitHub pre-releases named `phase0-build-N`, so they can be downloaded on the phone.

Why: Phase 0 must measure, not guess, before the real app is built.

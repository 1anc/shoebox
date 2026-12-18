# Phase 0 tests (Issue #2)

Throwaway tests that answer "will this plan work on the owner's phone?" before the real app is built.
Everything in this folder is deleted once the Phase 0 results are reported.

| What | Where | Spec check |
|---|---|---|
| Share speed: native screen vs Capacitor web view | `android-test/` | `SAVE-1` |
| Reddit capture from the phone, in a background job | `android-test/` | `RED-1`, `RED-2`, `RED-3` |
| A save after 3 days without opening the app still runs | `android-test/` | Phase 0 row |
| Exact-time reminders under the phone maker's battery management | `android-test/` | Phase 0 row, `REM-1`, `REM-2` |
| Saved copy of Reddit pages made in the cloud | `cloud-test/` | `RED-5` |
| Which of the owner's top 20 sites can be shown in the Page tab | `cloud-test/` | input for `VIEW-1` |

## The owner's steps on the foldable phone (about 20 minutes, then a few taps over a week)

**1. Install (once, about 3 minutes)**
1. Download `shoebox-test-N.apk` from the Claude thread (or the newest `phase0-build-N` pre-release on GitHub).
2. Open it. Android asks to allow installs from this source: allow it, then tap Install.
3. The phone may show "Unsafe app blocked" or a Play Protect warning: tap "More details" › "Install anyway". The app is only on your phone.

**2. Settings (once, 1 minute)**
Open "Shoebox test". Under "1. Phone settings", tap each Fix button and allow:
notifications, "Alarms and reminders", and battery "Unrestricted". Come back to the app after each one.

**3. Share 10 Reddit posts (about 10 minutes)**
In the Reddit app, open a post, tap Share, then pick "Shoebox fast" or "Shoebox web" (use both, about half each).
- Mix the kinds: text, image, gallery, video and link posts.
- Include 2 or 3 big threads with 500+ comments.
- Share some when the test app hasn't been used for a while (that measures a "cold" start).
- Each time, notice whether you're back in Reddit in under a second.

**4. Reminders (1 minute, then wait)**
Under "4. Reminders", tap "In 2 minutes", "Tomorrow 09:00" and "In 3 days, 09:00".
When one arrives, tap "Snooze 10 min" on the notification without opening the app.

**5. The 3-day test**
Don't open the test app for 3 days. Then share one more Reddit post to "Shoebox fast". Open the app a few hours later.

**6. Send the results**
Open the app, scroll to "5. Send the results", tap "Copy report", and paste it into the Claude thread.
Do this after step 3, and again after step 5.

## For Claude

- The APK is built by `.github/workflows/phase0-android.yml` on every push that touches `android-test/`, and attached to a pre-release `phase0-build-N`.
- The cloud test is started from Actions › "Phase 0 cloud test", with the links from the owner's report. Results are attached to a pre-release `phase0-cloud-N`.
- Run the tests with `npm test` in `android-test/` and in `cloud-test/`. The Android code itself only builds in GitHub Actions (no Android SDK in Claude's cloud machine).

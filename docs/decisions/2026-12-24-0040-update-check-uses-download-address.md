**2026-12-24: The phone's "Update available" check reads a small `latest.txt` file through GitHub's plain download address instead of GitHub's API.**

Why: the owner's phone (build 24) was never offered build 29, hours after it was published, while the release itself was correct. GitHub's API lets a caller that isn't signed in make only 60 requests an hour per internet address. Phone carriers and hotel networks put many people behind one address, so the limit can be used up by others, and the app then silently waits another hour. This is a likely cause, but it couldn't be confirmed from the phone. The download address (`github.com/<repo>/releases/download/<tag>/<file>`) has no such hourly limit. The Android workflow now uploads `latest.txt` (the release notes line, then the APK's name) next to the APK on `android-<app>-latest`. The app still asks the API if that file is missing, so a release made before this change still works. A fixed-name APK was considered, but the app needs the build number before downloading 1.5 MB.

Reviewed before hand-over by QA, the tech lead and security. Their points that changed the code:
- A check that hears nothing (no signal, a wifi login page, GitHub busy) used to cost a whole hour. It now retries after 5 minutes, which may matter as much as the API limit.
- Each check logs only its outcome (an HTTP status, or the API calls left), so a missed update can be explained next time.
- `latest.txt` is trusted only in the exact shape the workflow writes. A file in any other shape, or one over 4 kB, makes the app ask the API instead.
- The workflow reads the file back from the download address and fails if the app couldn't read it.

The build-number check isn't what stops a downgrade or a foreign file. Android's installer refuses an older version code, or an APK not signed with the app's key, whatever `latest.txt` says.

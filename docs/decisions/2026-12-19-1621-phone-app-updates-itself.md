**2026-12-19: The Android app updates itself from the repository's GitHub releases.**

Installing each new build by hand was slow for the owner. They chose an Update button inside Shoebox over Obtainium (another app to install and trust) and over the Play Store ($25 fee, against the no-spend rule).

- The app reads the public releases list (`api.github.com/repos/1anc/shoebox/releases`, no sign-in, at most every 3 hours) and offers the newest `android-<live|preview>-N` release that is newer than itself and was built from main (its notes start "Built from main,"). Builds from a branch are for trying a change and are never offered.
- Update streams the APK into an Android `PackageInstaller` session, so no file is left on the phone. Android shows its own confirm screen (it always does for apps outside the Play Store) and refuses a build not signed with the same key, so a wrong file can't replace the app.
- The app needs the `REQUEST_INSTALL_PACKAGES` permission; Android asks the owner once to allow it.
- No new library: plain `HttpURLConnection` and `org.json`, as the rest of the app.

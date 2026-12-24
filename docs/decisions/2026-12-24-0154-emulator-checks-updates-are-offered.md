**2026-12-24: An emulator test checks that an installed app is offered the next build, against a stand-in for GitHub.**

Why: build 24 was never offered build 29 (Issue #140), and no check noticed, because the checks only looked at the release and never at a phone. Now every pull request that touches the Android app installs it on an emulator and opens it, with a newer build waiting (Issue #149).

- The test never touches the real releases. A separate build type (`updateCheck`) looks for updates on the machine running the emulator. The apps we hand out can't be pointed elsewhere: their address is fixed when they are built, and the workflow checks that both addresses are GitHub's.
- It runs in its own job, without the signing key and with read-only access to the repository. The app under test is signed with a throwaway key.
- The phone's clock is moved forward instead of waiting out the app's 5-minute retry.
- A failure shows on the pull request. It doesn't stop a build started by hand from `main`, because waiting for it would add about 7 minutes to every build.
- Not covered: the live app while signed in (the test uses the test app, signed out), downloading and installing the update, and an app that is only ever used from the share sheet. Only the app's main screen looks for updates today (Issue #143), so the test checks that sharing first doesn't get in the way of the offer.

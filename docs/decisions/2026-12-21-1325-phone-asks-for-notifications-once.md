**2026-12-21: The phone app asks Android once for permission to show notifications, and the Reddit reader restarts if Reddit reloads its page.**

Android 13 and later hide an app's notifications until the person allows them, so the "Saving comments…" notification (spec 3) never showed on the owner's phone (bug #127). The app now asks once, when it opens. If the owner says no, comments are still saved, just without the notification, and the app doesn't ask again (Android also stops showing the question after two refusals).

The same day, one of two shared posts timed out with no comments. The reader is put into Reddit's page, and a reload of that page throws it away. The app now notices a page with no reader and starts it again, up to 4 times. A timeout is tried again later instead of being reported at once.

**2026-12-24: Every change from the web app has its own id and goes through one outbox that tries again, then asks.**

Issue #168: when the server didn't answer, the screen went on showing a change that was never saved, every later change waited behind it, and nothing said so. A dropped connection also lost tags, Review decisions and the text in "+ New", and "nothing was changed" was untrue when only the answer got lost.

The owner chose "tries again by itself for 2 minutes, then asks" over always asking first. Downside accepted: the "Not saved yet" line stays on screen until it is settled.

How, and why:

- **An id per change, written down by the server first** (`sent_changes`). Without it, sending again could apply a change twice, and nobody could tell a lost change from a lost answer. A change can also be called off for good, so an old copy that arrives late does nothing.
- **Which of two changes is newer goes by the browser's own clock** when both came from the same browser. The time a request arrives can't tell: after a slow first request, a quick Undo looked like the older one and was refused.
- **Side by side, not in one line.** Only changes to the same thing wait for each other, so one that hangs holds up nothing else. For the same reason the screen no longer uses React's `useOptimistic`, which kept the owner from moving to another screen while a change was under way.
- **A plain address instead of server actions.** Next.js runs a tab's server actions one after another and can't give up on one, so a time limit alone would leave the line blocked. Their ids also change with every deploy, so a change kept on the phone could no longer be sent.
- **Kept in IndexedDB, not localStorage**, because it can be told to write to disk at once, and Android ends a swiped-away app without warning. Kept per person: someone else signing in never sees them, and the server refuses to make them as that person.
- **Two edits to a note keep both texts** when the stored note changed in between, as spec 1 says.
- **Delete forever and Empty Trash are never sent twice.** Losing a deletion costs nothing; deleting later than expected could.

Not chosen: only a time limit with a message (can't tell what happened, and trying again could apply it twice); a service worker with background sync (Android's web view doesn't support it, and it is much more to look after).

Downsides: two extra small database calls per change; a change that waits longer than 2 minutes needs a tap; and text that isn't saved yet sits unencrypted in the browser's own storage until it is.

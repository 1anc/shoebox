**2026-12-19: The extension opens a Reddit post's hidden replies in the tab the owner is reading.**

After a Reddit post is saved, the extension clicks its "more replies" and "more comments" loaders in that same tab, for up to a minute, without scrolling. The owner chose this over a background tab (an extra tab flashing in the tab bar, and the post loaded from Reddit twice, which makes rate limits more likely) and over not opening them (big threads would lose most replies until a later re-capture). The one side effect is that the page can grow a little while the owner reads. If that gets in the way, the background tab is the fallback.

The server logs only counts for each capture (comments kept, comments sent, Reddit's own total, new links), so a capture can be checked without reading anyone's comments.

**2026-12-24: A Reddit bookmark that is still waiting for its details takes them from its captured post (the comments the phone or Vivaldi read), in the enrich module, whichever of the two finishes first.**

Why: Reddit refuses its share links (`/r/<sub>/s/<code>`) to Shoebox's server (live log: 403). A share link from a Reddit app therefore stayed "Needs details" with its share address as the title, even though the phone had read the post a minute later. The capture already holds the post's real title, subreddit and id in `reddit_posts`, so `fillFromCapturedPost` uses them. It runs when a capture is kept, and in the details job when Reddit refuses it, so the order doesn't matter. The details job never turns a "done" bookmark back into "needs details".

A first version sent the page's `<head>` from the phone and reused Vivaldi's auto-fill route. QA, the tech lead and security reviewed it before hand-over, and it was dropped for three reasons:
- It failed when the phone finished before the server's own try.
- It sent up to 200 kB per capture over mobile data.
- It trusted a page address that wasn't checked against the captured post.

A second review tightened it:
- A share link takes the post's key only if the capture has a well-formed post id and the same subreddit the share link names. The device's word is otherwise trusted on purpose, because it writes only to its owner's own bookmark.
- The subreddit becomes the site name only in the form `r/<name>` or `u/<name>`. The title is cleaned to one line of at most 300 characters.
- A stand-in title is replaced: none, the address itself, Reddit's general title, or words made from the address. A title the owner typed is kept.
- The update applies only if the title and state are unchanged since they were read.
- A share link with no title waits for the capture before AI suggestions are asked for, since those are asked only once per bookmark.
- The worker's final "needs details" never undoes a "done".

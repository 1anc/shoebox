package app.shoebox;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** When the hidden browser shows a post, so the Reddit reader is put in (spec 3, route 2). */
public class RedditWorkerTest {
    @Test
    public void aPostPageOnRedditCounts() {
        assertTrue(RedditWorker.isPostPage("https://www.reddit.com/r/Sourdough/comments/abc123/my_first_loaf/"));
        assertTrue(RedditWorker.isPostPage("https://reddit.com/comments/abc123"));
        assertTrue(RedditWorker.isPostPage("https://old.reddit.com/r/a/comments/abc123/x/def456/"));
    }

    @Test
    public void aShareLinkWaitsForItsRedirect() {
        assertFalse(RedditWorker.isPostPage("https://www.reddit.com/r/Sourdough/s/AbCdEf"));
    }

    @Test
    public void otherPagesNeverGetTheReader() {
        assertFalse(RedditWorker.isPostPage("https://evil.example/www.reddit.com/comments/abc123"));
        assertFalse(RedditWorker.isPostPage("https://notreddit.com/comments/abc123"));
        assertFalse(RedditWorker.isPostPage("http://www.reddit.com/comments/abc123"));
        assertFalse(RedditWorker.isPostPage("https://www.reddit.com/login/"));
        assertFalse(RedditWorker.isPostPage(null));
    }

    @Test
    public void aPageWithNoResultHasLostItsReader() {
        // What evaluateJavascript gives back for JSON.stringify(null), and for nothing at all.
        assertTrue(RedditWorker.readerGone("\"null\""));
        assertTrue(RedditWorker.readerGone("null"));
        assertTrue(RedditWorker.readerGone(null));
        assertFalse(RedditWorker.readerGone("\"{\\\"state\\\":\\\"running\\\",\\\"loaded\\\":3}\""));
    }
}

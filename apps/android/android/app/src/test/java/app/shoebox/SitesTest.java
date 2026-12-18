package app.shoebox;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

/** Which addresses the app trusts with its sign-in (spec 10). */
public class SitesTest {
    private static final String PREVIEW =
            "https://bookmarking-app-git-claude-projec-fcc390-ians-projects-e1955199.vercel.app";

    @Test
    public void liveAppTrustsOnlyLiveShoebox() {
        assertEquals(Sites.LIVE, Sites.trusted(Sites.LIVE, Sites.LIVE, false));
        assertEquals(Sites.LIVE, Sites.trusted(Sites.LIVE + "/", Sites.LIVE, false));
        assertNull(Sites.trusted(PREVIEW, Sites.LIVE, false));
    }

    @Test
    public void testAppTrustsShoeboxPreviews() {
        assertEquals(PREVIEW, Sites.trusted(PREVIEW, Sites.LIVE, true));
        assertEquals(Sites.LIVE, Sites.trusted(Sites.LIVE, PREVIEW, true));
    }

    @Test
    public void refusesEverythingElse() {
        assertNull(Sites.trusted(null, Sites.LIVE, true));
        assertNull(Sites.trusted("https://evil.example", Sites.LIVE, true));
        assertNull(Sites.trusted("https://evil.vercel.app", Sites.LIVE, true));
        assertNull(Sites.trusted("http://bookmarking-app-one.vercel.app", Sites.LIVE, true));
        assertNull(Sites.trusted("https://bookmarking-app-one.vercel.app:8443", Sites.LIVE, true));
        assertNull(Sites.trusted("https://me@bookmarking-app-one.vercel.app", Sites.LIVE, true));
        assertNull(Sites.trusted("https://bookmarking-app-one.vercel.app.evil.example", Sites.LIVE, true));
        assertNull(Sites.trusted("https://bookmarking-app-x-ians-projects-e1955199.vercel.app.evil.example", Sites.LIVE, true));
        assertNull(Sites.trusted("not a link", Sites.LIVE, true));
    }
}

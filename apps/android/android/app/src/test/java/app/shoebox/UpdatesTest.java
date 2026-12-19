package app.shoebox;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.List;
import org.junit.Test;

/** Which build from GitHub "Update available" offers (Updates.java). */
public class UpdatesTest {
    private static final String MAIN = "Built from main, talking to live Shoebox.";

    @Test
    public void readsTheBuildNumberOfThisAppsReleasesFromMain() {
        assertEquals(12, Updates.buildOf("live", "android-live-12", MAIN));
        assertEquals(-1, Updates.buildOf("live", "android-preview-12", MAIN));
        assertEquals(-1, Updates.buildOf("preview", "android-live-12", MAIN));
        assertEquals(-1, Updates.buildOf("live", "preview-check-91", MAIN));
        assertEquals(-1, Updates.buildOf("live", "android-live-x", MAIN));
        assertEquals(-1, Updates.buildOf("live", null, MAIN));
    }

    @Test
    public void neverOffersABuildMadeFromABranch() {
        assertEquals(-1, Updates.buildOf("live", "android-live-12", "Built from claude/some-branch, talking to live Shoebox."));
        assertEquals(-1, Updates.buildOf("live", "android-live-12", null));
    }

    @Test
    public void offersTheNewestHigherBuild() {
        List<String[]> releases = Arrays.asList(
                new String[] {"android-live-9", MAIN, "https://example.com/9.apk"},
                new String[] {"android-live-12", MAIN, "https://example.com/12.apk"},
                new String[] {"android-live-11", MAIN, "https://example.com/11.apk"},
                new String[] {"android-live-14", "Built from a-branch, talking to live Shoebox.", "https://example.com/14.apk"},
                new String[] {"android-live-13", MAIN, ""});
        Updates.Release r = Updates.newest(releases, "live", 10);
        assertEquals(12, r.build);
        assertEquals("https://example.com/12.apk", r.apkUrl);
        assertNull(Updates.newest(releases, "live", 12));
    }

    @Test
    public void laterWaitsADayForThatBuildOnly() {
        long day = 24L * 60 * 60 * 1000;
        assertFalse(Updates.shouldAsk(12, 12, 1000, 1000 + day - 1));
        assertTrue(Updates.shouldAsk(12, 12, 1000, 1000 + day));
        assertTrue(Updates.shouldAsk(13, 12, 1000, 1001));
        assertTrue(Updates.shouldAsk(12, -1, 0, 1));
    }
}

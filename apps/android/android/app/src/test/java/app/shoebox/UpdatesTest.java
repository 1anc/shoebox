package app.shoebox;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Which build "Update available" offers (Updates.java). */
public class UpdatesTest {
    private static final String MAIN = "Built from main, build 12, talking to live Shoebox.";
    private static final String URL = "https://example.com/shoebox-12.apk";

    @Test
    public void readsTheBuildNumberFromTheApkName() {
        assertEquals(12, Updates.buildOfApk("shoebox-12.apk"));
        assertEquals(12, Updates.buildOfApk("shoebox-test-12.apk"));
        assertEquals(-1, Updates.buildOfApk("shoebox.apk"));
        assertEquals(-1, Updates.buildOfApk("save-sheet.png"));
        assertEquals(-1, Updates.buildOfApk(null));
    }

    @Test
    public void offersANewerBuildFromMain() {
        Updates.Release r = Updates.pick(MAIN, "shoebox-12.apk", URL, 10);
        assertEquals(12, r.build);
        assertEquals(URL, r.apkUrl);
    }

    @Test
    public void neverOffersTheSameOrAnOlderBuild() {
        assertNull(Updates.pick(MAIN, "shoebox-12.apk", URL, 12));
        assertNull(Updates.pick(MAIN, "shoebox-12.apk", URL, 13));
    }

    @Test
    public void neverOffersABuildMadeFromABranch() {
        assertNull(Updates.pick("Built from claude/some-branch, talking to live Shoebox.", "shoebox-12.apk", URL, 10));
        assertNull(Updates.pick(null, "shoebox-12.apk", URL, 10));
        assertNull(Updates.pick(MAIN, "shoebox-12.apk", "", 10));
    }

    @Test
    public void readsTheLatestFileFromTheDownloadAddress() {
        String folder = "https://github.com/1anc/shoebox/releases/download/android-live-latest/";
        Updates.Release r = Updates.fromLatestFile(MAIN + "\nshoebox-12.apk\n", folder, 10);
        assertEquals(12, r.build);
        assertEquals(folder + "shoebox-12.apk", r.apkUrl);
        assertEquals(12, Updates.fromLatestFile(MAIN + "\r\nshoebox-12.apk", folder, 10).build);
    }

    @Test
    public void theLatestFileFollowsTheSameRules() {
        String folder = "https://example.com/";
        assertNull(Updates.fromLatestFile(MAIN + "\nshoebox-12.apk", folder, 12));
        assertNull(Updates.fromLatestFile("Built from claude/x, build 12.\nshoebox-12.apk", folder, 10));
        assertNull(Updates.fromLatestFile(MAIN + "\n../evil-12.apk/x", folder, 10));
        assertNull(Updates.fromLatestFile(MAIN, folder, 10));
        assertNull(Updates.fromLatestFile("", folder, 10));
        assertNull(Updates.fromLatestFile(null, folder, 10));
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

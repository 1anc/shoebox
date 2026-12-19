package app.shoebox;

import java.net.URI;

/**
 * The phone's Back button in the app (Issue #64). The Shoebox page is asked
 * first (window.shoeboxBack in the web app): an open bookmark closes. Else
 * the web view goes back a page, but only to a Shoebox page the owner saw,
 * never to a sign-in step. Else the app leaves, as Android's Back does.
 */
final class Back {
    private Back() {}

    /** Sign-in steps: going back to one would use a sign-in link a second time. */
    private static final String[] SIGN_IN_PATHS = {"/auth", "/phone", "/sign-in", "/extension"};

    /** Whether Back may take the web view to `url`, the page before this one. */
    static boolean canReturnTo(String site, String url) {
        if (site == null || url == null) return false;
        URI page;
        URI own;
        try {
            page = new URI(url);
            own = new URI(site);
        } catch (Exception e) {
            return false;
        }
        if (!"https".equals(page.getScheme()) || page.getHost() == null) return false;
        if (!page.getHost().equalsIgnoreCase(own.getHost())) return false;
        String path = page.getPath() == null || page.getPath().isEmpty() ? "/" : page.getPath();
        for (String step : SIGN_IN_PATHS) {
            if (path.equals(step) || path.startsWith(step + "/")) return false;
        }
        return true;
    }
}

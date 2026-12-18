package app.shoebox;

import java.net.URI;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Which Shoebox addresses the app trusts with its sign-in. A connect link
 * names its site, and any web page could open a `shoebox://` link, so only
 * this build's own site is accepted, plus Shoebox's Vercel previews in a
 * test build (decisions.md 2026-12-15).
 */
final class Sites {
    static final String LIVE = "https://bookmarking-app-one.vercel.app";
    private static final Pattern PREVIEW =
            Pattern.compile("^bookmarking-app-[a-z0-9-]+-ians-projects-e1955199\\.vercel\\.app$");

    private Sites() {}

    /**
     * The site as "https://host", or null when the app mustn't trust it. The
     * live app trusts only live Shoebox; a test build also trusts previews.
     */
    static String trusted(String site, String buildSite, boolean trustPreviews) {
        if (site == null) return null;
        URI uri;
        try {
            uri = new URI(site.trim());
        } catch (Exception e) {
            return null;
        }
        String host = uri.getHost();
        if (!"https".equals(uri.getScheme()) || host == null || uri.getPort() != -1) return null;
        if (uri.getUserInfo() != null) return null;
        host = host.toLowerCase(Locale.ROOT);
        String origin = "https://" + host;
        if (origin.equals(buildSite)) return origin;
        if (!trustPreviews) return null;
        return origin.equals(LIVE) || PREVIEW.matcher(host).matches() ? origin : null;
    }
}

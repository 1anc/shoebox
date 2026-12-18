package app.shoebox;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * Connecting the app to Shoebox (spec 10, decisions.md 2026-12-15). The
 * connect link carries a one-time token; the app swaps it for its own
 * sign-in and a second one-time token that signs in the web view.
 */
final class Connect {
    private static final ExecutorService WORK = Executors.newSingleThreadExecutor();

    /** What the start screen shows: null, "connecting", or an error to read. */
    static volatile String status;

    private Connect() {}

    static void start(MainActivity activity, String siteParam, String token) {
        String site = Sites.trusted(siteParam, BuildConfig.SHOEBOX_SITE, BuildConfig.TRUST_PREVIEWS);
        if (site == null || token == null || token.isEmpty()) {
            report(activity.getString(R.string.connect_untrusted));
            return;
        }
        report("connecting");
        WORK.execute(() -> {
            try {
                Api.Reply reply = Api.connect(site, token);
                if (!reply.ok()) {
                    report(reply.body.optString("error", "Couldn't connect. Tap Connect again."));
                    return;
                }
                JSONObject body = reply.body;
                new Session(site, body.optString("email"), body.getString("accessToken"),
                                body.getString("refreshToken"), body.optLong("expiresAt"))
                        .save(activity);
                UploadWorker.start(activity);
                status = null;
                activity.openInWebView(confirmUrl(site, body.getString("webTokenHash")));
            } catch (Exception e) {
                report("Couldn't reach Shoebox. Check the connection and tap Connect again.");
            }
        });
    }

    private static volatile long lastWebSignIn;

    /** Signs the web view in again with the app's own sign-in, at most twice a minute. */
    static void signInWebView(MainActivity activity) {
        long now = System.currentTimeMillis();
        if (now - lastWebSignIn < 30_000) return;
        lastWebSignIn = now;
        WORK.execute(() -> {
            try {
                Api.Reply reply = Api.call(activity, "/api/phone/web-sign-in", new JSONObject());
                Session session = Session.load(activity);
                if (reply.ok() && session != null) {
                    activity.openInWebView(confirmUrl(session.site, reply.body.getString("webTokenHash")));
                }
            } catch (Api.SignedOut e) {
                // The app's own sign-in has gone too: back to the start screen to connect again.
                activity.openInWebView("https://localhost/");
            } catch (Exception e) {
                // Offline: the sign-in screen stays; the next page load tries again.
            }
        });
    }

    static String confirmUrl(String site, String tokenHash) {
        return site + "/auth/confirm?type=email&token_hash=" + android.net.Uri.encode(tokenHash);
    }

    private static void report(String message) {
        status = message;
        ShoeboxPlugin.statusChanged();
    }
}

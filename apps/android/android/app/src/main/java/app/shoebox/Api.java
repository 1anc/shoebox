package app.shoebox;

import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/**
 * Calls to the Shoebox web app's /api/phone/* (spec 2.1 and 10). The phone
 * only talks to Shoebox itself, never to the database directly, so the same
 * saving rules apply as for "+ New" and the extension.
 */
final class Api {
    /** The answer to a call: the HTTP status and its JSON body. */
    static final class Reply {
        final int status;
        final JSONObject body;

        Reply(int status, JSONObject body) {
            this.status = status;
            this.body = body;
        }

        boolean ok() {
            return status >= 200 && status < 300;
        }
    }

    /** Signed out for good: the refresh token was refused. Connecting again fixes it. */
    static final class SignedOut extends Exception {
        SignedOut() {
            super("signed-out");
        }
    }

    private Api() {}

    static Reply post(String site, String path, JSONObject body, String accessToken) throws IOException {
        return send(site, path, body, accessToken);
    }

    /** A POST with `body`, or a GET when `body` is null. */
    private static Reply send(String site, String path, JSONObject body, String accessToken) throws IOException {
        HttpURLConnection http = (HttpURLConnection) new URL(site + path).openConnection();
        try {
            http.setRequestMethod(body == null ? "GET" : "POST");
            http.setConnectTimeout(15_000);
            http.setReadTimeout(30_000);
            http.setRequestProperty("Accept", "application/json");
            if (accessToken != null) http.setRequestProperty("Authorization", "Bearer " + accessToken);
            if (body != null) {
                http.setDoOutput(true);
                http.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = http.getOutputStream()) {
                    out.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = http.getResponseCode();
            InputStream in = status >= 400 ? http.getErrorStream() : http.getInputStream();
            String text = in == null ? "" : read(in);
            JSONObject json;
            try {
                json = text.isEmpty() ? new JSONObject() : new JSONObject(text);
            } catch (Exception e) {
                json = new JSONObject();
            }
            return new Reply(status, json);
        } finally {
            http.disconnect();
        }
    }

    /** Swaps the one-time token from a connect link for the app's own sign-in. */
    static Reply connect(String site, String token) throws IOException {
        try {
            return post(site, "/api/phone/session", new JSONObject().put("token", token), null);
        } catch (org.json.JSONException e) {
            throw new IOException(e);
        }
    }

    /**
     * A signed-in call. Refreshes the sign-in first when it is about to run
     * out, and once more if Shoebox says it has.
     */
    static Reply call(Context context, String path, JSONObject body) throws IOException, SignedOut {
        Session session = Session.load(context);
        if (session == null) throw new SignedOut();
        if (session.expiresSoon()) session = refresh(context, session);
        Reply reply = send(session.site, path, body, session.accessToken);
        if (reply.status != 401) return reply;
        session = refresh(context, session);
        return send(session.site, path, body, session.accessToken);
    }

    /** A signed-in GET. */
    static Reply get(Context context, String path) throws IOException, SignedOut {
        return call(context, path, null);
    }

    private static synchronized Session refresh(Context context, Session session) throws IOException, SignedOut {
        // Another call may have refreshed it already: a refresh token works only once.
        Session latest = Session.load(context);
        if (latest == null) throw new SignedOut();
        if (!latest.refreshToken.equals(session.refreshToken)) return latest;
        Reply reply;
        try {
            reply = post(session.site, "/api/phone/refresh",
                    new JSONObject().put("refreshToken", session.refreshToken), null);
        } catch (org.json.JSONException e) {
            throw new IOException(e);
        }
        if (reply.status == 401) {
            Session.clear(context);
            throw new SignedOut();
        }
        if (!reply.ok()) throw new IOException("Refresh failed: " + reply.status);
        Session fresh = session.withTokens(
                reply.body.optString("accessToken"),
                reply.body.optString("refreshToken"),
                reply.body.optLong("expiresAt"));
        fresh.save(context);
        return fresh;
    }

    private static String read(InputStream in) throws IOException {
        try (InputStream stream = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int n;
            while ((n = stream.read(buffer)) > 0) out.write(buffer, 0, n);
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }
}

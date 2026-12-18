package app.shoebox.phase0;

import android.os.SystemClock;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONException;
import org.json.JSONObject;

/** Plain HTTP from the phone (no web view, no cookies from a signed-in browser). */
public final class Http {

    /** A normal mobile browser identity, so Reddit treats the phone like a phone. */
    public static final String UA =
        "Mozilla/5.0 (Linux; Android 14; SM-F946B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
    private static final long MAX_BYTES = 20L * 1024 * 1024;

    /** Cookies Reddit sent back, by name. Capacitor replaces Java's cookie store, so we keep our own copy. */
    private static final Map<String, String> COOKIES = new ConcurrentHashMap<>();

    private Http() {}

    public static String cookie(String name) {
        String v = COOKIES.get(name);
        return v == null ? "" : v;
    }

    /** Thrown when the phone could not reach the site at all (no connection, timeout). */
    public static class NetworkError extends IOException {
        NetworkError(String m) { super(m); }
    }

    /**
     * Fetches a URL and saves the body to {@code dest}. Returns a record of what happened.
     * @param formBody when not null, the request is a form POST
     */
    public static JSONObject fetch(String url, File dest, String formBody, boolean followRedirects) throws NetworkError {
        long t0 = SystemClock.uptimeMillis();
        JSONObject rec = new JSONObject();
        HttpURLConnection con = null;
        try {
            rec.put("url", url);
            rec.put("method", formBody == null ? "GET" : "POST");
            con = (HttpURLConnection) new URL(url).openConnection();
            con.setInstanceFollowRedirects(followRedirects);
            con.setConnectTimeout(20000);
            con.setReadTimeout(30000);
            con.setRequestProperty("User-Agent", UA);
            con.setRequestProperty("Accept-Language", "en-GB,en;q=0.9,de;q=0.8");
            con.setRequestProperty("Accept", "text/html,application/json;q=0.9,*/*;q=0.8");
            if (formBody != null) {
                con.setDoOutput(true);
                con.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                try (OutputStream out = con.getOutputStream()) {
                    out.write(formBody.getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = con.getResponseCode();
            rec.put("status", status);
            rec.put("finalUrl", con.getURL().toString());
            for (Map.Entry<String, List<String>> h : con.getHeaderFields().entrySet()) {
                if (h.getKey() == null || !h.getKey().equalsIgnoreCase("set-cookie")) continue;
                for (String c : h.getValue()) {
                    String pair = c.split(";", 2)[0];
                    int eq = pair.indexOf('=');
                    if (eq > 0) COOKIES.put(pair.substring(0, eq).trim(), pair.substring(eq + 1).trim());
                }
            }
            String loc = con.getHeaderField("Location");
            if (loc != null) rec.put("location", loc);
            String type = con.getContentType();
            if (type != null) rec.put("contentType", type);
            InputStream in = status >= 400 ? con.getErrorStream() : con.getInputStream();
            long bytes = 0;
            if (in != null && dest != null) {
                try (InputStream is = in; FileOutputStream out = new FileOutputStream(dest)) {
                    byte[] b = new byte[65536];
                    int n;
                    while ((n = is.read(b)) > 0 && bytes < MAX_BYTES) {
                        out.write(b, 0, n);
                        bytes += n;
                    }
                }
                rec.put("file", dest.getName());
            }
            rec.put("bytes", bytes);
        } catch (JSONException ignored) {
        } catch (IOException e) {
            try {
                rec.put("error", e.toString());
            } catch (JSONException ignored) {
            }
            if (!rec.has("status")) throw new NetworkError(e.toString());
        } catch (RuntimeException e) {
            // Not a connection problem: keep it in the record so the report shows it.
            try {
                rec.put("error", e.toString());
                rec.put("stack", android.util.Log.getStackTraceString(e).substring(0, Math.min(800, android.util.Log.getStackTraceString(e).length())));
            } catch (JSONException ignored) {
            }
        } finally {
            if (con != null) con.disconnect();
            try {
                rec.put("ms", SystemClock.uptimeMillis() - t0);
            } catch (JSONException ignored) {
            }
        }
        return rec;
    }
}

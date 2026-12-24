package app.shoebox;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.provider.Settings;
import android.util.Log;
import android.widget.Toast;
import androidx.appcompat.app.AlertDialog;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * "Update available" (spec 1c, architecture: Android). The app reads the
 * repository's GitHub release `android-<live|preview>-latest`, which the
 * Android workflow moves to each new build made from main, and offers the
 * build in it when it's newer. Update downloads it and hands it to Android's installer,
 * which asks the owner to confirm. Android only installs it if it is signed
 * with the same key as the app already on the phone.
 */
final class Updates {
    private Updates() {}

    private static final String RELEASES = "https://api.github.com/repos/1anc/shoebox/releases/tags/android-";
    /**
     * The same release through GitHub's plain download address. GitHub's API lets a phone
     * that isn't signed in ask only 60 times an hour per internet address, and phone and
     * hotel networks share one address among many people, so the app reads the small
     * file `latest.txt` here first (not subject to that limit) and asks the API only when
     * that file is missing or not in the shape android.yml writes.
     */
    private static final String DOWNLOADS = "https://github.com/1anc/shoebox/releases/download/android-";
    private static final long CHECK_EVERY_MS = 60L * 60 * 1000;
    /** After a check that heard nothing (no signal, a wifi login page, GitHub busy): try again sooner. */
    private static final long RETRY_AFTER_MS = 5L * 60 * 1000;
    /** The most of an answer that is read: latest.txt is a few lines, the API's answer a few kB. */
    private static final int MAX_LATEST_BYTES = 4_096;
    private static final int MAX_API_BYTES = 256 * 1024;
    private static final String LOG = "ShoeboxUpdates";
    private static final long LATER_MS = 24L * 60 * 60 * 1000;
    private static final String PREFS = "updates";

    /** A build on GitHub: its number and where its APK is. */
    static final class Release {
        final int build;
        final String apkUrl;

        Release(int build, String apkUrl) {
            this.build = build;
            this.apkUrl = apkUrl;
        }
    }

    /** This app's build number (build.gradle: versionCode = 1000 + build). */
    static int currentBuild() {
        return BuildConfig.VERSION_CODE - 1000;
    }

    /** The build number in an APK's name (android.yml: shoebox-12.apk, shoebox-test-12.apk), or -1. */
    static int buildOfApk(String name) {
        if (name == null || !name.endsWith(".apk")) return -1;
        String stem = name.substring(0, name.length() - 4);
        try {
            return Integer.parseInt(stem.substring(stem.lastIndexOf('-') + 1));
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    /**
     * The build to offer from the newest release, or null: only a build made
     * from main (builds from a branch are for trying a change before it merges)
     * and only one newer than `current`.
     */
    static Release pick(String notes, String apkName, String apkUrl, int current) {
        if (notes == null || !notes.startsWith("Built from main,")) return null;
        int build = buildOfApk(apkName);
        if (build <= current || apkUrl == null || apkUrl.isEmpty()) return null;
        return new Release(build, apkUrl);
    }

    /**
     * The build to offer from `latest.txt` (android.yml): its first line is the release
     * notes ("Built from main, build N, ..."), its second the APK's name, which sits next to
     * it at `folder`. Same rules as pick().
     */
    static Release fromLatestFile(String text, String folder, int current) {
        if (!readable(text)) return null;
        String[] lines = text.trim().split("\\r?\\n");
        return pick(lines[0].trim(), lines[1].trim(), folder + lines[1].trim(), current);
    }

    /**
     * Whether `latest.txt` is in the shape android.yml writes: the notes line, then
     * an APK name and nothing else (shoebox-12.apk, shoebox-test-12.apk). Anything
     * else (a wifi login page, say) isn't trusted, and the API is asked instead.
     */
    static boolean readable(String text) {
        if (text == null) return false;
        String[] lines = text.trim().split("\\r?\\n");
        return lines.length == 2 && lines[1].trim().matches("shoebox(-test)?-\\d{1,6}\\.apk");
    }

    /**
     * Whether to look now. A check that got an answer waits an hour; one that heard
     * nothing (`heard` false) only a few minutes, so no signal or a login page doesn't
     * cost a whole hour (Issue #140). A clock set back never blocks checks.
     */
    static boolean dueNow(long now, long checkedAt, boolean heard) {
        if (now < checkedAt) return true;
        return now - checkedAt >= (heard ? CHECK_EVERY_MS : RETRY_AFTER_MS);
    }

    /** Whether to ask about `build` now: not if the owner said Later to it in the last day. */
    static boolean shouldAsk(int build, int laterBuild, long laterAt, long now) {
        return build != laterBuild || now - laterAt >= LATER_MS;
    }

    /** A release waiting for the owner to allow installs from Shoebox in Settings. */
    private static Release waiting;

    /** Called when the app comes on screen: looks for an update now and then. */
    static void check(Activity app) {
        if (waiting != null && app.getPackageManager().canRequestPackageInstalls()) {
            Release r = waiting;
            waiting = null;
            install(app, r);
            return;
        }
        SharedPreferences prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        if (!dueNow(now, prefs.getLong("checkedAt", 0), prefs.getBoolean("heard", true))) return;
        prefs.edit().putLong("checkedAt", now).apply();
        new Thread(() -> {
            try {
                Found found = find();
                prefs.edit().putBoolean("heard", found.heard).apply();
                Release r = found.release;
                if (r == null) return;
                if (!shouldAsk(r.build, prefs.getInt("laterBuild", -1), prefs.getLong("laterAt", 0), now)) return;
                app.runOnUiThread(() -> offer(app, r, prefs));
            } catch (Throwable e) {
                // A failed check must never take the app down with it.
                Log.w(LOG, "Update check failed: " + e.getClass().getSimpleName());
            }
        }).start();
    }

    /** What a check found: whether GitHub answered at all, and the build to offer, if any. */
    private static final class Found {
        final boolean heard;
        final Release release;

        Found(boolean heard, Release release) {
            this.heard = heard;
            this.release = release;
        }
    }

    private static Found find() {
        String folder = DOWNLOADS + BuildConfig.FLAVOR + "-latest/";
        String latest = get(folder + "latest.txt", null, MAX_LATEST_BYTES);
        if (readable(latest)) {
            Release r = fromLatestFile(latest, folder, currentBuild());
            Log.i(LOG, "Checked latest.txt: " + (r == null ? "up to date" : "build " + r.build));
            return new Found(true, r);
        }
        return findWithApi();
    }

    /**
     * The body of `url`, or null if it isn't there, is bigger than `max` bytes or the
     * phone is offline. Only the status is logged, so a missed update can be explained.
     */
    private static String get(String url, String accept, int max) {
        String name = url.substring(url.lastIndexOf('/') + 1);
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            if (accept != null) c.setRequestProperty("Accept", accept);
            c.setRequestProperty("User-Agent", "Shoebox-Android");
            c.setConnectTimeout(10_000);
            c.setReadTimeout(15_000);
            int status = c.getResponseCode();
            if (status != 200) {
                Log.i(LOG, name + ": " + status + ", API calls left " + c.getHeaderField("X-RateLimit-Remaining"));
                return null;
            }
            if (c.getContentLengthLong() > max) return null;
            ByteArrayOutputStream body = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) {
                byte[] buf = new byte[16_384];
                for (int n; (n = in.read(buf)) > 0; ) {
                    body.write(buf, 0, n);
                    if (body.size() > max) return null;
                }
            }
            return body.toString("UTF-8");
        } catch (Exception e) {
            Log.i(LOG, name + ": " + e.getClass().getSimpleName());
            return null;
        }
    }

    /** The older way, for a release made before latest.txt existed. */
    private static Found findWithApi() {
        try {
            String body = get(RELEASES + BuildConfig.FLAVOR + "-latest", "application/vnd.github+json", MAX_API_BYTES);
            if (body == null) return new Found(false, null);
            JSONObject release = new JSONObject(body);
            JSONArray assets = release.optJSONArray("assets");
            for (int i = 0; assets != null && i < assets.length(); i++) {
                JSONObject a = assets.getJSONObject(i);
                if (!a.optString("name").endsWith(".apk")) continue;
                return new Found(true, pick(release.optString("body"), a.optString("name"), a.optString("browser_download_url"), currentBuild()));
            }
            return new Found(true, null);
        } catch (Exception e) {
            return new Found(false, null); // GitHub busy: try again soon.
        }
    }

    private static void offer(Activity app, Release r, SharedPreferences prefs) {
        if (app.isFinishing()) return;
        new AlertDialog.Builder(app)
                .setTitle(R.string.update_title)
                .setMessage(app.getString(R.string.update_text, "0.2." + r.build))
                .setPositiveButton(R.string.update_now, (d, w) -> install(app, r))
                .setNegativeButton(R.string.update_later, (d, w) -> prefs.edit()
                        .putInt("laterBuild", r.build)
                        .putLong("laterAt", System.currentTimeMillis())
                        .apply())
                .show();
    }

    private static void install(Activity app, Release r) {
        if (!app.getPackageManager().canRequestPackageInstalls()) {
            // Android asks once whether Shoebox may install updates.
            waiting = r;
            Toast.makeText(app, R.string.update_allow, Toast.LENGTH_LONG).show();
            app.startActivity(new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + app.getPackageName())));
            return;
        }
        AlertDialog progress = new AlertDialog.Builder(app)
                .setMessage(R.string.update_downloading)
                .setCancelable(false)
                .show();
        Context ctx = app.getApplicationContext();
        new Thread(() -> {
            boolean ok = download(ctx, r);
            app.runOnUiThread(() -> {
                // The screen may have gone meanwhile (turned, or closed by Android).
                if (app.isFinishing() || app.isDestroyed()) return;
                progress.dismiss();
                if (ok) return;
                Toast.makeText(app, R.string.update_failed, Toast.LENGTH_LONG).show();
                // Offer it again the next time the app opens.
                ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove("checkedAt").apply();
            });
        }).start();
    }

    /** Downloads the APK into an install session and hands it to Android (UpdateResult). */
    private static boolean download(Context ctx, Release r) {
        PackageInstaller installer = ctx.getPackageManager().getPackageInstaller();
        int id = -1;
        try {
            PackageInstaller.SessionParams params =
                    new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(ctx.getPackageName());
            id = installer.createSession(params);
            try (PackageInstaller.Session session = installer.openSession(id)) {
                HttpURLConnection c = (HttpURLConnection) new URL(r.apkUrl).openConnection();
                c.setRequestProperty("User-Agent", "Shoebox-Android");
                c.setConnectTimeout(15_000);
                c.setReadTimeout(30_000);
                if (c.getResponseCode() != 200) throw new IllegalStateException("HTTP " + c.getResponseCode());
                try (InputStream in = c.getInputStream();
                        OutputStream out = session.openWrite("shoebox.apk", 0, c.getContentLengthLong())) {
                    byte[] buf = new byte[65_536];
                    for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                    session.fsync(out);
                }
                Intent done = new Intent(ctx, UpdateResult.class);
                PendingIntent pending = PendingIntent.getBroadcast(
                        ctx, id, done, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
                session.commit(pending.getIntentSender());
            }
            return true;
        } catch (Exception e) {
            if (id != -1) {
                try {
                    installer.abandonSession(id);
                } catch (Exception ignored) {
                    // Already gone.
                }
            }
            return false;
        }
    }
}

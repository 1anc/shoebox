package app.shoebox;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.ForegroundInfo;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Saves a Reddit post's comments from the phone (spec 3, capture route 2).
 * After a Reddit post's save reaches Shoebox, this background job opens the
 * post in a hidden browser, lets Reddit's own page load its hidden replies
 * (assets/public/reddit-capture.js, the same code as the Vivaldi extension),
 * and sends what it read to /api/phone/reddit. It shows a small "Saving
 * comments…" notification, so Android lets it finish. Reddit only answers
 * its "load more" requests from its own page (Phase 0, decisions 2026-12-18).
 */
public final class RedditWorker extends Worker {
    /** Spec 3: starts at 1,000 comments. */
    static final int CAP = 1000;
    /**
     * Longer than the extension's minute: nobody is waiting on a tab here,
     * and Reddit's pace, not the phone, sets how fast hidden replies load.
     */
    static final long TIME_LIMIT_MS = 3 * 60_000;
    static final long ROUND_MS = 2500;
    /** A page that never shows the post (Reddit's error page, no connection). */
    static final long PAGE_WAIT_MS = 45_000;
    static final int MAX_ATTEMPTS = 4;
    /** How many times the reader is put back after Reddit reloads its page. */
    static final int MAX_READERS = 4;
    private static final String CHANNEL = "reddit-capture";
    private static final int NOTIFICATION_ID = 4310;

    public RedditWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    /** Starts saving the comments of the post `url`, saved as bookmark `bookmarkId`. Once per bookmark. */
    static void start(Context context, String bookmarkId, String url) {
        if (bookmarkId == null || bookmarkId.isEmpty() || url == null || url.isEmpty()) return;
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(RedditWorker.class)
                .setInputData(new Data.Builder()
                        .putString("id", bookmarkId)
                        .putString("url", url)
                        .build())
                .setConstraints(new Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED)
                        .build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 1, TimeUnit.MINUTES)
                .build();
        WorkManager.getInstance(context)
                .enqueueUniqueWork("reddit-" + bookmarkId, ExistingWorkPolicy.KEEP, request);
    }

    @NonNull
    @Override
    public ForegroundInfo getForegroundInfo() {
        return foregroundInfo();
    }

    private ForegroundInfo foregroundInfo() {
        Context context = getApplicationContext();
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null && Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel(
                    CHANNEL, context.getString(R.string.reddit_channel), NotificationManager.IMPORTANCE_LOW));
        }
        Notification notification = new NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle(context.getString(R.string.app_name))
                .setContentText(context.getString(R.string.reddit_saving))
                .setOngoing(true)
                .setSilent(true)
                .build();
        if (Build.VERSION.SDK_INT >= 29) {
            return new ForegroundInfo(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        }
        return new ForegroundInfo(NOTIFICATION_ID, notification);
    }

    @NonNull
    @Override
    public Result doWork() {
        String bookmarkId = getInputData().getString("id");
        String url = getInputData().getString("url");
        if (bookmarkId == null || url == null) return Result.success();
        try {
            setForegroundAsync(foregroundInfo()).get();
        } catch (Exception e) {
            // Not allowed right now (Android limits starting these from the background):
            // it still runs, Android may just stop it sooner.
        }
        JSONObject body;
        try {
            body = new JSONObject().put("id", bookmarkId);
            String result = readPost(url);
            JSONObject done = result == null ? null : finished(result);
            if (done == null) {
                // Reddit never showed the post, or kept reloading it: tried again later,
                // and reported only when the last try also runs out (seen Dec 21).
                if (getRunAttemptCount() + 1 < MAX_ATTEMPTS) return Result.retry();
                body.put("problem", "timed-out");
            } else if (done.has("capture")) {
                body.put("capture", done.getJSONObject("capture"));
            } else {
                body.put("problem", done.optString("problem", "unknown"));
            }
        } catch (JSONException | IOException e) {
            body = null;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Result.retry();
        }
        if (body == null) return Result.failure();
        try {
            Api.Reply reply = Api.call(getApplicationContext(), "/api/phone/reddit", body);
            if (reply.ok() || (reply.status >= 400 && reply.status < 500)) {
                // Kept, or refused for good (not this post, bookmark gone): never sent again.
                return Result.success();
            }
        } catch (Api.SignedOut e) {
            return Result.success();
        } catch (IOException e) {
            // Offline or Shoebox unreachable: tried again later.
        }
        return getRunAttemptCount() + 1 < MAX_ATTEMPTS ? Result.retry() : Result.failure();
    }

    /**
     * The reader's finished result from a value `evaluateJavascript` gave back,
     * or null while it's still running (or the page has no reader yet).
     */
    static JSONObject finished(String evaluated) {
        if (evaluated == null || evaluated.equals("null")) return null;
        try {
            // evaluateJavascript answers with a JSON value: here a JSON string holding JSON.
            String text = new JSONArray("[" + evaluated + "]").optString(0, null);
            if (text == null || text.equals("null")) return null;
            JSONObject result = new JSONObject(text);
            return "done".equals(result.optString("state")) ? result : null;
        } catch (JSONException e) {
            return null;
        }
    }

    /**
     * Whether the page has no reader running: it sets its result at once when
     * it starts, so an empty one a second later means the page was replaced.
     */
    static boolean readerGone(String evaluated) {
        return evaluated == null || evaluated.equals("null") || evaluated.equals("\"null\"");
    }

    /** Whether the hidden browser now shows a Reddit post (a share link redirects to one). */
    static boolean isPostPage(String url) {
        if (url == null) return false;
        java.net.URI uri;
        try {
            uri = new java.net.URI(url);
        } catch (java.net.URISyntaxException e) {
            return false;
        }
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(java.util.Locale.ROOT);
        boolean reddit = host.equals("reddit.com") || host.endsWith(".reddit.com");
        String path = uri.getPath() == null ? "" : uri.getPath();
        return "https".equals(uri.getScheme()) && reddit && path.contains("/comments/");
    }

    private String script() throws IOException {
        try (InputStream in = getApplicationContext().getAssets().open("public/reddit-capture.js")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }

    /** Opens `url` in a hidden browser and returns the reader's last answer, or null on time out. */
    private String readPost(String url) throws IOException, InterruptedException {
        final String reader = script()
                + ";shoeboxCaptureReddit({cap:" + CAP + ",timeLimitMs:" + TIME_LIMIT_MS
                + ",roundMs:" + ROUND_MS + "});";
        final Handler main = new Handler(Looper.getMainLooper());
        final CountDownLatch done = new CountDownLatch(1);
        final AtomicReference<String> answer = new AtomicReference<>();
        final WebView[] holder = new WebView[1];
        final java.util.concurrent.atomic.AtomicBoolean stopped = new java.util.concurrent.atomic.AtomicBoolean();
        final Context context = getApplicationContext();
        main.post(new Runnable() {
            @SuppressLint("SetJavaScriptEnabled")
            @Override
            public void run() {
                WebView view = new WebView(context);
                holder[0] = view;
                view.getSettings().setJavaScriptEnabled(true);
                view.getSettings().setDomStorageEnabled(true);
                view.getSettings().setLoadsImagesAutomatically(false);
                // A phone-sized page, though nobody sees it.
                view.layout(0, 0, 1080, 2400);
                view.setWebViewClient(new WebViewClient() {
                    boolean started;
                    int readers;

                    @Override
                    public void onPageFinished(WebView page, String address) {
                        if (started || !isPostPage(address)) return;
                        started = true;
                        startReader(page);
                        main.postDelayed(() -> poll(page), 1000);
                    }

                    void startReader(WebView page) {
                        readers += 1;
                        page.evaluateJavascript(reader, null);
                    }

                    void poll(WebView page) {
                        if (stopped.get()) return;
                        page.evaluateJavascript(
                                "JSON.stringify(window.shoeboxRedditResult||null)",
                                value -> {
                                    if (finished(value) != null) {
                                        answer.set(value);
                                        done.countDown();
                                        return;
                                    }
                                    // Reddit reloaded the page after the reader started,
                                    // which threw it away (seen Dec 21): start it again.
                                    if (readerGone(value) && readers < MAX_READERS && isPostPage(page.getUrl())) {
                                        startReader(page);
                                    }
                                    main.postDelayed(() -> poll(page), 1000);
                                });
                    }
                });
                view.loadUrl(url);
            }
        });
        try {
            done.await(PAGE_WAIT_MS + TIME_LIMIT_MS + 60_000, TimeUnit.MILLISECONDS);
        } finally {
            stopped.set(true);
            main.post(() -> {
                if (holder[0] != null) holder[0].destroy();
            });
        }
        return answer.get();
    }
}

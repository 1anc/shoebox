package app.shoebox.phase0;

import android.annotation.SuppressLint;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.File;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Route "webview": opens the post in an invisible browser on the phone, lets Reddit's own page
 * load its "more replies" pieces (as tapping them would), then keeps the finished page.
 * Reddit only answers its "load more" requests from its own page, so this is the way to get big threads.
 */
public final class WebViewCapture {

    private static final long ROUND_MS = 2500;
    private static final int MAX_IDLE_ROUNDS = 5;

    /** Clicks every "more replies" / "more comments" loader on the page and counts comments. */
    private static final String EXPAND_JS =
        "(function(){var n=0;"
            + "document.querySelectorAll('faceplate-partial[loading=\"action\"]').forEach(function(p){"
            + "  if(p.dataset.sbClicked)return;p.dataset.sbClicked='1';n++;"
            + "  var b=p.querySelector('button')||p;try{b.click();}catch(e){}});"
            + "document.querySelectorAll('button').forEach(function(b){"
            + "  var t=(b.textContent||'').trim().toLowerCase();"
            + "  if(!b.dataset.sbClicked&&/^(\\d+ )?more repl|view more comments|load more comments/.test(t)){b.dataset.sbClicked='1';n++;try{b.click();}catch(e){}}});"
            // Some loaders only start when scrolled into view, as on a phone, so scroll to the bottom too.
            + "window.scrollTo(0,document.body.scrollHeight);"
            + "document.querySelectorAll('faceplate-partial[loading=\"lazy\"]').forEach(function(p){try{p.scrollIntoView();}catch(e){}});"
            // An invisible browser never "sees" the page bottom, so Reddit's next-page loader for top-level
            // comments (loading="lazy") never starts. Swap it for a tap-to-load copy; the next round taps it.
            + "var conv=0;document.querySelectorAll('faceplate-partial[loading=\"lazy\"]').forEach(function(p){"
            + "  if(!/more-comments/.test(p.getAttribute('src')||''))return;"
            + "  var c=p.cloneNode(true);c.setAttribute('loading','action');p.replaceWith(c);conv++;});"
            + "return JSON.stringify({clicked:n,converted:conv,comments:document.querySelectorAll('shreddit-comment').length,"
            + "pending:document.querySelectorAll('faceplate-partial[loading=\"action\"]:not([data-sb-clicked])').length,"
            + "lazy:document.querySelectorAll('faceplate-partial[loading=\"lazy\"]').length,"
            + "permalinks:document.querySelectorAll('a.more-comments-link, a[slot=\"more-comments-permalink\"]').length,"
            + "title:document.title});})()";

    private WebViewCapture() {}

    /** Runs on a background thread; the web view itself lives on the main thread. */
    public static JSONObject run(Context c, String url, File dest, int commentCap, long maxMs) throws InterruptedException {
        final JSONObject rec = new JSONObject();
        final JSONArray rounds = new JSONArray();
        final CountDownLatch done = new CountDownLatch(1);
        final Handler main = new Handler(Looper.getMainLooper());
        final long t0 = SystemClock.uptimeMillis();
        final WebView[] holder = new WebView[1];
        main.post(new Runnable() {
            @SuppressLint("SetJavaScriptEnabled")
            @Override
            public void run() {
                WebView wv = new WebView(c.getApplicationContext());
                holder[0] = wv;
                wv.getSettings().setJavaScriptEnabled(true);
                wv.getSettings().setDomStorageEnabled(true);
                wv.getSettings().setLoadsImagesAutomatically(false);
                wv.layout(0, 0, 1080, 2400); // give the invisible page a phone-sized screen
                wv.setWebViewClient(new WebViewClient() {
                    boolean started;

                    @Override
                    public void onPageFinished(WebView view, String u) {
                        if (started) return;
                        started = true;
                        put(rec, "loadedMs", SystemClock.uptimeMillis() - t0);
                        expandRound(view, 0, 0, -1);
                    }

                    void expandRound(WebView view, int round, int idle, int lastCount) {
                        view.evaluateJavascript(EXPAND_JS, value -> {
                            int count = lastCount;
                            int pending = 0;
                            try {
                                JSONObject r = new JSONObject(new JSONArray("[" + value + "]").getString(0));
                                count = r.optInt("comments");
                                pending = r.optInt("pending");
                                rounds.put(r);
                                if (round == 0) put(rec, "pageTitle", r.optString("title"));
                            } catch (JSONException e) {
                                rounds.put(String.valueOf(value));
                            }
                            int newIdle = count > lastCount ? 0 : idle + 1;
                            boolean timeUp = SystemClock.uptimeMillis() - t0 > maxMs;
                            if (count >= commentCap || newIdle >= MAX_IDLE_ROUNDS || timeUp) {
                                put(rec, "stoppedBecause", count >= commentCap ? "cap" : timeUp ? "time" : "no more loaded");
                                put(rec, "pendingLoaders", pending);
                                put(rec, "lastRound", rounds.opt(rounds.length() - 1));
                                save(view);
                            } else {
                                final int nextCount = Math.max(count, lastCount);
                                main.postDelayed(() -> expandRound(view, round + 1, newIdle, nextCount), ROUND_MS);
                            }
                        });
                    }

                    void save(WebView view) {
                        view.evaluateJavascript("document.documentElement.outerHTML", html -> {
                            try {
                                String s = new JSONArray("[" + html + "]").getString(0);
                                Store.writeText(dest, s);
                                put(rec, "bytes", s.length());
                                put(rec, "comments", CaptureWorker.countComments("new", s));
                                put(rec, "file", dest.getName());
                            } catch (JSONException e) {
                                put(rec, "error", e.toString());
                            }
                            done.countDown();
                        });
                    }
                });
                wv.loadUrl(url);
            }
        });
        boolean finished = done.await(maxMs + 60000, TimeUnit.MILLISECONDS);
        if (!finished) put(rec, "error", "timed out");
        put(rec, "rounds", rounds);
        put(rec, "ms", SystemClock.uptimeMillis() - t0);
        main.post(() -> {
            if (holder[0] != null) holder[0].destroy();
        });
        return rec;
    }

    private static void put(JSONObject o, String k, Object v) {
        try {
            o.put(k, v);
        } catch (JSONException ignored) {
        }
    }
}

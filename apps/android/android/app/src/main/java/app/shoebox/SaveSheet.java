package app.shoebox;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The save sheet (spec 2.1), shown by ShareActivity once the share is kept
 * on the phone. Its page is bundled in the app (src/sheet.tsx, built into
 * assets/public/sheet.html) and opens in a plain web view, which loads only
 * that page. Categories come from the phone's copy (CategoryCache), so the
 * sheet works offline; only "+ Create" and suggestions from the page itself
 * need a connection.
 */
final class SaveSheet {
    /** What happens when the sheet closes. */
    interface Listener {
        /** Done, Back, a tap above the sheet, or leaving it: the save stays. */
        void onKeep();

        /** The × button: the save is taken back (SAVE-6). */
        void onCancel();

        /** "Already saved" tapped: keep the save and what was picked, then show that bookmark. */
        void onOpen(String bookmarkId);
    }

    private static final String HOST = "appassets.androidplatform.net";
    private static final ExecutorService NETWORK = Executors.newSingleThreadExecutor();

    private final Activity activity;
    private final String clientSaveId;
    private final JSONObject start;
    private final Listener listener;
    private final WebView view;
    /** Each sheet asks on its own line: a slow answer never holds up "+ Create" or the next sheet. */
    private final ExecutorService guessing = Executors.newSingleThreadExecutor();
    private JSONObject picks = new JSONObject();
    /** Set when the sheet closes: an answer that comes later has no page to go to. */
    private boolean closed;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    SaveSheet(Activity activity, String clientSaveId, String text, String subject, boolean isNote,
            Listener listener) {
        this.activity = activity;
        this.clientSaveId = clientSaveId;
        this.listener = listener;
        JSONObject cached = CategoryCache.load(activity);
        try {
            start = new JSONObject()
                    .put("kind", isNote ? "note" : "link")
                    .put("title", titleOf(text, subject))
                    .put("text", text)
                    .put("subject", subject == null ? "" : subject)
                    .put("connected", Session.load(activity) != null)
                    .put("categories", cached.optJSONArray("categories"))
                    .put("suggested", cached.optJSONArray("suggested"))
                    .put("habits", cached.optJSONObject("habits"))
                    .put("online", online(activity));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }

        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(activity))
                .build();
        view = new WebView(activity);
        view.setBackgroundColor(Color.TRANSPARENT);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        view.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
                return assets.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                // The sheet never leaves its own page.
                return true;
            }
        });
        view.addJavascriptInterface(new Bridge(), "ShoeboxSheet");
        view.loadUrl("https://" + HOST + "/assets/public/sheet.html");
    }

    WebView view() {
        return view;
    }

    /** Keeps what was picked, to send after the save. Nothing to keep when nothing was picked. */
    void keepPicks() {
        JSONArray ids = picks.optJSONArray("categoryIds");
        String note = picks.optString("note", "").trim();
        if ((ids == null || ids.length() == 0) && note.isEmpty()) return;
        SaveQueue.get(activity).setSheet(clientSaveId, ids == null ? "[]" : ids.toString(), note,
                picks.optString("savedOn", ""));
        UploadWorker.start(activity);
    }

    /** The sheet found the link already saved (SAVE-4): the notice says "Saved again". */
    boolean already() {
        return picks.optBoolean("already", false);
    }

    void destroy() {
        closed = true;
        guessing.shutdownNow();
        view.removeJavascriptInterface("ShoeboxSheet");
        view.destroy();
    }

    /** What the sheet's page may ask (src/sheet-bridge.ts). */
    final class Bridge {
        @JavascriptInterface
        public String start() {
            return start.toString();
        }

        @JavascriptInterface
        public String lookup(String key) {
            return LinkCache.get(activity).lookup(key);
        }

        @JavascriptInterface
        public String waiting() {
            return SaveQueue.get(activity).waitingJson(clientSaveId);
        }

        @JavascriptInterface
        public void open(String bookmarkId) {
            if (bookmarkId == null || bookmarkId.isEmpty()) return;
            activity.runOnUiThread(() -> listener.onOpen(bookmarkId));
        }

        @JavascriptInterface
        public void update(String json) {
            try {
                picks = new JSONObject(json);
            } catch (JSONException ignored) {
                // Keeps the last good picks.
            }
        }

        @JavascriptInterface
        public void done() {
            activity.runOnUiThread(listener::onKeep);
        }

        @JavascriptInterface
        public void cancel() {
            activity.runOnUiThread(listener::onCancel);
        }

        @JavascriptInterface
        public void create(String name, String parentId, String requestId) {
            String parent = parentId == null || parentId.isEmpty() ? null : parentId;
            NETWORK.execute(() -> {
                String result;
                try {
                    Api.Reply reply = Api.call(activity, "/api/phone/categories",
                            new JSONObject().put("name", name).put("parentId", parent == null ? JSONObject.NULL : parent));
                    if (reply.ok()) {
                        String id = reply.body.optString("id");
                        CategoryCache.add(activity, id, name.trim(), parent);
                        result = new JSONObject().put("id", id).toString();
                    } else {
                        result = new JSONObject().put("error",
                                reply.body.optString("error", "Couldn't create the category. Try again.")).toString();
                    }
                } catch (IOException e) {
                    result = "{\"error\":\"Creating a category needs a connection. Pick one of yours, or try again online.\"}";
                } catch (JSONException | Api.SignedOut e) {
                    result = "{\"error\":\"Couldn't create the category. Open Shoebox to check you're connected.\"}";
                }
                answer("shoeboxCreated", requestId, result);
            });
        }

        /**
         * Asks once which categories fit this save (spec 2.1). Only looks up whether the
         * upload job has sent the save already; it never sends or delays the save itself.
         */
        @JavascriptInterface
        public void guesses(String requestId) {
            try {
                guessing.execute(() -> answer("shoeboxGuessed", requestId, guessOnce()));
            } catch (RejectedExecutionException ignored) {
                // The sheet has just closed.
            }
        }
    }

    /** {"categories": [...], "settled": …}, or {"none": "unsent"} or {"none": "failed"}. */
    private String guessOnce() {
        String bookmarkId = SaveQueue.get(activity).bookmarkId(clientSaveId);
        if (bookmarkId == null) return "{\"none\":\"unsent\"}";
        try {
            Api.Reply reply = Api.get(activity, "/api/phone/category-guesses/" + bookmarkId);
            if (reply.ok()) return reply.body.toString();
        } catch (IOException | Api.SignedOut ignored) {
            // The sheet asks again, or goes without.
        }
        return "{\"none\":\"failed\"}";
    }

    /** Hands an answer to the sheet's page, if it's still there. */
    private void answer(String function, String requestId, String result) {
        String script = "window." + function + "(" + JSONObject.quote(requestId) + ","
                + JSONObject.quote(result) + ")";
        activity.runOnUiThread(() -> {
            if (!closed) view.evaluateJavascript(script, null);
        });
    }

    private static boolean online(Activity activity) {
        ConnectivityManager networks = activity.getSystemService(ConnectivityManager.class);
        NetworkCapabilities network = networks.getNetworkCapabilities(networks.getActiveNetwork());
        return network != null && network.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    /** The bookmark's line on the sheet: the shared title, or the link, or the start of the text. */
    static String titleOf(String text, String subject) {
        if (subject != null && !subject.trim().isEmpty()) return subject.trim();
        java.util.regex.Matcher link = java.util.regex.Pattern.compile("https?://\\S+").matcher(text);
        if (link.find()) return link.group();
        String first = text.trim().split("\n", 2)[0];
        return first.length() > 120 ? first.substring(0, 120) + "…" : first;
    }

}

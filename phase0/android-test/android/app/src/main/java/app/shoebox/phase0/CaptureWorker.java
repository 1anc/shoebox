package app.shoebox.phase0;

import android.app.Notification;
import android.content.Context;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.SystemClock;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.work.ForegroundInfo;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.File;
import java.net.URLEncoder;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The phone-side background job (spec section 3, capture route 2).
 * It downloads the Reddit post three ways and keeps every raw answer, so the dashboard
 * (and Claude) can see which way works. Parsing happens later in the dashboard.
 */
public class CaptureWorker extends Worker {

    static final int COMMENT_CAP = 1000;
    static final int MAX_EXTRA_REQUESTS = 60;
    static final int MAX_ATTEMPTS = 5;
    private static final int NOTIFICATION_ID = 4242;
    private static final Pattern POST_ID = Pattern.compile("(?:/comments/|redd\\.it/)([a-z0-9]{4,10})");
    private static final Pattern COMMENT_ID = Pattern.compile("/comments/[a-z0-9]+/[^/]*/([a-z0-9]{4,10})");
    private static final Pattern IMG = Pattern.compile("https://(?:i|preview)\\.redd\\.it/[^\"'\\s<>)\\\\]+");

    private Context c;
    private File dir;
    private JSONArray requests;
    private int extraRequests;
    private boolean foreground;

    public CaptureWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public ForegroundInfo getForegroundInfo() {
        return foregroundInfo("Saving comments…");
    }

    private ForegroundInfo foregroundInfo(String text) {
        Notification n = new NotificationCompat.Builder(getApplicationContext(), Phase0App.CH_CAPTURE)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("Shoebox test")
            .setContentText(text)
            .setOngoing(true)
            .build();
        if (Build.VERSION.SDK_INT >= 29) {
            return new ForegroundInfo(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        }
        return new ForegroundInfo(NOTIFICATION_ID, n);
    }

    @NonNull
    @Override
    public Result doWork() {
        c = getApplicationContext();
        final String id = getInputData().getString("saveId");
        if (id == null) return Result.success();
        JSONObject save = Store.find(c, Store.SAVES, id);
        if (save == null) return Result.success();
        dir = Store.captureDir(c, id);
        requests = new JSONArray();
        extraRequests = 0;
        final long startedAt = System.currentTimeMillis();
        final int attempt = getRunAttemptCount() + 1;
        final long sinceSaveMs = startedAt - save.optLong("savedAt");
        update(id, cap -> {
            cap.put("state", "running");
            cap.put("attempt", attempt);
            cap.put("startedAt", startedAt);
            cap.put("startedAfterSaveMs", sinceSaveMs);
            cap.put("phoneAtStart", HeartbeatWorker.phoneState(c));
        });
        String fgError = null;
        try {
            setForegroundAsync(foregroundInfo("Saving comments…")).get();
            foreground = true;
        } catch (Throwable t) {
            fgError = t.toString();
        }
        final String fgErr = fgError;
        JSONObject summary = new JSONObject();
        try {
            capture(save.optString("url"), summary);
        } catch (Http.NetworkError e) {
            final boolean retry = attempt < MAX_ATTEMPTS;
            update(id, cap -> {
                cap.put("state", retry ? "waiting_to_retry" : "failed");
                cap.put("error", e.getMessage());
                cap.put("requests", requests);
            });
            return retry ? Result.retry() : Result.failure();
        } catch (Exception e) {
            recordError(summary, "capture", e);
        }
        final JSONObject s = summary;
        final long finishedAt = System.currentTimeMillis();
        update(id, cap -> {
            cap.put("state", "done");
            cap.put("finishedAt", finishedAt);
            cap.put("foregroundNotification", foreground);
            if (fgErr != null) cap.put("foregroundError", fgErr);
            cap.put("summary", s);
            cap.put("requests", requests);
        });
        return Result.success();
    }

    private void update(String id, Store.Edit edit) {
        Store.update(c, Store.SAVES, id, o -> edit.apply(o.getJSONObject("capture")));
    }

    private JSONObject get(String step, String url, String fileName, String form) throws Http.NetworkError {
        if (requests.length() > 0) SystemClock.sleep(700);
        JSONObject rec = Http.fetch(url, fileName == null ? null : new File(dir, fileName), form, true);
        try {
            rec.put("step", step);
        } catch (JSONException ignored) {
        }
        requests.put(rec);
        return rec;
    }

    private String body(JSONObject rec) {
        String f = rec.optString("file", "");
        return f.isEmpty() ? "" : Store.readText(new File(dir, f));
    }

    /** Keeps the error and where it happened, so a report shows the cause, not just its name. */
    static void recordError(JSONObject s, String step, Throwable e) {
        try {
            JSONArray errs = s.optJSONArray("errors");
            if (errs == null) {
                errs = new JSONArray();
                s.put("errors", errs);
            }
            String stack = android.util.Log.getStackTraceString(e);
            errs.put(new JSONObject().put("step", step).put("error", e.toString())
                .put("stack", stack.length() > 1200 ? stack.substring(0, 1200) : stack));
        } catch (JSONException ignored) {
        }
    }

    /** Fills {@code s} as it goes, so whatever worked before a failure is kept. */
    private void capture(String url, JSONObject s) throws Exception {
        if (url.isEmpty()) {
            s.put("kind", "no_link");
            return;
        }
        boolean reddit = url.matches("https?://([a-z0-9-]+\\.)?(reddit\\.com|redd\\.it)/.*");
        if (!reddit) {
            JSONObject rec = get("page", url, "page.html", null);
            s.put("kind", "web_page");
            s.put("ok", rec.optInt("status") == 200);
            return;
        }
        s.put("kind", "reddit");
        // 1. Short share links (reddit.com/r/…/s/…) are followed to the real post.
        String resolved = url;
        if (url.contains("/s/") || url.contains("redd.it/")) {
            JSONObject rec = get("resolve_share_link", url, "resolve.html", null);
            resolved = rec.optString("finalUrl", url);
            if (!POST_ID.matcher(resolved).find()) {
                Matcher m = Pattern.compile("https://www\\.reddit\\.com/r/[^\"'\\s]+/comments/[a-z0-9]+[^\"'\\s]*").matcher(body(rec));
                if (m.find()) resolved = m.group();
            }
        }
        s.put("resolvedUrl", resolved);
        Matcher pm = POST_ID.matcher(resolved);
        if (!pm.find()) {
            s.put("error", "no post id in link");
            return;
        }
        String postId = pm.group(1);
        s.put("postId", postId);
        Matcher cm = COMMENT_ID.matcher(resolved);
        if (cm.find()) s.put("focusCommentId", cm.group(1));

        // 2. The first page, three ways.
        int networkErrors = 0;
        JSONObject routes = new JSONObject();
        s.put("routes", routes);
        String[][] mains = {
            {"json", "https://www.reddit.com/comments/" + postId + ".json?limit=500&raw_json=1", "json-0.json"},
            {"old", "https://old.reddit.com/comments/" + postId + "/?limit=500", "old-0.html"},
            {"new", "https://www.reddit.com/comments/" + postId + "/", "new-0.html"},
        };
        boolean tooMany = false;
        for (String[] m : mains) {
            JSONObject r = new JSONObject();
            if (tooMany) {
                r.put("ok", false);
                r.put("skipped", "Reddit said too many requests");
                routes.put(m[0], r);
                continue;
            }
            try {
                JSONObject rec = get(m[0] + "_main", m[1], m[2], null);
                String b = body(rec);
                boolean ok = rec.optInt("status") == 200 && b != null && looksRight(m[0], b);
                r.put("status", rec.optInt("status"));
                r.put("bytes", rec.optLong("bytes"));
                r.put("ok", ok);
                r.put("commentsOnFirstPage", ok ? countComments(m[0], b) : 0);
                if (rec.optInt("status") == 429) tooMany = true;
                if (!ok && b != null) r.put("pageSays", pageSays(b));
            } catch (Http.NetworkError e) {
                networkErrors++;
                r.put("ok", false);
                r.put("error", e.getMessage());
            } catch (Exception e) {
                r.put("ok", false);
                recordError(s, m[0] + "_main", e);
            }
            routes.put(m[0], r);
        }
        if (networkErrors == mains.length) throw new Http.NetworkError("phone could not reach Reddit");

        // 3. Open the hidden "load more" branches, using the best route that worked.
        String best = null;
        for (String k : new String[] {"json", "old", "new"}) {
            if (routes.getJSONObject(k).optBoolean("ok")) {
                best = k;
                break;
            }
        }
        s.put("expandRoute", best == null ? JSONObject.NULL : best);
        try {
            if ("json".equals(best)) expandJson(postId);
            else if ("old".equals(best)) expandOld(postId);
            else if ("new".equals(best)) {
                // Reddit's "load more" pieces only answer its own page, so let a hidden browser open them.
                if (requests.length() > 0) SystemClock.sleep(1500);
                JSONObject wv = WebViewCapture.run(c, "https://www.reddit.com/comments/" + postId + "/",
                    new File(dir, "new-webview.html"), COMMENT_CAP, 300000);
                s.put("webview", wv);
            }
        } catch (Http.NetworkError e) {
            recordError(s, "load_more", e);
        } catch (Exception e) {
            recordError(s, "load_more", e);
        }
        s.put("extraRequests", extraRequests);

        // 4. Images: can the phone download them?
        try {
            s.put("images", downloadImages(best));
        } catch (Exception e) {
            recordError(s, "images", e);
        }
    }

    /** The page title, or the start of the text, so a report shows what a block page says. */
    static String pageSays(String b) {
        Matcher t = Pattern.compile("<title[^>]*>([^<]{1,150})", Pattern.CASE_INSENSITIVE).matcher(b);
        if (t.find()) return t.group(1).trim();
        String text = b.replaceAll("<[^>]+>", " ").replaceAll("\\s+", " ").trim();
        return text.substring(0, Math.min(150, text.length()));
    }

    static boolean looksRight(String route, String b) {
        switch (route) {
            case "json": return b.trim().startsWith("[");
            case "old": return b.contains("class=\"commentarea\"") || b.contains("data-type=\"link\"");
            default: return b.contains("<shreddit-post");
        }
    }

    static int countComments(String route, String b) {
        String needle = "json".equals(route) ? "\"kind\":\"t1\"" : "old".equals(route) ? "data-type=\"comment\"" : "<shreddit-comment ";
        int n = 0;
        for (int i = b.indexOf(needle); i >= 0; i = b.indexOf(needle, i + 1)) n++;
        return n;
    }

    private int totalComments(String route) {
        int n = 0;
        File[] files = dir.listFiles();
        if (files == null) return 0;
        for (File f : files) {
            if (f.getName().startsWith(route + "-")) {
                String b = Store.readText(f);
                if (b != null) n += countComments(route, b.replace("\\\"", "\""));
            }
        }
        return n;
    }

    private boolean budgetLeft(String route) {
        if (extraRequests >= MAX_EXTRA_REQUESTS || isStopped()) return false;
        int n = totalComments(route);
        if (extraRequests % 5 == 0 && foreground) {
            try {
                setForegroundAsync(foregroundInfo("Saving comments… " + n));
            } catch (Throwable ignored) {
            }
        }
        return n < COMMENT_CAP;
    }

    // ---- Route "json": Reddit's JSON pages and its morechildren endpoint ----

    private void expandJson(String postId) throws Exception {
        Deque<List<String>> batches = new ArrayDeque<>();
        Deque<String> continues = new ArrayDeque<>();
        JSONArray main = new JSONArray(body(new JSONObject().put("file", "json-0.json")));
        collectMore(main.getJSONObject(1), batches, continues);
        int n = 0;
        while ((!batches.isEmpty() || !continues.isEmpty()) && budgetLeft("json")) {
            n++;
            extraRequests++;
            if (!batches.isEmpty()) {
                String ids = String.join(",", batches.poll());
                JSONObject rec = get("json_more", "https://www.reddit.com/api/morechildren.json?api_type=json&raw_json=1&limit_children=false&link_id=t3_"
                    + postId + "&children=" + ids, "json-more-" + n + ".json", null);
                if (rec.optInt("status") != 200) continue;
                JSONObject resp = new JSONObject(body(rec));
                JSONArray things = resp.getJSONObject("json").getJSONObject("data").getJSONArray("things");
                for (int i = 0; i < things.length(); i++) collectMoreThing(things.getJSONObject(i), batches, continues);
            } else {
                String cid = continues.poll();
                JSONObject rec = get("json_continue", "https://www.reddit.com/comments/" + postId + "/_/" + cid + ".json?limit=500&raw_json=1",
                    "json-cont-" + n + ".json", null);
                if (rec.optInt("status") != 200) continue;
                collectMore(new JSONArray(body(rec)).getJSONObject(1), batches, continues);
            }
        }
    }

    private void collectMore(JSONObject listing, Deque<List<String>> batches, Deque<String> continues) throws JSONException {
        JSONArray children = listing.getJSONObject("data").getJSONArray("children");
        for (int i = 0; i < children.length(); i++) collectMoreThing(children.getJSONObject(i), batches, continues);
    }

    private void collectMoreThing(JSONObject thing, Deque<List<String>> batches, Deque<String> continues) throws JSONException {
        JSONObject d = thing.optJSONObject("data");
        if (d == null) return;
        if ("more".equals(thing.optString("kind"))) {
            JSONArray ids = d.optJSONArray("children");
            if (ids == null || ids.length() == 0) {
                String parent = d.optString("parent_id", "");
                if (parent.startsWith("t1_")) continues.add(parent.substring(3));
                return;
            }
            List<String> batch = new ArrayList<>();
            for (int i = 0; i < ids.length(); i++) {
                batch.add(ids.getString(i));
                if (batch.size() == 100) {
                    batches.add(batch);
                    batch = new ArrayList<>();
                }
            }
            if (!batch.isEmpty()) batches.add(batch);
        } else if (d.opt("replies") instanceof JSONObject) {
            collectMore(d.getJSONObject("replies"), batches, continues);
        }
    }

    // ---- Route "old": old.reddit.com pages ----

    private static final Pattern OLD_MORE = Pattern.compile(
        "morechildren\\(this,\\s*'(t3_[a-z0-9]+)',\\s*'([a-z]*)',\\s*'([a-z0-9,]+)',\\s*'?(true|false)'?");
    private static final Pattern OLD_CONTINUE = Pattern.compile("class=\\\\?\"deepthread\\\\?\"><a href=\\\\?\"([^\"\\\\]+)");

    private void expandOld(String postId) throws Exception {
        Deque<String[]> more = new ArrayDeque<>();
        Deque<String> continues = new ArrayDeque<>();
        Set<String> seen = new LinkedHashSet<>();
        findOld(body(new JSONObject().put("file", "old-0.html")), more, continues, seen);
        int n = 0;
        while ((!more.isEmpty() || !continues.isEmpty()) && budgetLeft("old")) {
            n++;
            extraRequests++;
            if (!more.isEmpty()) {
                String[] m = more.poll();
                String form = "link_id=" + m[0] + "&sort=" + m[1] + "&children=" + URLEncoder.encode(m[2], "UTF-8")
                    + "&limit_children=" + m[3] + "&renderstyle=html&api_type=json";
                JSONObject rec = get("old_more", "https://old.reddit.com/api/morechildren", "old-more-" + n + ".json", form);
                if (rec.optInt("status") == 200) findOld(body(rec), more, continues, seen);
            } else {
                String href = continues.poll();
                String u = (href.startsWith("http") ? href : "https://old.reddit.com" + href).replace("www.reddit.com", "old.reddit.com");
                JSONObject rec = get("old_continue", u + (u.contains("?") ? "&" : "?") + "limit=500", "old-cont-" + n + ".html", null);
                if (rec.optInt("status") == 200) findOld(body(rec), more, continues, seen);
            }
        }
    }

    private void findOld(String b, Deque<String[]> more, Deque<String> continues, Set<String> seen) {
        if (b == null) return;
        String t = b.replace("&#39;", "'").replace("\\u0027", "'");
        Matcher m = OLD_MORE.matcher(t);
        while (m.find()) {
            if (seen.add("m:" + m.group(3))) more.add(new String[] {m.group(1), m.group(2), m.group(3), m.group(4)});
        }
        Matcher cm = OLD_CONTINUE.matcher(t);
        while (cm.find()) {
            if (seen.add("c:" + cm.group(1))) continues.add(cm.group(1));
        }
    }

    // ---- Images ----

    private JSONObject downloadImages(String best) throws Exception {
        Set<String> urls = new LinkedHashSet<>();
        if ("json".equals(best)) {
            JSONObject post = new JSONArray(body(new JSONObject().put("file", "json-0.json")))
                .getJSONObject(0).getJSONObject("data").getJSONArray("children").getJSONObject(0).getJSONObject("data");
            String u = post.optString("url", "");
            if (u.matches("https://(i\\.redd\\.it|i\\.imgur\\.com)/.*")) urls.add(u);
            JSONObject meta = post.optJSONObject("media_metadata");
            if (meta != null) {
                for (java.util.Iterator<String> it = meta.keys(); it.hasNext(); ) {
                    JSONObject s = meta.getJSONObject(it.next()).optJSONObject("s");
                    if (s != null && s.has("u")) urls.add(s.getString("u"));
                }
            }
            JSONObject preview = post.optJSONObject("preview");
            if (urls.isEmpty() && preview != null) {
                urls.add(preview.getJSONArray("images").getJSONObject(0).getJSONObject("source").getString("url"));
            }
        } else if (best != null) {
            String b = body(new JSONObject().put("file", best + "-0.html"));
            // Only look before the comments start, so we get the post's own pictures.
            int cut = b.indexOf("old".equals(best) ? "class=\"commentarea\"" : "<shreddit-comment-tree");
            Matcher m = IMG.matcher(cut > 0 ? b.substring(0, cut) : b);
            while (m.find() && urls.size() < 12) urls.add(m.group().replace("&amp;", "&"));
        }
        JSONObject out = new JSONObject();
        out.put("found", urls.size());
        int ok = 0, i = 0;
        long bytes = 0;
        for (String u : urls) {
            if (i >= 6) break;
            i++;
            JSONObject rec = get("image", u, "img-" + i, null);
            if (rec.optInt("status") == 200) {
                ok++;
                bytes += rec.optLong("bytes");
            }
        }
        out.put("downloaded", ok);
        out.put("bytes", bytes);
        return out;
    }
}

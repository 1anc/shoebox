package app.shoebox.phase0;

import android.content.Context;
import android.os.Build;
import android.os.Process;
import android.os.SystemClock;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.OutOfQuotaPolicy;
import androidx.work.WorkManager;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONException;
import org.json.JSONObject;

/** Records a shared link and hands the slow work to a background job. Never touches the network. */
public final class Saves {

    private static final Pattern URL = Pattern.compile("https?://[^\\s<>\"]+");

    private Saves() {}

    /**
     * @param route       "fast" (native screen), "web" (Capacitor + send-intent) or "manual" (typed in the dashboard)
     * @param createUptime uptime when the share screen's onCreate ran
     */
    public static JSONObject record(Context c, String route, String text, String subject, long createUptime) {
        long now = SystemClock.uptimeMillis();
        JSONObject save = new JSONObject();
        try {
            save.put("id", UUID.randomUUID().toString());
            save.put("route", route);
            save.put("savedAt", System.currentTimeMillis());
            save.put("sharedText", text == null ? "" : text);
            save.put("subject", subject == null ? "" : subject);
            save.put("url", firstUrl(text));
            JSONObject t = new JSONObject();
            boolean cold = Phase0App.firstLaunchInProcess && (createUptime - Process.getStartUptimeMillis()) < 5000;
            Phase0App.firstLaunchInProcess = false;
            t.put("cold", cold);
            t.put("processStartUptime", Process.getStartUptimeMillis());
            if (Build.VERSION.SDK_INT >= 33) t.put("startRequestedUptime", Process.getStartRequestedUptimeMillis());
            t.put("appCreateUptime", Phase0App.appCreateUptime);
            t.put("activityCreateUptime", createUptime);
            t.put("recordedUptime", now);
            t.put("recordedElapsedNanos", SystemClock.elapsedRealtimeNanos());
            save.put("timing", t);
            JSONObject cap = new JSONObject();
            cap.put("state", "queued");
            save.put("capture", cap);
        } catch (JSONException ignored) {
        }
        Store.add(c, Store.SAVES, save);
        enqueueCapture(c, save.optString("id"));
        HeartbeatWorker.ensureScheduled(c);
        return save;
    }

    /** Called just before the share screen closes. */
    public static void markFinished(Context c, String id) {
        final long now = SystemClock.uptimeMillis();
        final long nanos = SystemClock.elapsedRealtimeNanos();
        Store.update(c, Store.SAVES, id, o -> {
            JSONObject t = o.getJSONObject("timing");
            t.put("finishUptime", now);
            t.put("finishElapsedNanos", nanos);
        });
    }

    public static void enqueueCapture(Context c, String saveId) {
        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(CaptureWorker.class)
            .setInputData(new Data.Builder().putString("saveId", saveId).build())
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .addTag("capture")
            .build();
        WorkManager.getInstance(c).enqueueUniqueWork("capture-" + saveId, ExistingWorkPolicy.REPLACE, req);
    }

    public static String firstUrl(String text) {
        if (text == null) return "";
        Matcher m = URL.matcher(text);
        return m.find() ? m.group().replaceAll("[).,;!?]+$", "") : "";
    }
}

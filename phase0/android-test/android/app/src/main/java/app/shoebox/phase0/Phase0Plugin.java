package app.shoebox.phase0;

import android.Manifest;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.ApplicationStartInfo;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Bridge between the test dashboard (web) and the phone. */
@CapacitorPlugin(name = "Phase0")
public class Phase0Plugin extends Plugin {

    /** Saves a link shared into the web share screen (or typed in the dashboard). */
    @PluginMethod
    public void saveShare(PluginCall call) {
        Activity a = getActivity();
        boolean web = a instanceof ShareWebActivity;
        long created = web ? ShareWebActivity.lastCreateUptime : SystemClock.uptimeMillis();
        JSONObject save = Saves.record(getContext(), web ? "web" : "manual", call.getString("text"), call.getString("subject"), created);
        if (web && call.getBoolean("finish", true)) {
            Saves.markFinished(getContext(), save.optString("id"));
            call.resolve(new JSObject().put("id", save.optString("id")));
            a.finish();
            a.overridePendingTransition(0, 0);
            return;
        }
        call.resolve(new JSObject().put("id", save.optString("id")));
    }

    @PluginMethod
    public void getState(PluginCall call) {
        android.content.Context c = getContext();
        try {
            JSObject ret = new JSObject();
            ret.put("saves", Store.readArray(c, Store.SAVES));
            ret.put("reminders", Store.readArray(c, Store.REMINDERS));
            ret.put("heartbeat", Store.tail(c, Store.HEARTBEAT, 2000));
            ret.put("events", Store.tail(c, Store.EVENTS, 100));
            ret.put("phone", HeartbeatWorker.phoneState(c));
            JSONObject dev = new JSONObject();
            dev.put("manufacturer", Build.MANUFACTURER);
            dev.put("model", Build.MODEL);
            dev.put("sdk", Build.VERSION.SDK_INT);
            dev.put("release", Build.VERSION.RELEASE);
            try {
                dev.put("appVersion", c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName);
            } catch (Exception ignored) {
            }
            dev.put("notificationsAllowed", androidx.core.app.NotificationManagerCompat.from(c).areNotificationsEnabled());
            dev.put("nowElapsedNanos", SystemClock.elapsedRealtimeNanos());
            dev.put("nowUptimeMs", SystemClock.uptimeMillis());
            dev.put("now", System.currentTimeMillis());
            ret.put("device", dev);
            ret.put("startInfo", startInfo());
            call.resolve(ret);
        } catch (JSONException e) {
            call.reject(e.toString());
        }
    }

    /** Android 15+ keeps its own record of each app start, with timestamps. */
    private JSONArray startInfo() throws JSONException {
        JSONArray out = new JSONArray();
        if (Build.VERSION.SDK_INT < 35) return out;
        ActivityManager am = getContext().getSystemService(ActivityManager.class);
        List<ApplicationStartInfo> list = am.getHistoricalProcessStartReasons(30);
        for (ApplicationStartInfo i : list) {
            JSONObject o = new JSONObject();
            o.put("startType", i.getStartType());
            o.put("reason", i.getReason());
            o.put("state", i.getStartupState());
            o.put("launchMode", i.getLaunchMode());
            Intent in = i.getIntent();
            if (in != null && in.getComponent() != null) o.put("component", in.getComponent().getShortClassName());
            JSONObject ts = new JSONObject();
            for (Map.Entry<Integer, Long> e : i.getStartupTimestamps().entrySet()) ts.put(String.valueOf(e.getKey()), e.getValue());
            o.put("timestamps", ts);
            out.put(o);
        }
        return out;
    }

    @PluginMethod
    public void listFiles(PluginCall call) {
        File dir = Store.captureDir(getContext(), call.getString("saveId", ""));
        JSONArray arr = new JSONArray();
        File[] files = dir.listFiles();
        if (files != null) {
            for (File f : files) {
                arr.put(new JSObject().put("name", f.getName()).put("size", f.length()));
            }
        }
        call.resolve(new JSObject().put("files", arr));
    }

    @PluginMethod
    public void readFile(PluginCall call) {
        File f = new File(Store.captureDir(getContext(), call.getString("saveId", "")), call.getString("name", "").replaceAll("[/\\\\]", ""));
        String text = Store.readText(f);
        call.resolve(new JSObject().put("text", text == null ? "" : text));
    }

    @PluginMethod
    public void recapture(PluginCall call) {
        String id = call.getString("saveId", "");
        Store.update(getContext(), Store.SAVES, id, o -> o.put("capture", new JSONObject().put("state", "queued")));
        Saves.enqueueCapture(getContext(), id);
        call.resolve();
    }

    @PluginMethod
    public void scheduleReminder(PluginCall call) {
        try {
            JSONObject r = Reminders.schedule(getContext(), call.getLong("at", 0L), call.getString("label", "Test reminder"));
            call.resolve(JSObject.fromJSONObject(r));
        } catch (JSONException e) {
            call.reject(e.toString());
        }
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        String which = call.getString("which", "app");
        Uri pkg = Uri.parse("package:" + getContext().getPackageName());
        Intent i;
        switch (which) {
            case "exactAlarm":
                i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg);
                break;
            case "battery":
                i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg);
                break;
            case "notifications":
                i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
                break;
            default:
                i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
        }
        try {
            getActivity().startActivity(i);
        } catch (Exception e) {
            getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg));
        }
        call.resolve();
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33) {
            ActivityCompat.requestPermissions(getActivity(), new String[] {Manifest.permission.POST_NOTIFICATIONS}, 7);
        }
        call.resolve();
    }

    @PluginMethod
    public void copyText(PluginCall call) {
        ClipboardManager cm = getContext().getSystemService(ClipboardManager.class);
        cm.setPrimaryClip(ClipData.newPlainText("Shoebox test report", call.getString("text", "")));
        call.resolve();
    }

    /** Zips one save's raw Reddit answers and opens the share sheet, so the files can be sent to Claude. */
    @PluginMethod
    public void exportCapture(PluginCall call) {
        String id = call.getString("saveId", "");
        File dir = Store.captureDir(getContext(), id);
        File zip = new File(getContext().getCacheDir(), "shoebox-capture-" + id.substring(0, Math.min(8, id.length())) + ".zip");
        try (java.util.zip.ZipOutputStream out = new java.util.zip.ZipOutputStream(new java.io.FileOutputStream(zip))) {
            JSONObject save = Store.find(getContext(), Store.SAVES, id);
            out.putNextEntry(new java.util.zip.ZipEntry("save.json"));
            out.write((save == null ? "{}" : save.toString(2)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
            out.closeEntry();
            File[] files = dir.listFiles();
            if (files != null) {
                for (File f : files) {
                    if (f.getName().startsWith("img-")) continue; // pictures aren't needed and make the file big
                    out.putNextEntry(new java.util.zip.ZipEntry(f.getName()));
                    java.nio.file.Files.copy(f.toPath(), out);
                    out.closeEntry();
                }
            }
        } catch (Exception e) {
            call.reject(e.toString());
            return;
        }
        Uri uri = androidx.core.content.FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", zip);
        Intent send = new Intent(Intent.ACTION_SEND).setType("application/zip").putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getActivity().startActivity(Intent.createChooser(send, "Send the raw Reddit files"));
        call.resolve();
    }

    @PluginMethod
    public void shareText(PluginCall call) {
        Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
        getActivity().startActivity(Intent.createChooser(send, "Send the test report"));
        call.resolve();
    }
}

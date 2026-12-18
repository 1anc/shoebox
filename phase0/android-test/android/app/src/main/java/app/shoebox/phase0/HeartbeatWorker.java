package app.shoebox.phase0;

import android.app.AlarmManager;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.os.PowerManager;
import androidx.annotation.NonNull;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.util.concurrent.TimeUnit;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Runs about every 15 minutes (Android's shortest interval) and writes down when it ran.
 * The gaps show how much the phone maker's battery management holds background work back.
 */
public class HeartbeatWorker extends Worker {

    public HeartbeatWorker(@NonNull Context c, @NonNull WorkerParameters p) {
        super(c, p);
    }

    public static void ensureScheduled(Context c) {
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(HeartbeatWorker.class, 15, TimeUnit.MINUTES).build();
        WorkManager.getInstance(c).enqueueUniquePeriodicWork("heartbeat", ExistingPeriodicWorkPolicy.KEEP, req);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context c = getApplicationContext();
        JSONObject o = new JSONObject();
        try {
            o.put("at", System.currentTimeMillis());
            o.putOpt("phone", phoneState(c));
        } catch (JSONException ignored) {
        }
        Store.appendLine(c, Store.HEARTBEAT, o);
        return Result.success();
    }

    /** Battery, standby and alarm settings that decide whether background work runs. */
    public static JSONObject phoneState(Context c) throws JSONException {
        JSONObject s = new JSONObject();
        PowerManager pm = c.getSystemService(PowerManager.class);
        s.put("batteryUnrestricted", pm.isIgnoringBatteryOptimizations(c.getPackageName()));
        s.put("deviceIdle", pm.isDeviceIdleMode());
        s.put("powerSave", pm.isPowerSaveMode());
        UsageStatsManager usm = c.getSystemService(UsageStatsManager.class);
        s.put("standbyBucket", usm.getAppStandbyBucket());
        AlarmManager am = c.getSystemService(AlarmManager.class);
        s.put("exactAlarmsAllowed", am.canScheduleExactAlarms());
        return s;
    }
}

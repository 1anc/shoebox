package app.shoebox.phase0;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Test reminders scheduled on the phone itself (spec 7.2), to see if they arrive on time. */
public final class Reminders {

    private Reminders() {}

    public static JSONObject schedule(Context c, long at, String label) throws JSONException {
        JSONObject r = new JSONObject();
        r.put("id", "r" + System.currentTimeMillis());
        r.put("label", label);
        r.put("dueAt", at);
        r.put("createdAt", System.currentTimeMillis());
        r.put("state", "scheduled");
        r.put("snoozes", 0);
        r.put("mode", arm(c, r.getString("id"), at));
        Store.add(c, Store.REMINDERS, r);
        return r;
    }

    /** Sets the Android alarm. Returns "exact" or "inexact" (when exact alarms aren't allowed). */
    static String arm(Context c, String id, long at) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = PendingIntent.getBroadcast(c, id.hashCode(),
            new Intent(c, ReminderReceiver.class).setAction(ReminderReceiver.FIRE).putExtra("id", id),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        if (am.canScheduleExactAlarms()) {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            return "exact";
        }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        return "inexact";
    }

    /** Alarms are wiped when the phone restarts, so set them again. */
    public static void rearmAll(Context c) {
        JSONArray all = Store.readArray(c, Store.REMINDERS);
        for (int i = 0; i < all.length(); i++) {
            JSONObject r = all.optJSONObject(i);
            if (r != null && "scheduled".equals(r.optString("state"))) {
                arm(c, r.optString("id"), Math.max(r.optLong("dueAt"), System.currentTimeMillis() + 5000));
            }
        }
        Store.log(c, "reminders_rearmed", String.valueOf(all.length()));
    }
}

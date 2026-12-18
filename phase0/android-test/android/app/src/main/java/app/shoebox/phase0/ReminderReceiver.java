package app.shoebox.phase0;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import org.json.JSONObject;

/** Shows the reminder, and handles Snooze and Done without opening the app (REM-2). */
public class ReminderReceiver extends BroadcastReceiver {

    static final String FIRE = "app.shoebox.phase0.FIRE";
    static final String SNOOZE = "app.shoebox.phase0.SNOOZE";
    static final String DONE = "app.shoebox.phase0.DONE";
    static final long SNOOZE_MS = 10 * 60 * 1000;

    @Override
    public void onReceive(Context c, Intent intent) {
        String id = intent.getStringExtra("id");
        if (id == null) return;
        final long now = System.currentTimeMillis();
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        String action = intent.getAction() == null ? "" : intent.getAction();
        switch (action) {
            case FIRE: {
                final boolean idle = c.getSystemService(PowerManager.class).isDeviceIdleMode();
                JSONObject r = Store.update(c, Store.REMINDERS, id, o -> {
                    o.put("state", "fired");
                    o.put("firedAt", now);
                    o.put("lateBySeconds", (now - o.getLong("dueAt")) / 1000);
                    o.put("deviceWasIdle", idle);
                });
                String label = r == null ? "Test reminder" : r.optString("label");
                nm.notify(id.hashCode(), new NotificationCompat.Builder(c, Phase0App.CH_REMINDER)
                    .setSmallIcon(android.R.drawable.ic_popup_reminder)
                    .setContentTitle("Shoebox test reminder")
                    .setContentText(label)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setAutoCancel(true)
                    .setContentIntent(PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
                    .addAction(0, "Snooze 10 min", action(c, SNOOZE, id))
                    .addAction(0, "Done", action(c, DONE, id))
                    .build());
                break;
            }
            case SNOOZE: {
                final long due = now + SNOOZE_MS;
                Store.update(c, Store.REMINDERS, id, o -> {
                    o.put("state", "scheduled");
                    o.put("dueAt", due);
                    o.put("snoozes", o.optInt("snoozes") + 1);
                    o.put("lastSnoozedAt", now);
                    o.put("mode", Reminders.arm(c, id, due));
                });
                nm.cancel(id.hashCode());
                break;
            }
            case DONE: {
                Store.update(c, Store.REMINDERS, id, o -> {
                    o.put("state", "done");
                    o.put("doneAt", now);
                });
                nm.cancel(id.hashCode());
                break;
            }
            default:
        }
    }

    private static PendingIntent action(Context c, String action, String id) {
        return PendingIntent.getBroadcast(c, (action + id).hashCode(),
            new Intent(c, ReminderReceiver.class).setAction(action).putExtra("id", id),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}

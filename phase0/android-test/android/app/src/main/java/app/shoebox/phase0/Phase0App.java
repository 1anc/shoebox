package app.shoebox.phase0;

import android.app.Application;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.SystemClock;

public class Phase0App extends Application {

    /** Uptime when this process's Application started. Used to tell cold starts from warm ones. */
    public static long appCreateUptime;
    /** True until the first share screen of this process has been measured. */
    public static boolean firstLaunchInProcess = true;

    public static final String CH_CAPTURE = "capture";
    public static final String CH_REMINDER = "reminder";

    @Override
    public void onCreate() {
        appCreateUptime = SystemClock.uptimeMillis();
        super.onCreate();
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CH_CAPTURE, "Saving comments", NotificationManager.IMPORTANCE_LOW));
        nm.createNotificationChannel(new NotificationChannel(CH_REMINDER, "Reminders", NotificationManager.IMPORTANCE_HIGH));
    }
}

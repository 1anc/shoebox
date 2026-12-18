package app.shoebox.phase0;

import android.os.Bundle;
import android.os.SystemClock;
import com.getcapacitor.BridgeActivity;

/** "Shoebox web": the Capacitor web view receives the share through the send-intent plugin. */
public class ShareWebActivity extends BridgeActivity {

    public static long lastCreateUptime;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        lastCreateUptime = SystemClock.uptimeMillis();
        registerPlugin(Phase0Plugin.class);
        super.onCreate(savedInstanceState);
    }
}

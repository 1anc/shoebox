package app.shoebox.phase0;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(Phase0Plugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        HeartbeatWorker.ensureScheduled(this);
        Store.log(this, "app_opened", "");
    }
}

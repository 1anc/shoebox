package app.shoebox;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** What the bundled start screen (src/) asks the phone side. */
@CapacitorPlugin(name = "Shoebox")
public class ShoeboxPlugin extends Plugin {
    private static ShoeboxPlugin current;

    @Override
    public void load() {
        current = this;
    }

    @PluginMethod
    public void getState(PluginCall call) {
        call.resolve(state());
    }

    /** Opens Shoebox's "Connect the phone app" page in the phone's browser, where the owner is signed in. */
    @PluginMethod
    public void openConnectPage(PluginCall call) {
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.SHOEBOX_SITE + "/phone/connect"));
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(open);
        call.resolve();
    }

    static void statusChanged() {
        ShoeboxPlugin plugin = current;
        if (plugin != null) plugin.notifyListeners("stateChange", plugin.state());
    }

    private JSObject state() {
        Session session = Session.load(getContext());
        JSObject state = new JSObject();
        state.put("connected", session != null);
        state.put("site", session != null ? session.site : BuildConfig.SHOEBOX_SITE);
        state.put("email", session != null ? session.email : "");
        state.put("waiting", SaveQueue.get(getContext()).waitingCount());
        String status = Connect.status;
        state.put("connecting", "connecting".equals(status));
        state.put("error", status != null && !"connecting".equals(status) ? status : "");
        // Read once: the start screen opens the library with it (src/start-screen.ts).
        state.put("open", MainActivity.pendingOpen);
        MainActivity.pendingOpen = "";
        return state;
    }
}

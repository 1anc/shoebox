package app.shoebox;

import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebBackForwardList;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import java.lang.ref.WeakReference;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

/**
 * The app: a start screen bundled in the app (src/), then the Shoebox web
 * app's library in the same web view. Also receives the connect link
 * (spec 10) and starts the upload job for any saves still on the phone.
 */
public class MainActivity extends BridgeActivity {
    /** Intent extra: a bookmark to show, from the save sheet's "Already saved" (spec 2.1, #7). */
    static final String OPEN_BOOKMARK = "openBookmark";

    /** A bookmark to show once the start screen opens the library (ShoeboxPlugin, src/start-screen.ts). */
    static volatile String pendingOpen = "";

    /** The app while it's on screen, so a finished upload can refresh its page. */
    private static WeakReference<MainActivity> onScreen = new WeakReference<>(null);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ShoeboxPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        bridge.setWebViewClient(new SignInKeeper());
        UploadWorker.start(this);
        getOnBackPressedDispatcher().addCallback(this, backButton);
        handle(getIntent());
        askForNotificationsOnce();
    }

    /**
     * Android 13 and later hide an app's notifications until the owner allows
     * them, so "Saving comments…" (RedditWorker) never showed. Asked once;
     * saving works the same either way.
     */
    private void askForNotificationsOnce() {
        if (android.os.Build.VERSION.SDK_INT < 33) return;
        String permission = android.Manifest.permission.POST_NOTIFICATIONS;
        if (checkSelfPermission(permission) == android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        android.content.SharedPreferences prefs = getSharedPreferences("shoebox", MODE_PRIVATE);
        if (prefs.getBoolean("askedNotifications", false)) return;
        prefs.edit().putBoolean("askedNotifications", true).apply();
        requestPermissions(new String[] {permission}, 4311);
    }

    /** The phone's Back: the page first, then the page before, then leave (Back.java). */
    private final OnBackPressedCallback backButton = new OnBackPressedCallback(true) {
        @Override
        public void handleOnBackPressed() {
            WebView view = bridge == null ? null : bridge.getWebView();
            if (view == null) {
                leave();
                return;
            }
            view.evaluateJavascript(
                    "typeof window.shoeboxBack === 'function' && window.shoeboxBack() === true",
                    handled -> {
                        if ("true".equals(handled)) return;
                        if (canGoBack(view)) view.goBack();
                        else leave();
                    });
        }
    };

    private boolean canGoBack(WebView view) {
        WebBackForwardList pages = view.copyBackForwardList();
        int here = pages.getCurrentIndex();
        if (here < 1) return false;
        Session session = Session.load(this);
        return Back.canReturnTo(session == null ? null : session.site, pages.getItemAtIndex(here - 1).getUrl());
    }

    /** Android's own Back: the app goes away. */
    private void leave() {
        backButton.setEnabled(false);
        getOnBackPressedDispatcher().onBackPressed();
        backButton.setEnabled(true);
    }

    @Override
    public void onResume() {
        super.onResume();
        onScreen = new WeakReference<>(this);
        // Saves shared while the app was in the background show up straight away.
        refreshPage();
        // A newer build of the app on GitHub? Offer it (Updates.java).
        Updates.check(this);
        // The save sheet's copies of the categories and saved links catch up with changes made elsewhere.
        new Thread(() -> {
            CategoryCache.refresh(getApplicationContext());
            LinkCache.refresh(getApplicationContext());
        }).start();
    }

    @Override
    public void onPause() {
        onScreen = new WeakReference<>(null);
        super.onPause();
    }

    /** Tells the library page, if it's on screen, that a save from the share sheet has arrived. */
    static void saveArrived() {
        MainActivity app = onScreen.get();
        if (app != null) app.runOnUiThread(app::refreshPage);
    }

    /** Asks the Shoebox page in the web view to reload its list (web: use-refresh-on-return.ts). */
    private void refreshPage() {
        if (bridge == null || bridge.getWebView() == null) return;
        bridge.getWebView().evaluateJavascript("window.dispatchEvent(new Event('shoebox:refresh'))", null);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handle(intent);
    }

    private void handle(Intent intent) {
        String bookmark = intent == null ? null : intent.getStringExtra(OPEN_BOOKMARK);
        if (bookmark != null && !bookmark.isEmpty()) {
            intent.removeExtra(OPEN_BOOKMARK);
            showBookmark(bookmark);
        }
        Uri link = intent == null ? null : intent.getData();
        if (link != null && Intent.ACTION_VIEW.equals(intent.getAction()) && "connect".equals(link.getHost())) {
            Connect.start(this, link.getQueryParameter("site"), link.getQueryParameter("token"));
        }
    }

    /**
     * Shows one bookmark in the library. When the library is already on screen it goes
     * there straight away; otherwise the start screen opens the library with it.
     */
    private void showBookmark(String id) {
        Session session = Session.load(this);
        WebView view = bridge == null ? null : bridge.getWebView();
        String here = view == null ? null : view.getUrl();
        if (session != null && here != null && Back.canReturnTo(session.site, here)) {
            view.loadUrl(session.site + "/?open=" + Uri.encode(id));
            return;
        }
        pendingOpen = id;
        ShoeboxPlugin.statusChanged();
    }

    /** Opens a Shoebox page in the web view, signed in. */
    void openInWebView(String url) {
        runOnUiThread(() -> bridge.getWebView().loadUrl(url));
    }

    /**
     * The web view keeps its own sign-in (cookies). If it ever lands on
     * Shoebox's sign-in screen, where an emailed link can't reach it, the app
     * signs it in again with its own sign-in instead.
     */
    private final class SignInKeeper extends BridgeWebViewClient {
        SignInKeeper() {
            super(bridge);
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            Session session = Session.load(MainActivity.this);
            Uri page = Uri.parse(url);
            if (session != null
                    && "/sign-in".equals(page.getPath())
                    && url.startsWith(session.site + "/")) {
                Connect.signInWebView(MainActivity.this);
            }
        }
    }
}

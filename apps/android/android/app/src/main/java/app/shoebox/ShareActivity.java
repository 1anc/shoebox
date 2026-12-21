package app.shoebox;

import android.app.Activity;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import java.util.regex.Pattern;

/**
 * Where a share from another app lands (spec 2.1). The save is kept on the
 * phone at once, before any network call, and the upload job sends it. A
 * small "Saved · Undo" notice then sits at the bottom of the app the owner came
 * from: touches outside it go to that app, and it closes by itself.
 *
 * Once the phone is connected, the save sheet opens next (SaveSheet:
 * categories and "What caught your eye?"). The save is already kept by then,
 * so closing the sheet any way but × keeps it; the notice follows.
 */
public final class ShareActivity extends Activity {
    /** Same as the web app's Undo notice (UNDO_SECONDS in packages/ui undo-notice.tsx). */
    static final int NOTICE_SECONDS = 15;

    private static final Pattern LINK = Pattern.compile("https?://\\S", Pattern.CASE_INSENSITIVE);

    private final Handler handler = new Handler(Looper.getMainLooper());
    private String clientSaveId;
    private SaveSheet sheet;
    private boolean isNote;
    private OnBackInvokedCallback backOnSheet;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent intent = getIntent();
        CharSequence shared = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String text = shared == null ? "" : shared.toString().trim();
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if (!Intent.ACTION_SEND.equals(intent.getAction()) || text.isEmpty()) {
            Toast.makeText(this, R.string.nothing_to_save, Toast.LENGTH_SHORT).show();
            finish();
            return;
        }
        // Kept first, so the save survives whatever happens next (SAVE-2).
        clientSaveId = SaveQueue.get(this).add(text, subject);
        UploadWorker.start(this);
        isNote = !LINK.matcher(text).find();
        showSheet(text, subject);
    }

    private void showSheet(String text, String subject) {
        sheet = new SaveSheet(this, clientSaveId, text, subject, isNote, new SaveSheet.Listener() {
            @Override
            public void onKeep() {
                int message = savedText();
                closeSheet(true);
                showNotice(message);
            }

            @Override
            public void onOpen(String bookmarkId) {
                closeSheet(true);
                Intent open = new Intent(ShareActivity.this, MainActivity.class)
                        .putExtra(MainActivity.OPEN_BOOKMARK, bookmarkId)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(open);
                finish();
            }

            @Override
            public void onCancel() {
                closeSheet(false);
                SaveQueue.get(ShareActivity.this).undo(clientSaveId);
                UploadWorker.start(ShareActivity.this);
                Toast.makeText(ShareActivity.this, R.string.not_saved, Toast.LENGTH_SHORT).show();
                finish();
            }
        });
        // The sheet's page draws its own see-through space above the sheet.
        FrameLayout frame = new FrameLayout(this);
        frame.addView(sheet.view(), new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        // Above the navigation bar, and above the keyboard while typing.
        frame.setOnApplyWindowInsetsListener((v, insets) -> {
            int bottom = Build.VERSION.SDK_INT >= 30
                    ? insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime()).bottom
                    : insets.getSystemWindowInsetBottom();
            v.setPadding(0, 0, 0, bottom);
            return insets;
        });
        setContentView(frame);
        if (Build.VERSION.SDK_INT >= 33) {
            // Newer Android sends Back here instead of onBackPressed.
            backOnSheet = this::backFromSheet;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, backOnSheet);
        }
    }

    private int savedText() {
        if (Session.load(this) == null) return R.string.saved_not_connected;
        if (sheet != null && sheet.already()) return R.string.saved_again;
        return isNote ? R.string.saved_note : R.string.saved_link;
    }

    /** Ends the sheet; `keep` stores what was picked on it. */
    private void closeSheet(boolean keep) {
        if (sheet == null) return;
        if (backOnSheet != null && Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backOnSheet);
            backOnSheet = null;
        }
        if (keep) sheet.keepPicks();
        sheet.destroy();
        sheet = null;
    }

    @Override
    public void onBackPressed() {
        if (sheet != null) {
            backFromSheet();
            return;
        }
        super.onBackPressed();
    }

    /** Back keeps the save and what was picked (SAVE-3). */
    private void backFromSheet() {
        int message = savedText();
        closeSheet(true);
        showNotice(message);
    }

    @Override
    protected void onStop() {
        super.onStop();
        // Left another way (Home, another app): the save stays, with what was picked.
        if (sheet != null) {
            closeSheet(true);
            finish();
        }
    }

    private void showNotice(int message) {
        Window window = getWindow();
        // Only the notice belongs to this screen; the rest of the screen stays the other app's.
        window.addFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL);
        window.addFlags(WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH);
        WindowManager.LayoutParams params = window.getAttributes();
        params.gravity = Gravity.BOTTOM;
        params.width = WindowManager.LayoutParams.MATCH_PARENT;
        params.height = WindowManager.LayoutParams.WRAP_CONTENT;
        window.setAttributes(params);
        setContentView(R.layout.saved_notice);

        // Above the phone's navigation bar, which the window would otherwise sit under.
        View notice = findViewById(R.id.notice);
        int margin = ((ViewGroup.MarginLayoutParams) notice.getLayoutParams()).bottomMargin;
        notice.setOnApplyWindowInsetsListener((v, insets) -> {
            int bottom = Build.VERSION.SDK_INT >= 30
                    ? insets.getInsets(WindowInsets.Type.systemBars()).bottom
                    : insets.getSystemWindowInsetBottom();
            ViewGroup.MarginLayoutParams lp = (ViewGroup.MarginLayoutParams) v.getLayoutParams();
            lp.bottomMargin = margin + bottom;
            v.setLayoutParams(lp);
            return insets;
        });

        TextView label = findViewById(R.id.notice_text);
        Button undo = findViewById(R.id.notice_undo);
        label.setText(message);
        undo.setOnClickListener(v -> {
            SaveQueue.get(this).undo(clientSaveId);
            UploadWorker.start(this);
            label.setText(R.string.undone);
            undo.setVisibility(View.GONE);
            closeAfter(1500);
        });
        closeAfter(NOTICE_SECONDS * 1000);
    }

    private void closeAfter(long millis) {
        handler.removeCallbacksAndMessages(null);
        handler.postDelayed(this::finish, millis);
    }

    @Override
    protected void onDestroy() {
        closeSheet(true);
        handler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    @Override
    public void finish() {
        super.finish();
        overridePendingTransition(0, android.R.anim.fade_out);
    }
}

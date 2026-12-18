package app.shoebox.phase0;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.widget.Toast;
import org.json.JSONObject;

/** "Shoebox fast": saves the shared link and closes at once, with no web view. */
public class QuickSaveActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        long created = SystemClock.uptimeMillis();
        super.onCreate(savedInstanceState);
        Intent i = getIntent();
        String text = i.getStringExtra(Intent.EXTRA_TEXT);
        String subject = i.getStringExtra(Intent.EXTRA_SUBJECT);
        JSONObject save = Saves.record(this, "fast", text, subject, created);
        Toast.makeText(this, "Saved to Shoebox test", Toast.LENGTH_SHORT).show();
        Saves.markFinished(this, save.optString("id"));
        finish();
        overridePendingTransition(0, 0);
    }
}

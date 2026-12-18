package app.shoebox;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.net.Uri;
import java.io.IOException;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The phone's copy of the saved links (spec 2.1, SAVE-4), so the save sheet
 * can say "Already saved" at once, even offline, with the categories it is
 * in and its note. Fetched from /api/phone/links after each upload and when
 * the app opens; only downloaded again when something changed. The sheet
 * makes the link's key itself (src/already-saved.ts), the same way Shoebox
 * does, and asks for it here.
 */
final class LinkCache extends SQLiteOpenHelper {
    private static LinkCache instance;

    static synchronized LinkCache get(Context context) {
        if (instance == null) instance = new LinkCache(context.getApplicationContext());
        return instance;
    }

    private LinkCache(Context context) {
        super(context, "links.db", null, 1);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        // `link`: the saved link as JSON (id, savedAt, saves, categories, note).
        db.execSQL("CREATE TABLE links (key TEXT PRIMARY KEY, link TEXT NOT NULL)");
        db.execSQL("CREATE TABLE version (id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL)");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        // Only version 1 so far.
    }

    /** The saved link with this key, as JSON, or "" when it isn't saved (or not known yet). */
    String lookup(String key) {
        try (Cursor c = getReadableDatabase().query("links", new String[] {"link"},
                "key = ?", new String[] {key}, null, null, null)) {
            return c.moveToFirst() ? c.getString(0) : "";
        }
    }

    /** Fetches the list from Shoebox when it changed. Call off the main thread. */
    static void refresh(Context context) {
        LinkCache cache = get(context);
        try {
            String have = cache.version();
            Api.Reply reply = Api.get(context,
                    "/api/phone/links" + (have.isEmpty() ? "" : "?have=" + Uri.encode(have)));
            if (!reply.ok() || reply.body.optBoolean("same")) return;
            JSONArray links = reply.body.optJSONArray("links");
            if (links != null) cache.replace(links, reply.body.optString("version"));
        } catch (IOException | JSONException | Api.SignedOut ignored) {
            // Offline or signed out: the copy already on the phone is used.
        }
    }

    /** Replaces the whole copy in one step, so a lookup never sees half a list. */
    void replace(JSONArray links, String version) throws JSONException {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            db.delete("links", null, null);
            ContentValues row = new ContentValues();
            for (int i = 0; i < links.length(); i++) {
                JSONObject link = links.getJSONObject(i);
                row.put("key", link.getString("key"));
                row.put("link", link.toString());
                db.insertWithOnConflict("links", null, row, SQLiteDatabase.CONFLICT_REPLACE);
            }
            ContentValues v = new ContentValues();
            v.put("id", 1);
            v.put("value", version);
            db.insertWithOnConflict("version", null, v, SQLiteDatabase.CONFLICT_REPLACE);
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
    }

    private String version() {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT value FROM version WHERE id = 1", null)) {
            return c.moveToFirst() ? c.getString(0) : "";
        }
    }
}

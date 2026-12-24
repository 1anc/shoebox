package app.shoebox;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import java.util.ArrayList;
import java.util.List;

/**
 * Saves kept on the phone until Shoebox has them (spec 2.1, SAVE-2). A share
 * is written here at once, before any network call, so it is never lost:
 * not offline, not if the app is closed, not after days without opening it.
 * The upload job (UploadWorker) sends them in order.
 *
 * Uses Android's built-in SQLite, with no extra library. The phone's full
 * local copy of the library is separate, later work.
 */
final class SaveQueue extends SQLiteOpenHelper {
    /** Waiting to be sent. */
    static final String WAITING = "waiting";
    /** Shoebox has it. */
    static final String SENT = "sent";
    /** Undo was tapped: Shoebox must take it back, if it has it. */
    static final String UNDO = "undo";
    /** Finished: undone, taken back, or nothing to save. Kept a week for the record. */
    static final String DONE = "done";

    /** The save sheet's picks (categories, note) are waiting to be sent, after the save itself. */
    static final String SHEET_WAITING = "waiting";
    static final String SHEET_SENT = "sent";

    /** What the owner picked on the save sheet, waiting to be sent. */
    static final class Sheet {
        final String clientSaveId;
        final String categoryIds;
        final String note;
        /** Set when the link was already saved: today's date for the note's dated line. */
        final String savedOn;

        Sheet(String clientSaveId, String categoryIds, String note, String savedOn) {
            this.clientSaveId = clientSaveId;
            this.categoryIds = categoryIds;
            this.note = note;
            this.savedOn = savedOn;
        }
    }

    static final class Save {
        final String clientSaveId;
        final String text;
        final String subject;
        final String state;

        Save(String clientSaveId, String text, String subject, String state) {
            this.clientSaveId = clientSaveId;
            this.text = text;
            this.subject = subject;
            this.state = state;
        }
    }

    private static SaveQueue instance;

    static synchronized SaveQueue get(Context context) {
        if (instance == null) instance = new SaveQueue(context.getApplicationContext());
        return instance;
    }

    private SaveQueue(Context context) {
        super(context, "saves.db", null, 3);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE saves ("
                + "client_save_id TEXT PRIMARY KEY,"
                + "text TEXT NOT NULL,"
                + "subject TEXT NOT NULL DEFAULT '',"
                + "state TEXT NOT NULL,"
                + "bookmark_id TEXT,"
                + "already INTEGER NOT NULL DEFAULT 0,"
                + "attempts INTEGER NOT NULL DEFAULT 0,"
                + "last_error TEXT,"
                + "created_at INTEGER NOT NULL,"
                + "updated_at INTEGER NOT NULL)");
        addSheetColumns(db);
        addSavedOnColumn(db);
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        if (oldVersion < 2) addSheetColumns(db);
        if (oldVersion < 3) addSavedOnColumn(db);
    }

    /** Version 3: the date of a repeat save, for the dated line in the note (spec 2.1). */
    private static void addSavedOnColumn(SQLiteDatabase db) {
        db.execSQL("ALTER TABLE saves ADD COLUMN sheet_saved_on TEXT");
    }

    /** Version 2: the save sheet's picks. */
    private static void addSheetColumns(SQLiteDatabase db) {
        db.execSQL("ALTER TABLE saves ADD COLUMN sheet_state TEXT");
        db.execSQL("ALTER TABLE saves ADD COLUMN sheet_categories TEXT");
        db.execSQL("ALTER TABLE saves ADD COLUMN sheet_note TEXT");
    }

    /** Keeps a share and returns its id, made here on the phone. */
    String add(String text, String subject) {
        String id = Ids.uuidV7();
        long now = System.currentTimeMillis();
        ContentValues row = new ContentValues();
        row.put("client_save_id", id);
        row.put("text", text);
        row.put("subject", subject == null ? "" : subject);
        row.put("state", WAITING);
        row.put("created_at", now);
        row.put("updated_at", now);
        getWritableDatabase().insertOrThrow("saves", null, row);
        return id;
    }

    /** Saves the upload job still has to send or take back, oldest first. */
    List<Save> unfinished() {
        List<Save> list = new ArrayList<>();
        try (Cursor c = getReadableDatabase().query("saves",
                new String[] {"client_save_id", "text", "subject", "state"},
                "state IN (?, ?)", new String[] {WAITING, UNDO}, null, null, "created_at")) {
            while (c.moveToNext()) {
                list.add(new Save(c.getString(0), c.getString(1), c.getString(2), c.getString(3)));
            }
        }
        return list;
    }

    /**
     * Earlier shares still waiting to reach Shoebox (offline), other than `exceptId`, as JSON
     * for the save sheet: text, subject, createdAt, and what was picked on their sheet. The
     * sheet checks them too, so a link shared twice while offline says "Already saved" (#7).
     */
    String waitingJson(String exceptId) {
        org.json.JSONArray list = new org.json.JSONArray();
        try (Cursor c = getReadableDatabase().query("saves",
                new String[] {"text", "subject", "created_at", "sheet_categories", "sheet_note"},
                "state = ? AND client_save_id != ?", new String[] {WAITING, exceptId},
                null, null, "created_at")) {
            while (c.moveToNext()) {
                org.json.JSONObject row = new org.json.JSONObject()
                        .put("text", c.getString(0))
                        .put("subject", c.getString(1))
                        .put("createdAt", c.getLong(2))
                        .put("categories", c.isNull(3) ? new org.json.JSONArray() : new org.json.JSONArray(c.getString(3)))
                        .put("note", c.isNull(4) ? "" : c.getString(4));
                list.put(row);
            }
        } catch (org.json.JSONException e) {
            return "[]";
        }
        return list.toString();
    }

    /** How many saves are still waiting to reach Shoebox. */
    int waitingCount() {
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT COUNT(*) FROM saves WHERE state = ?", new String[] {WAITING})) {
            return c.moveToFirst() ? c.getInt(0) : 0;
        }
    }

    void markSent(String id, String bookmarkId, boolean already) {
        ContentValues row = new ContentValues();
        row.put("bookmark_id", bookmarkId);
        row.put("already", already ? 1 : 0);
        // Undo may have been tapped while it was on its way: keep that.
        update(id, row, SENT, WAITING);
    }

    /** The bookmark's id once Shoebox has the save, or null while it's still waiting. */
    String bookmarkId(String id) {
        try (Cursor c = getReadableDatabase().query("saves", new String[] {"bookmark_id"},
                "client_save_id = ? AND state = ?", new String[] {id, SENT}, null, null, null)) {
            return c.moveToFirst() && !c.isNull(0) && !c.getString(0).isEmpty() ? c.getString(0) : null;
        }
    }

    void markDone(String id) {
        update(id, new ContentValues(), DONE, null);
    }

    void markFailed(String id, String error) {
        getWritableDatabase().execSQL(
                "UPDATE saves SET attempts = attempts + 1, last_error = ?, updated_at = ? WHERE client_save_id = ?",
                new Object[] {error, System.currentTimeMillis(), id});
    }

    /**
     * Undo (SAVE-7). The upload job then asks Shoebox to take the save back.
     * This also covers a save that is on its way at that moment; one that was
     * never sent is simply never sent, and the request finds nothing.
     */
    void undo(String id) {
        getWritableDatabase().execSQL(
                "UPDATE saves SET state = ?, updated_at = ? WHERE client_save_id = ? AND state IN (?, ?)",
                new Object[] {UNDO, System.currentTimeMillis(), id, WAITING, SENT});
    }

    /**
     * Keeps what the owner picked on the save sheet (a JSON list of category ids and
     * the note), to send once the save itself has reached Shoebox.
     */
    void setSheet(String id, String categoryIdsJson, String note, String savedOn) {
        ContentValues row = new ContentValues();
        row.put("sheet_saved_on", savedOn == null ? "" : savedOn);
        row.put("sheet_state", SHEET_WAITING);
        row.put("sheet_categories", categoryIdsJson);
        row.put("sheet_note", note);
        row.put("updated_at", System.currentTimeMillis());
        getWritableDatabase().update("saves", row, "client_save_id = ?", new String[] {id});
    }

    /** Sheet picks whose save Shoebox already has, oldest first. */
    List<Sheet> sheetsToSend() {
        List<Sheet> list = new ArrayList<>();
        try (Cursor c = getReadableDatabase().query("saves",
                new String[] {"client_save_id", "sheet_categories", "sheet_note", "sheet_saved_on"},
                "sheet_state = ? AND state = ?", new String[] {SHEET_WAITING, SENT},
                null, null, "created_at")) {
            while (c.moveToNext()) {
                list.add(new Sheet(c.getString(0), c.getString(1), c.getString(2), c.getString(3)));
            }
        }
        return list;
    }

    void markSheetSent(String id) {
        ContentValues row = new ContentValues();
        row.put("sheet_state", SHEET_SENT);
        row.put("updated_at", System.currentTimeMillis());
        getWritableDatabase().update("saves", row, "client_save_id = ?", new String[] {id});
    }

    /** True while a save still has sheet picks to send. */
    boolean hasSheetsWaiting() {
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT COUNT(*) FROM saves WHERE sheet_state = ? AND state IN (?, ?)",
                new String[] {SHEET_WAITING, WAITING, SENT})) {
            return c.moveToFirst() && c.getInt(0) > 0;
        }
    }

    /** Forgets finished saves after a week; Shoebox keeps the bookmarks. */
    void tidy() {
        long weekAgo = System.currentTimeMillis() - 7L * 24 * 60 * 60 * 1000;
        getWritableDatabase().delete("saves",
                "state IN (?, ?) AND updated_at < ? AND (sheet_state IS NULL OR sheet_state != ?)",
                new String[] {SENT, DONE, Long.toString(weekAgo), SHEET_WAITING});
    }

    private void update(String id, ContentValues row, String state, String onlyFrom) {
        row.put("state", state);
        row.put("updated_at", System.currentTimeMillis());
        if (onlyFrom == null) {
            getWritableDatabase().update("saves", row, "client_save_id = ?", new String[] {id});
        } else {
            getWritableDatabase().update("saves", row, "client_save_id = ? AND state = ?",
                    new String[] {id, onlyFrom});
        }
    }
}

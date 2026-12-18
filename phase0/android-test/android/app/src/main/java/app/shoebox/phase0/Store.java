package app.shoebox.phase0;

import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Tiny file store for the test app. Everything lives in the app's private files folder. */
public final class Store {

    public static final String SAVES = "saves.json";
    public static final String REMINDERS = "reminders.json";
    public static final String HEARTBEAT = "heartbeat.jsonl";
    public static final String EVENTS = "events.jsonl";

    private Store() {}

    public interface Edit {
        void apply(JSONObject obj) throws JSONException;
    }

    public static synchronized JSONArray readArray(Context c, String name) {
        try {
            String text = readText(new File(c.getFilesDir(), name));
            return text == null || text.isEmpty() ? new JSONArray() : new JSONArray(text);
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    public static synchronized void writeArray(Context c, String name, JSONArray arr) {
        File tmp = new File(c.getFilesDir(), name + ".tmp");
        writeText(tmp, arr.toString());
        //noinspection ResultOfMethodCallIgnored
        tmp.renameTo(new File(c.getFilesDir(), name));
    }

    /** Adds an object to a JSON array file. */
    public static synchronized void add(Context c, String name, JSONObject obj) {
        JSONArray arr = readArray(c, name);
        arr.put(obj);
        writeArray(c, name, arr);
    }

    /** Finds the object with this id in a JSON array file and edits it in place. */
    public static synchronized JSONObject update(Context c, String name, String id, Edit edit) {
        JSONArray arr = readArray(c, name);
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.optJSONObject(i);
            if (o != null && id.equals(o.optString("id"))) {
                try {
                    edit.apply(o);
                } catch (JSONException e) {
                    log(c, "store_error", e.toString());
                }
                writeArray(c, name, arr);
                return o;
            }
        }
        return null;
    }

    public static synchronized JSONObject find(Context c, String name, String id) {
        JSONArray arr = readArray(c, name);
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.optJSONObject(i);
            if (o != null && id.equals(o.optString("id"))) return o;
        }
        return null;
    }

    /** Appends one line of JSON to a log file. */
    public static synchronized void appendLine(Context c, String name, JSONObject obj) {
        try (FileOutputStream out = new FileOutputStream(new File(c.getFilesDir(), name), true)) {
            out.write((obj.toString() + "\n").getBytes(StandardCharsets.UTF_8));
        } catch (IOException ignored) {
        }
    }

    public static void log(Context c, String kind, String detail) {
        JSONObject o = new JSONObject();
        try {
            o.put("at", System.currentTimeMillis());
            o.put("kind", kind);
            o.put("detail", detail);
        } catch (JSONException ignored) {
        }
        appendLine(c, EVENTS, o);
    }

    /** The last {@code max} lines of a log file. */
    public static synchronized JSONArray tail(Context c, String name, int max) {
        JSONArray out = new JSONArray();
        String text = readText(new File(c.getFilesDir(), name));
        if (text == null) return out;
        String[] lines = text.split("\n");
        for (int i = Math.max(0, lines.length - max); i < lines.length; i++) {
            try {
                if (!lines[i].isEmpty()) out.put(new JSONObject(lines[i]));
            } catch (JSONException ignored) {
            }
        }
        return out;
    }

    public static File captureDir(Context c, String saveId) {
        File dir = new File(new File(c.getFilesDir(), "captures"), saveId.replaceAll("[^A-Za-z0-9_-]", ""));
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return dir;
    }

    public static String readText(File f) {
        if (!f.exists()) return null;
        try (InputStream in = new FileInputStream(f)) {
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] b = new byte[65536];
            int n;
            while ((n = in.read(b)) > 0) buf.write(b, 0, n);
            return buf.toString("UTF-8");
        } catch (IOException e) {
            return null;
        }
    }

    public static void writeText(File f, String text) {
        try (FileOutputStream out = new FileOutputStream(f)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        } catch (IOException ignored) {
        }
    }
}

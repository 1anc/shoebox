package app.shoebox;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.IOException;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The phone's copy of the owner's categories, for the save sheet (spec 2.1):
 * searching there is instant and works offline. Fetched again after each
 * upload and when the app opens, so it is rarely more than a save behind.
 */
final class CategoryCache {
    private static final String FILE = "categories";
    private static final String KEY = "list";

    private CategoryCache() {}

    /** {"categories": [...], "suggested": [...], "habits": {...}}, or empty lists before the first fetch. */
    static JSONObject load(Context context) {
        String raw = prefs(context).getString(KEY, null);
        try {
            if (raw != null) return new JSONObject(raw);
        } catch (JSONException ignored) {
            // A broken copy is replaced by the next fetch.
        }
        try {
            return new JSONObject().put("categories", new JSONArray()).put("suggested", new JSONArray());
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Fetches the list from Shoebox. Call off the main thread. */
    static void refresh(Context context) {
        try {
            Api.Reply reply = Api.get(context, "/api/phone/categories");
            if (!reply.ok()) return;
            JSONObject list = new JSONObject()
                    .put("categories", reply.body.optJSONArray("categories"))
                    .put("suggested", reply.body.optJSONArray("suggested"))
                    // What the sheet guesses from by itself, also offline (spec 2.1).
                    .put("habits", reply.body.optJSONObject("habits"));
            prefs(context).edit().putString(KEY, list.toString()).apply();
        } catch (IOException | JSONException | Api.SignedOut ignored) {
            // Offline or signed out: the copy already on the phone is used.
        }
    }

    /** Adds a category made on the sheet, so the next sheet has it even before a fetch. */
    static void add(Context context, String id, String name, String parentId) {
        JSONObject list = load(context);
        try {
            list.getJSONArray("categories").put(new JSONObject()
                    .put("id", id)
                    .put("name", name)
                    .put("parent_id", parentId == null ? JSONObject.NULL : parentId)
                    .put("icon", ""));
            prefs(context).edit().putString(KEY, list.toString()).apply();
        } catch (JSONException ignored) {
            // The next fetch brings it.
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }
}

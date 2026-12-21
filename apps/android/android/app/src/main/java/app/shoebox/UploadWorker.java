package app.shoebox;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.IOException;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Sends the phone's kept saves to Shoebox (spec 2.1, SAVE-2), as an Android
 * background job (WorkManager), so it runs when there is a connection, even
 * if the app was never opened again. Failed sends are retried with growing
 * waits; nothing is dropped except a share with nothing in it.
 */
public final class UploadWorker extends Worker {
    private static final String NAME = "upload-saves";

    public UploadWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    /** Starts the upload job, after any run already going. */
    static void start(Context context) {
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(UploadWorker.class)
                .setConstraints(new Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED)
                        .build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build();
        WorkManager.getInstance(context)
                .enqueueUniqueWork(NAME, ExistingWorkPolicy.APPEND_OR_REPLACE, request);
    }

    @NonNull
    @Override
    public Result doWork() {
        SaveQueue queue = SaveQueue.get(getApplicationContext());
        boolean retry = false;
        for (SaveQueue.Save save : queue.unfinished()) {
            try {
                if (SaveQueue.UNDO.equals(save.state)) {
                    retry |= !undo(queue, save);
                } else {
                    retry |= !send(queue, save);
                }
            } catch (Api.SignedOut e) {
                // Kept on the phone until the app is connected again; connecting starts this job.
                return Result.success();
            } catch (IOException | JSONException e) {
                queue.markFailed(save.clientSaveId, e.getClass().getSimpleName());
                retry = true;
                // Offline or Shoebox unreachable: the rest would fail the same way.
                break;
            }
        }
        if (!retry) {
            try {
                retry = !sendSheets(queue);
            } catch (Api.SignedOut e) {
                return Result.success();
            } catch (IOException | JSONException e) {
                retry = true;
            }
        }
        queue.tidy();
        // New categories made elsewhere show on the next save sheet.
        CategoryCache.refresh(getApplicationContext());
        // And so do links saved here or elsewhere, for "Already saved".
        LinkCache.refresh(getApplicationContext());
        return retry ? Result.retry() : Result.success();
    }

    /** Sends what was picked on the save sheet, for saves Shoebox already has. True when all went. */
    private boolean sendSheets(SaveQueue queue) throws IOException, JSONException, Api.SignedOut {
        boolean all = true;
        for (SaveQueue.Sheet sheet : queue.sheetsToSend()) {
            JSONObject body = new JSONObject()
                    .put("clientSaveId", sheet.clientSaveId)
                    .put("categoryIds", new JSONArray(sheet.categoryIds == null ? "[]" : sheet.categoryIds))
                    .put("note", sheet.note == null ? "" : sheet.note)
                    .put("savedOn", sheet.savedOn == null ? "" : sheet.savedOn);
            Api.Reply reply = Api.call(getApplicationContext(), "/api/phone/sheet", body);
            if (reply.ok()) {
                queue.markSheetSent(sheet.clientSaveId);
                MainActivity.saveArrived();
            } else {
                queue.markFailed(sheet.clientSaveId, "sheet HTTP " + reply.status);
                all = false;
            }
        }
        return all;
    }

    /** True when finished with this save; false to try again later. */
    private boolean send(SaveQueue queue, SaveQueue.Save save)
            throws IOException, JSONException, Api.SignedOut {
        JSONObject body = new JSONObject()
                .put("clientSaveId", save.clientSaveId)
                .put("text", save.text)
                .put("subject", save.subject);
        Api.Reply reply = Api.call(getApplicationContext(), "/api/phone/save", body);
        if (reply.ok()) {
            queue.markSent(save.clientSaveId, reply.body.optString("id"), reply.body.optBoolean("already"));
            // A new Reddit post: its comments are saved from the phone (spec 3, capture route 2).
            if (!reply.body.optBoolean("already")) {
                RedditWorker.start(getApplicationContext(), reply.body.optString("id"), reply.body.optString("redditUrl"));
            }
            MainActivity.saveArrived();
            return true;
        }
        if (reply.body.optBoolean("drop")) {
            queue.markDone(save.clientSaveId);
            return true;
        }
        queue.markFailed(save.clientSaveId, "HTTP " + reply.status);
        return false;
    }

    private boolean undo(SaveQueue queue, SaveQueue.Save save)
            throws IOException, JSONException, Api.SignedOut {
        JSONObject body = new JSONObject().put("clientSaveId", save.clientSaveId);
        Api.Reply reply = Api.call(getApplicationContext(), "/api/phone/undo", body);
        if (reply.ok()) {
            queue.markDone(save.clientSaveId);
            MainActivity.saveArrived();
            return true;
        }
        queue.markFailed(save.clientSaveId, "HTTP " + reply.status);
        return false;
    }
}

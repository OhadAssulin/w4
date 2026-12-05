// Reply, typed into a W4 notification. W4 running: the UI sends it right away.
// Not running (Android stopped it): the reply waits on this phone, and the
// notification says so; tapping it opens W4, which sends it.
package ai.w4.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.RemoteInput;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;

public class ReplyReceiver extends BroadcastReceiver {

    private static final String PREFS = "w4.notify";
    private static final String QUEUE = "queuedReplies";

    @Override
    public void onReceive(Context context, Intent intent) {
        Bundle results = RemoteInput.getResultsFromIntent(intent);
        String roomId = intent.getStringExtra(NotifyPlugin.EXTRA_ROOM);
        CharSequence text = results == null ? null : results.getCharSequence(NotifyPlugin.REPLY_KEY);
        if (roomId == null || text == null || text.toString().trim().isEmpty()) return;
        if (NotifyPlugin.replied(roomId, text.toString())) return;
        queue(context, roomId, text.toString());
        showWaiting(context, roomId);
    }

    private static void queue(Context context, String roomId, String text) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray list;
        try {
            list = new JSONArray(prefs.getString(QUEUE, "[]"));
        } catch (JSONException e) {
            list = new JSONArray();
        }
        list.put(new JSONArray().put(roomId).put(text));
        prefs.edit().putString(QUEUE, list.toString()).apply();
    }

    /** Replies typed while W4 wasn't running, oldest first (and forgotten here). */
    static List<String[]> takeQueued(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        List<String[]> out = new ArrayList<>();
        try {
            JSONArray list = new JSONArray(prefs.getString(QUEUE, "[]"));
            for (int i = 0; i < list.length(); i++) out.add(new String[] { list.getJSONArray(i).getString(0), list.getJSONArray(i).getString(1) });
        } catch (JSONException e) {
            // A broken queue: nothing to send.
        }
        prefs.edit().remove(QUEUE).apply();
        return out;
    }

    @SuppressWarnings("MissingPermission")
    private static void showWaiting(Context context, String roomId) {
        NotifyPlugin.createChannel(context);
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        if (!manager.areNotificationsEnabled()) return;
        manager.notify(
            roomId,
            1,
            new NotificationCompat.Builder(context, NotifyPlugin.CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_w4)
                .setContentTitle("Your reply is ready to send")
                .setContentText("Open W4 to send it.")
                .setContentIntent(NotifyPlugin.openIntent(context, roomId))
                .setAutoCancel(true)
                .setSilent(true)
                .build()
        );
    }
}

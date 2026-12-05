// Notifications on Android while W4 is running (in the foreground, or while
// Android keeps it going in the background): a conversation-style notification
// per conversation, Reply from the notification, the unread count on the app
// icon, and a tap opens the conversation. The same contract as the desktop's and
// the iPhone's (window.w4.notify / setBadge / onNotificationClick / onNotificationReply).
// Notifications while W4 isn't running need Firebase Cloud Messaging and a push
// gateway, which this doesn't do.
package ai.w4.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.app.RemoteInput;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@CapacitorPlugin(name = "W4Notify", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class NotifyPlugin extends Plugin {

    static final String CHANNEL = "w4.messages";
    static final String EXTRA_ROOM = "ai.w4.app.ROOM";
    static final String REPLY_KEY = "w4.reply";
    static final String OPEN_ACTION = "ai.w4.app.OPEN_CONVERSATION";
    private static final int ID = 1;
    private static final int KEEP_LINES = 6;

    /** The running plugin, for replies typed into a notification (ReplyReceiver). */
    private static NotifyPlugin running;

    private static final class Line {

        final String from;
        final String text;
        final long at;

        Line(String from, String text, long at) {
            this.from = from;
            this.text = text;
            this.at = at;
        }
    }

    /** What each conversation's notification shows: its latest messages, and how it was posted. */
    private final Map<String, List<Line>> lines = new HashMap<>();
    private final Map<String, String> conversations = new HashMap<>();
    private final Map<String, Boolean> replyable = new HashMap<>();
    private int badge = 0;

    @Override
    public void load() {
        running = this;
        createChannel(getContext());
        opened(getActivity().getIntent());
        for (String[] reply : ReplyReceiver.takeQueued(getContext())) deliverReply(reply[0], reply[1]);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        opened(intent);
    }

    @Override
    protected void handleOnDestroy() {
        if (running == this) running = null;
        super.handleOnDestroy();
    }

    /** A tap on a notification (W4 running, or started by it). */
    private void opened(Intent intent) {
        if (intent == null || !OPEN_ACTION.equals(intent.getAction())) return;
        String roomId = intent.getStringExtra(EXTRA_ROOM);
        intent.setAction(null);
        if (roomId == null) return;
        JSObject data = new JSObject();
        data.put("roomId", roomId);
        notifyListeners("open", data, true);
    }

    static void createChannel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Messages", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Messages, approval requests and calls from your conversations");
        channel.setShowBadge(true);
        context.getSystemService(NotificationManager.class).createNotificationChannel(channel);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) answer(call);
        else requestPermissionForAlias("notifications", call, "permissionAnswered");
    }

    /** Whether notifications are allowed, without asking (test builds never ask). */
    @PluginMethod
    public void checkPermission(PluginCall call) {
        answer(call);
    }

    @PermissionCallback
    private void permissionAnswered(PluginCall call) {
        answer(call);
    }

    private void answer(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(result);
    }

    @PluginMethod
    public void show(PluginCall call) {
        String roomId = call.getString("roomId");
        String title = call.getString("title");
        if (roomId == null || title == null) {
            call.reject("roomId and title are required");
            return;
        }
        List<Line> list = lines.computeIfAbsent(roomId, (k) -> new ArrayList<>());
        list.add(new Line(title, call.getString("body", ""), System.currentTimeMillis()));
        while (list.size() > KEEP_LINES) list.remove(0);
        String subtitle = call.getString("subtitle");
        if (subtitle != null && !subtitle.isEmpty()) conversations.put(roomId, subtitle);
        replyable.put(roomId, Boolean.TRUE.equals(call.getBoolean("replyable", false)));
        post(roomId, Boolean.TRUE.equals(call.getBoolean("silent", false)));
        call.resolve();
    }

    @SuppressWarnings("MissingPermission")
    private void post(String roomId, boolean silent) {
        Context context = getContext();
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        if (!manager.areNotificationsEnabled()) return;
        NotificationCompat.MessagingStyle style = new NotificationCompat.MessagingStyle(new Person.Builder().setName("You").build());
        String conversation = conversations.get(roomId);
        if (conversation != null) {
            style.setConversationTitle(conversation);
            style.setGroupConversation(true);
        }
        List<Line> shown = lines.getOrDefault(roomId, new ArrayList<>());
        for (Line line : shown) {
            Person from = line.from == null ? null : new Person.Builder().setName(line.from).build();
            style.addMessage(line.text, line.at, from);
        }
        // The latest message as plain title and text too (watches, older Androids, accessibility).
        Line last = shown.isEmpty() ? null : shown.get(shown.size() - 1);
        NotificationCompat.Builder b = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_w4)
            .setContentTitle(conversation != null ? conversation : last != null && last.from != null ? last.from : "W4")
            .setContentText(last == null ? "" : last.text)
            .setStyle(style)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(openIntent(context, roomId))
            .setAutoCancel(true)
            .setOnlyAlertOnce(false)
            .setSilent(silent)
            .setNumber(badge);
        if (Boolean.TRUE.equals(replyable.get(roomId)) && !roomId.isEmpty()) b.addAction(replyAction(context, roomId));
        manager.notify(roomId, ID, b.build());
    }

    static PendingIntent openIntent(Context context, String roomId) {
        Intent open = new Intent(context, MainActivity.class).setAction(OPEN_ACTION).putExtra(EXTRA_ROOM, roomId);
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, roomId.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static NotificationCompat.Action replyAction(Context context, String roomId) {
        Intent reply = new Intent(context, ReplyReceiver.class).putExtra(EXTRA_ROOM, roomId);
        // Mutable: the system writes the typed text into it.
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        PendingIntent pending = PendingIntent.getBroadcast(context, roomId.hashCode(), reply, flags);
        RemoteInput input = new RemoteInput.Builder(REPLY_KEY).setLabel("Message").build();
        return new NotificationCompat.Action.Builder(R.drawable.ic_stat_w4, "Reply", pending)
            .addRemoteInput(input)
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
            .setShowsUserInterface(false)
            .setAllowGeneratedReplies(true)
            .build();
    }

    /** Takes a conversation's notification off the screen (it was opened). */
    @PluginMethod
    public void clear(PluginCall call) {
        String roomId = call.getString("roomId");
        if (roomId == null) {
            call.reject("roomId is required");
            return;
        }
        lines.remove(roomId);
        NotificationManagerCompat.from(getContext()).cancel(roomId, ID);
        call.resolve();
    }

    /** Launchers show it with the notifications' dot (or count, where they support it). */
    @PluginMethod
    public void setBadge(PluginCall call) {
        badge = Math.max(0, call.getInt("count", 0));
        call.resolve();
    }

    /** A reply typed into a notification: to the UI, which sends it; the notification shows it was sent. */
    private void deliverReply(String roomId, String text) {
        JSObject data = new JSObject();
        data.put("roomId", roomId);
        data.put("text", text);
        notifyListeners("reply", data, true);
        lines.computeIfAbsent(roomId, (k) -> new ArrayList<>()).add(new Line(null, text, System.currentTimeMillis()));
        post(roomId, true);
    }

    /** From ReplyReceiver: true if W4 is running and took it. */
    static boolean replied(String roomId, String text) {
        NotifyPlugin plugin = running;
        if (plugin == null || plugin.getActivity() == null) return false;
        plugin.getActivity().runOnUiThread(() -> plugin.deliverReply(roomId, text));
        return true;
    }
}

// W4 Passwords in website tabs on Android: injects W4's page script
// (public/autofill.js, from src/autofill-page.ts) into every frame of every
// page at document start, and relays between it and the W4 UI. Android has no
// isolated world, so the page could see the "w4autofill" object: what it says
// is only a hint, and each frame's origin comes from Android, never from the
// message. W4 answers only the frame that spoke.
package ai.w4.app;

import android.content.Context;
import android.net.Uri;
import android.util.Log;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.json.JSONObject;

final class WebAutofill {
    interface Emit {
        void emit(JSObject data);
    }

    private static final Set<String> ANY = Collections.singleton("*");
    private final Emit emit;
    private final String script;
    /** Each page's frames that spoke (frame id → the way back to it). */
    private final Map<Integer, Map<String, JavaScriptReplyProxy>> frames = new HashMap<>();

    WebAutofill(Context context, Emit emit) {
        this.emit = emit;
        this.script = read(context);
    }

    private static String read(Context context) {
        try (InputStream in = context.getAssets().open("public/autofill.js")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toString(StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            Log.w("W4Autofill", "no autofill script: " + e.getMessage());
            return null;
        }
    }

    /** Before the view loads anything: the script in every frame, and its listener. */
    void install(WebView view, int id) {
        if (script == null
                || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
                || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(view, "w4autofill", ANY, (v, message, sourceOrigin, isMainFrame, reply) -> {
            try {
                String data = message.getData();
                if (data == null || data.length() > 20_000) return;
                JSONObject body = new JSONObject(data);
                String frame = body.getString("frame");
                frames.computeIfAbsent(id, k -> new HashMap<>()).put(frame, reply);
                JSObject ev = new JSObject();
                ev.put("id", id);
                ev.put("frame", frame);
                ev.put("origin", origin(sourceOrigin));
                ev.put("main", isMainFrame);
                ev.put("kind", body.getString("kind"));
                ev.put("payload", body.opt("payload"));
                emit.emit(ev);
            } catch (Exception e) {
                Log.w("W4Autofill", "dropped a message: " + e.getMessage());
            }
        });
        WebViewCompat.addDocumentStartJavaScript(view, script, ANY);
    }

    private static String origin(Uri uri) {
        String s = uri.toString();
        return s.endsWith("/") ? s.substring(0, s.length() - 1) : s;
    }

    /** W4 → one frame: {kind, payload} as the page script reads it. */
    boolean send(int id, String frame, String kind, Object payload) {
        Map<String, JavaScriptReplyProxy> of = frames.get(id);
        JavaScriptReplyProxy reply = of == null ? null : of.get(frame);
        if (reply == null) return false;
        try {
            JSONObject msg = new JSONObject();
            msg.put("kind", kind);
            msg.put("payload", payload == null ? JSONObject.NULL : payload);
            reply.postMessage(msg.toString());
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    void forget(int id) {
        frames.remove(id);
    }
}

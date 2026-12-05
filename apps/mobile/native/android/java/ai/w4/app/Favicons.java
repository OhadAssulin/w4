// A website's icon for W4's sidebar, handed to the UI as a data: URL (its CSP
// blocks remote images): the one WebView reports, or the page's <link rel=icon>
// (else /favicon.ico) fetched off the main thread, like the iPhone does.
package ai.w4.app;

import android.graphics.Bitmap;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.webkit.WebView;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

final class Favicons {

    private static final int MAX_BYTES = 64_000;
    private static final String FIND_ICON = "(document.querySelector(\"link[rel~='icon']\") || {}).href || (location.origin + '/favicon.ico')";
    private static final ExecutorService POOL = Executors.newSingleThreadExecutor();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private Favicons() {}

    static String fromBitmap(Bitmap icon) {
        if (icon == null) return null;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        icon.compress(Bitmap.CompressFormat.PNG, 100, out);
        if (out.size() > MAX_BYTES) return null;
        return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    /** Calls `done` on the main thread, only if the page has an icon worth showing. */
    static void fetch(WebView view, Consumer<String> done) {
        view.evaluateJavascript(FIND_ICON, (json) -> {
            if (json == null || json.length() < 3 || !json.startsWith("\"")) return;
            String href = json.substring(1, json.length() - 1).replace("\\/", "/");
            if (!href.startsWith("http")) return;
            POOL.execute(() -> {
                String dataUrl = download(href);
                if (dataUrl != null) MAIN.post(() -> done.accept(dataUrl));
            });
        });
    }

    private static String download(String href) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(href).openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setInstanceFollowRedirects(true);
            String type = conn.getContentType();
            if (conn.getResponseCode() != 200 || type == null || !type.startsWith("image/")) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            try (InputStream in = conn.getInputStream()) {
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    if (out.size() > MAX_BYTES) return null;
                }
            }
            String mime = type.split(";")[0].trim();
            return "data:" + mime + ";base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}

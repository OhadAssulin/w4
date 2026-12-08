// Old Web tabs on Android: real WebViews drawn where the W4 UI reports (like
// Electron's WebContentsView on desktop and WKWebView on iPhone). Cookies and
// storage persist, so logins survive restarts; each profile has its own
// (WebView profiles, on system WebViews that support them).
// Room layouts' website areas are pages here too (ids from AREA_BASE up): placed
// one by one, and locked for people who follow the editors (no link clicks,
// form posts or new windows; what was refused is reported as "blocked").
package ai.w4.app;

import android.annotation.SuppressLint;
import android.graphics.Bitmap;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@CapacitorPlugin(name = "WebTabs")
public class WebTabsPlugin extends Plugin {

    /** Schemes a tab loads itself; mailto:, tel: and the like go to the app for them. */
    private static final List<String> WEB = Arrays.asList("http", "https", "about", "blob", "data");
    private static final List<String> HANDED_OFF = Arrays.asList("mailto", "tel", "sms", "geo");
    private static final String DEFAULT_PROFILE = "Default";
    /** Room layouts' website areas; below it, Old Web's tabs. */
    private static final int AREA_BASE = 1_000_000;
    private final Set<Integer> locked = new HashSet<>();

    private final Map<Integer, WebView> tabs = new HashMap<>();
    /** Each tab's profile and last address (to bring a tab back if its page crashes). */
    private final Map<Integer, String> profiles = new HashMap<>();
    private final Set<Integer> loading = new HashSet<>();
    private final Set<String> usedProfiles = new HashSet<>();
    private final Handler main = new Handler(Looper.getMainLooper());

    /** W4 Passwords in the pages (WebAutofill.java). */
    private WebAutofill autofill;

    @Override
    public void load() {
        autofill = new WebAutofill(getContext(), data -> notifyListeners("autofill", data));
    }

    private ViewGroup host() {
        return (ViewGroup) bridge.getWebView().getParent();
    }

    private float density() {
        return getActivity().getResources().getDisplayMetrics().density;
    }

    /** Personal uses the default profile, so logins from before profiles stay where they were. */
    static String profileName(String profile) {
        if (profile == null || profile.isEmpty() || profile.equals("personal")) return DEFAULT_PROFILE;
        return "w4-" + profile.replaceAll("[^A-Za-z0-9_-]", "_");
    }

    private void useProfile(WebView view, String profile) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) return;
        String name = profileName(profile);
        ProfileStore.getInstance().getOrCreateProfile(name);
        WebViewCompat.setProfile(view, name);
        usedProfiles.add(name);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView create(int id, String profile) {
        WebView view = new WebView(getActivity());
        // Before anything else touches the view (the WebView profile rules).
        useProfile(view, profile);
        WebSettings s = view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        view.setWebViewClient(new TabClient(id));
        view.setWebChromeClient(new TabChrome(id));
        autofill.install(view, id);
        // Downloads go to the system (the browser downloads them).
        view.setDownloadListener((url, agent, disposition, mime, length) -> Outside.open(getActivity(), url));
        view.setVisibility(View.GONE);
        host().addView(view, new ViewGroup.LayoutParams(1, 1));
        tabs.put(id, view);
        profiles.put(id, profile);
        return view;
    }

    private void update(int id, WebView view, Boolean isLoading) {
        if (isLoading != null) {
            if (isLoading) loading.add(id);
            else loading.remove(id);
        }
        JSObject data = new JSObject();
        data.put("id", id);
        data.put("url", view.getUrl() == null ? "" : view.getUrl());
        data.put("title", view.getTitle() == null ? "" : view.getTitle());
        data.put("loading", loading.contains(id));
        data.put("canGoBack", view.canGoBack());
        data.put("canGoForward", view.canGoForward());
        notifyListeners("update", data);
    }

    private void favicon(int id, String dataUrl) {
        JSObject data = new JSObject();
        data.put("id", id);
        data.put("favicon", dataUrl);
        notifyListeners("update", data);
    }

    private void remove(int id) {
        WebView view = tabs.remove(id);
        loading.remove(id);
        autofill.forget(id);
        if (view == null) return;
        host().removeView(view);
        view.destroy();
    }

    @PluginMethod
    public void open(PluginCall call) {
        Integer id = call.getInt("id");
        String url = call.getString("url");
        if (id == null || url == null) {
            call.reject("id and url are required");
            return;
        }
        String profile = call.getString("profile", "personal");
        boolean lock = Boolean.TRUE.equals(call.getBoolean("locked", false));
        getActivity().runOnUiThread(() -> {
            if (lock) locked.add(id);
            else locked.remove(id);
            WebView view = tabs.get(id);
            if (view == null) view = create(id, profile);
            view.loadUrl(url);
            call.resolve();
        });
    }

    /** W4 → the frame of a page that spoke (W4 Passwords): "fill", or "popup" (the fill bar opened or closed). */
    @PluginMethod
    public void autofill(PluginCall call) {
        Integer id = call.getInt("id");
        String frame = call.getString("frame");
        String kind = call.getString("kind");
        if (id == null || frame == null || kind == null) {
            call.reject("id, frame and kind are required");
            return;
        }
        Object payload = call.getData().opt("payload");
        main.post(() -> {
            JSObject r = new JSObject();
            r.put("sent", autofill.send(id, frame, kind, payload));
            call.resolve(r);
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        Integer id = call.getInt("id");
        if (id == null) {
            call.reject("id is required");
            return;
        }
        getActivity().runOnUiThread(() -> {
            remove(id);
            profiles.remove(id);
            locked.remove(id);
            call.resolve();
        });
    }

    /** Shows one tab in the rectangle the UI reports (CSS px, which are dp here); hides the rest. */
    @PluginMethod
    public void show(PluginCall call) {
        Integer id = call.getInt("id");
        if (id == null) {
            call.reject("id is required");
            return;
        }
        double x = call.getDouble("x", 0.0), y = call.getDouble("y", 0.0);
        double width = call.getDouble("width", 0.0), height = call.getDouble("height", 0.0);
        getActivity().runOnUiThread(() -> {
            float d = density();
            WebView main = bridge.getWebView();
            for (Map.Entry<Integer, WebView> e : tabs.entrySet()) {
                WebView view = e.getValue();
                // Old Web's tabs only: a room layout's website areas are placed on their own.
                if (e.getKey() >= AREA_BASE && e.getKey().intValue() != id) continue;
                if (e.getKey().intValue() != id) {
                    view.setVisibility(View.GONE);
                    continue;
                }
                ViewGroup.LayoutParams lp = view.getLayoutParams();
                lp.width = Math.max(1, (int) Math.round(width * d));
                lp.height = Math.max(1, (int) Math.round(height * d));
                view.setLayoutParams(lp);
                view.setX(main.getX() + (float) (x * d));
                view.setY(main.getY() + (float) (y * d));
                view.setVisibility(View.VISIBLE);
                view.bringToFront();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void hide(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            for (Map.Entry<Integer, WebView> e : tabs.entrySet()) if (e.getKey() < AREA_BASE) e.getValue().setVisibility(View.GONE);
            call.resolve();
        });
    }

    /** One page, shown in a rectangle (CSS px, dp here) or hidden, without touching the others. */
    @PluginMethod
    public void place(PluginCall call) {
        Integer id = call.getInt("id");
        if (id == null) {
            call.reject("id is required");
            return;
        }
        double x = call.getDouble("x", 0.0), y = call.getDouble("y", 0.0);
        double width = call.getDouble("width", 0.0), height = call.getDouble("height", 0.0);
        boolean visible = !Boolean.FALSE.equals(call.getBoolean("visible", true));
        getActivity().runOnUiThread(() -> {
            WebView view = tabs.get(id);
            if (view != null) {
                if (visible) {
                    float d = density();
                    WebView main = bridge.getWebView();
                    ViewGroup.LayoutParams lp = view.getLayoutParams();
                    lp.width = Math.max(1, (int) Math.round(width * d));
                    lp.height = Math.max(1, (int) Math.round(height * d));
                    view.setLayoutParams(lp);
                    view.setX(main.getX() + (float) (x * d));
                    view.setY(main.getY() + (float) (y * d));
                    view.setVisibility(View.VISIBLE);
                    view.bringToFront();
                } else {
                    view.setVisibility(View.GONE);
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setLocked(PluginCall call) {
        Integer id = call.getInt("id");
        if (id == null) {
            call.reject("id is required");
            return;
        }
        boolean lock = Boolean.TRUE.equals(call.getBoolean("locked", false));
        getActivity().runOnUiThread(() -> {
            if (lock) locked.add(id);
            else locked.remove(id);
            call.resolve();
        });
    }

    private void blocked(int id, String url) {
        JSObject data = new JSObject();
        data.put("id", id);
        data.put("url", url);
        notifyListeners("blocked", data);
    }

    @PluginMethod
    public void load(PluginCall call) {
        Integer id = call.getInt("id");
        String url = call.getString("url");
        if (id == null || url == null) {
            call.reject("id and url are required");
            return;
        }
        getActivity().runOnUiThread(() -> {
            WebView view = tabs.get(id);
            if (view != null) view.loadUrl(url);
            call.resolve();
        });
    }

    @PluginMethod
    public void command(PluginCall call) {
        Integer id = call.getInt("id");
        String command = call.getString("command");
        if (id == null || command == null) {
            call.reject("id and command are required");
            return;
        }
        getActivity().runOnUiThread(() -> {
            WebView view = tabs.get(id);
            boolean following = locked.contains(id);
            if (view != null) {
                switch (command) {
                    case "back":
                        if (view.canGoBack() && !following) view.goBack();
                        break;
                    case "forward":
                        if (view.canGoForward() && !following) view.goForward();
                        break;
                    case "reload":
                        view.reload();
                        break;
                    case "stop":
                        view.stopLoading();
                        break;
                    default:
                        break;
                }
            }
            call.resolve();
        });
    }

    /** Website logins are written to disk now, not whenever WebView gets to it. */
    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
            CookieManager.getInstance().flush();
            return;
        }
        for (String name : usedProfiles) ProfileStore.getInstance().getOrCreateProfile(name).getCookieManager().flush();
    }

    @Override
    protected void handleOnDestroy() {
        for (Integer id : tabs.keySet().toArray(new Integer[0])) remove(id);
        super.handleOnDestroy();
    }

    private class TabClient extends WebViewClient {

        private final int id;

        TabClient(int id) {
            this.id = id;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String scheme = request.getUrl().getScheme() == null ? "" : request.getUrl().getScheme().toLowerCase();
            // A followed page moves only when W4 loads it (the editors' page), not from inside.
            // (W4's own loads don't come through here; server redirects are allowed.)
            if (locked.contains(id) && request.isForMainFrame() && !request.isRedirect()) {
                blocked(id, request.getUrl().toString());
                return true;
            }
            if (WEB.contains(scheme)) return false;
            if (HANDED_OFF.contains(scheme) && request.hasGesture()) Outside.open(getActivity(), request.getUrl().toString());
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap icon) {
            update(id, view, true);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            update(id, view, false);
            Favicons.fetch(view, (dataUrl) -> favicon(id, dataUrl));
        }

        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
            update(id, view, null);
        }

        /** The page's renderer went away: open the tab again where it was, instead of taking W4 down with it. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            String url = view.getUrl();
            String profile = profiles.get(id);
            boolean shown = view.getVisibility() == View.VISIBLE;
            ViewGroup.LayoutParams lp = view.getLayoutParams();
            float x = view.getX(), y = view.getY();
            remove(id);
            WebView again = create(id, profile);
            again.setLayoutParams(lp);
            again.setX(x);
            again.setY(y);
            again.setVisibility(shown ? View.VISIBLE : View.GONE);
            if (url != null) again.loadUrl(url);
            return true;
        }
    }

    private class TabChrome extends WebChromeClient {

        private final int id;

        TabChrome(int id) {
            this.id = id;
        }

        @Override
        public void onReceivedTitle(WebView view, String title) {
            update(id, view, null);
        }

        @Override
        public void onProgressChanged(WebView view, int progress) {
            if (progress == 100 && loading.contains(id)) update(id, view, false);
        }

        @Override
        public void onReceivedIcon(WebView view, Bitmap icon) {
            String dataUrl = Favicons.fromBitmap(icon);
            if (dataUrl != null) favicon(id, dataUrl);
        }

        /** A link that opens a new window becomes a new W4 tab (its address, caught on the first load). */
        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
            if (locked.contains(id)) {
                // Where it wanted to go isn't known yet: the hit link, if any.
                WebView.HitTestResult hit = view.getHitTestResult();
                if (hit.getExtra() != null) blocked(id, hit.getExtra());
                return false;
            }
            WebView probe = new WebView(getActivity());
            useProfile(probe, profiles.get(id));
            final boolean[] taken = { false };
            probe.setWebViewClient(new WebViewClient() {
                private boolean take(WebView w, String url) {
                    if (taken[0] || url == null || url.isEmpty() || url.equals("about:blank")) return true;
                    taken[0] = true;
                    JSObject data = new JSObject();
                    data.put("id", id);
                    data.put("url", url);
                    notifyListeners("newWindow", data);
                    main.post(w::destroy);
                    return true;
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) {
                    return take(w, request.getUrl().toString());
                }

                @Override
                public void onPageStarted(WebView w, String url, Bitmap icon) {
                    if (!taken[0] && url != null && !url.equals("about:blank")) {
                        w.stopLoading();
                        take(w, url);
                    }
                }
            });
            // A window that never loads anything doesn't linger.
            main.postDelayed(() -> {
                if (!taken[0]) probe.destroy();
            }, 15_000);
            WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
            transport.setWebView(probe);
            resultMsg.sendToTarget();
            return true;
        }
    }
}

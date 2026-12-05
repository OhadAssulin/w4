// The status and navigation bars in W4's theme (Settings → Appearance): the strip
// behind them, where Android pads the page for its bars (WebView before 140), and
// dark or light icons to match. Kept through rotation and dark-mode changes.
package ai.w4.app;

import android.content.res.Configuration;
import android.graphics.Color;
import android.view.Window;
import androidx.core.graphics.ColorUtils;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "W4Window")
public class WindowColorsPlugin extends Plugin {

    private Integer color = null;

    @PluginMethod
    public void setColors(PluginCall call) {
        try {
            color = Color.parseColor(call.getString("background", ""));
        } catch (IllegalArgumentException e) {
            call.reject("background must be a #rrggbb colour");
            return;
        }
        getActivity().runOnUiThread(() -> {
            apply();
            call.resolve();
        });
    }

    private void apply() {
        if (color == null || getActivity() == null) return;
        Window window = getActivity().getWindow();
        window.getDecorView().setBackgroundColor(color);
        boolean light = ColorUtils.calculateLuminance(color) > 0.5;
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
        bars.setAppearanceLightStatusBars(light);
        bars.setAppearanceLightNavigationBars(light);
    }

    /** After the system bars plugin resets them to the app theme's colours. */
    @Override
    protected void handleOnConfigurationChanged(Configuration config) {
        super.handleOnConfigurationChanged(config);
        bridge.getWebView().post(this::apply);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        bridge.getWebView().post(this::apply);
    }
}

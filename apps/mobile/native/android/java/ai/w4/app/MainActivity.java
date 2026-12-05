// W4 for Android: the shared W4 UI in Capacitor's web view, plus W4's own native
// plugins (websites as real WebViews, notifications, the bars in W4's theme). Registered before the
// bridge starts, like Web4ViewController does on iPhone.
package ai.w4.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WebTabsPlugin.class);
        registerPlugin(NotifyPlugin.class);
        registerPlugin(WindowColorsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}

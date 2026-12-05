// Hands an address to the app that handles it (the browser, mail, the dialer).
package ai.w4.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;

final class Outside {

    private Outside() {}

    static void open(Activity activity, String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            activity.startActivity(intent);
        } catch (ActivityNotFoundException | SecurityException e) {
            // Nothing on this phone handles it.
        }
    }
}

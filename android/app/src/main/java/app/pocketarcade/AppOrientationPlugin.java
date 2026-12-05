package app.pocketarcade;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AppOrientation")
public class AppOrientationPlugin extends Plugin {
    @PluginMethod
    public void setLandscape(PluginCall call) {
        Boolean landscape = call.getBoolean("landscape");
        if (landscape == null) {
            call.reject("landscape is required");
            return;
        }

        Activity activity = getActivity();
        int orientation = landscape
                ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
        activity.runOnUiThread(() -> {
            if (activity.getRequestedOrientation() != orientation) {
                activity.setRequestedOrientation(orientation);
            }
            call.resolve();
        });
    }
}

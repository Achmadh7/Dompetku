package id.dompetku.dompetku;

import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(FileExportPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Prevent screenshots and sensitive financial data exposure in Recents thumbnails.
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        );

        // Mitigate tapjacking / overlay attacks by ignoring touches when obscured.
        View decorView = getWindow().getDecorView();
        if (decorView != null) {
            decorView.setFilterTouchesWhenObscured(true);
        }

        // Disable WebView remote debugging in release builds.
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
    }

    @Override
    public void onResume() {
        super.onResume();
        if (bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().setFilterTouchesWhenObscured(true);
        }
    }
}

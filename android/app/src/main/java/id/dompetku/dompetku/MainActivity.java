package id.dompetku.dompetku;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final int MAX_SHARED_TEXT_LENGTH = 2000;
    private String pendingSharedText = null;
    private boolean webAppLoaded = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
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

        if (bridge != null) {
            bridge.addWebViewListener(new WebViewListener() {
                @Override
                public void onPageLoaded(WebView webView) {
                    webAppLoaded = true;
                    dispatchPendingSharedText();
                }
            });
        }

        extractSharedText(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        extractSharedText(intent);
        dispatchPendingSharedText();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().setFilterTouchesWhenObscured(true);
        }
        dispatchPendingSharedText();
    }

    private void extractSharedText(Intent intent) {
        if (intent == null) {
            return;
        }
        String action = intent.getAction();
        String type = intent.getType();
        if (Intent.ACTION_SEND.equals(action) && type != null && type.startsWith("text/plain")) {
            String text = intent.getStringExtra(Intent.EXTRA_TEXT);
            if (text != null) {
                String trimmed = text.trim();
                if (!trimmed.isEmpty()) {
                    pendingSharedText = trimmed.length() > MAX_SHARED_TEXT_LENGTH
                        ? trimmed.substring(0, MAX_SHARED_TEXT_LENGTH)
                        : trimmed;
                }
            }
        }
    }

    private void dispatchPendingSharedText() {
        if (pendingSharedText == null || !webAppLoaded || bridge == null || bridge.getWebView() == null) {
            return;
        }
        final WebView webView = bridge.getWebView();
        final String url = webView.getUrl();
        if (url == null || url.isEmpty() || "about:blank".equals(url)) {
            return;
        }
        final String payload = pendingSharedText;
        pendingSharedText = null;
        final String quoted = JSONObject.quote(payload);
        final String js =
            "window.__DOMPETKU_PENDING_SHARED_TEXT__ = " + quoted + ";" +
            "window.dispatchEvent(new CustomEvent('dompetku:shared-text', { detail: { text: " + quoted + " } }));";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }
}

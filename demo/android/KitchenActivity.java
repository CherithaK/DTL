package in.hearth.kitchen;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.webkit.*;
import android.widget.*;
import java.net.URI;

public final class KitchenActivity extends Activity {
    private WebView kitchen;
    private String server;
    private PermissionRequest microphone;
    private final int cream = Color.rgb(253, 247, 238);
    private final int ink = Color.rgb(61, 44, 34);

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(ink);
        getWindow().setNavigationBarColor(ink);
        server = getPreferences(MODE_PRIVATE).getString("server", "");
        if (server.isEmpty()) connect(""); else openKitchen();
    }

    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

    private TextView label(String text, int size) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextColor(ink);
        view.setTextSize(size);
        return view;
    }

    private void closeKitchen() {
        if (microphone != null) { microphone.deny(); microphone = null; }
        if (kitchen != null) {
            android.view.ViewGroup parent = (android.view.ViewGroup) kitchen.getParent();
            if (parent != null) parent.removeView(kitchen);
            kitchen.stopLoading();
            kitchen.destroy();
            kitchen = null;
        }
    }

    private void connect(String message) {
        closeKitchen();
        LinearLayout sheet = new LinearLayout(this);
        sheet.setOrientation(LinearLayout.VERTICAL);
        sheet.setGravity(Gravity.CENTER_VERTICAL);
        sheet.setBackgroundColor(cream);
        sheet.setPadding(dp(28), dp(20), dp(28), dp(28));
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.addView(sheet);
        setContentView(scroll);
        ImageView icon = new ImageView(this);
        icon.setImageResource(getApplicationInfo().icon);
        sheet.addView(icon, dp(72), dp(72));
        sheet.addView(label("Hearth", 36));
        TextView intro = label("Connect to your kitchen", 23);
        intro.setPadding(0, dp(20), 0, dp(8));
        sheet.addView(intro);
        sheet.addView(label("Start Hearth on the demo laptop. On the same Wi-Fi, enter the phone address shown in its window. You can also use an HTTPS address.", 16));
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint("http://192.168.1.10:4180");
        input.setContentDescription("Kitchen website address");
        input.setText(server);
        sheet.addView(input);
        TextView status = label(message, 15);
        sheet.addView(status);
        Button enter = new Button(this);
        enter.setText("Open kitchen");
        enter.setAllCaps(false);
        sheet.addView(enter);
        enter.setOnClickListener(v -> {
            try {
                String value = input.getText().toString().trim();
                if (!value.contains("://")) value = "http://" + value;
                URI uri = new URI(value);
                String host = uri.getHost();
                boolean tls = "https".equalsIgnoreCase(uri.getScheme());
                boolean local = host != null && (host.equals("localhost") || host.equals("127.0.0.1")
                    || host.matches("(10\\.|192\\.168\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.)[0-9.]+"));
                if (host == null || uri.getUserInfo() != null || uri.getPort() > 65535 ||
                    !(tls || ("http".equalsIgnoreCase(uri.getScheme()) && local)) ||
                    (uri.getPath() != null && !uri.getPath().isEmpty() && !uri.getPath().equals("/")) ||
                    uri.getQuery() != null || uri.getFragment() != null) throw new IllegalArgumentException();
                server = new URI(tls ? "https" : "http", null, host, uri.getPort(), null, null, null).toASCIIString();
                getPreferences(MODE_PRIVATE).edit().putString("server", server).apply();
                openKitchen();
            } catch (Exception e) { status.setText("Enter the full HTTPS address or a private Wi-Fi address with its port."); }
        });
    }

    private boolean sameKitchen(Uri uri) {
        Uri base = Uri.parse(server);
        return base.getScheme().equalsIgnoreCase(uri.getScheme()) && base.getHost().equalsIgnoreCase(uri.getHost())
            && port(base) == port(uri) && uri.getUserInfo() == null;
    }

    private int port(Uri u) { return u.getPort() >= 0 ? u.getPort() : ("https".equalsIgnoreCase(u.getScheme()) ? 443 : 80); }

    private void openKitchen() {
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackgroundColor(cream);
        TextView connection = label("Kitchen connection  ›", 14);
        connection.setGravity(Gravity.CENTER_VERTICAL | Gravity.END);
        connection.setPadding(dp(12), 0, dp(16), 0);
        connection.setOnClickListener(v -> connect(""));
        page.addView(connection, -1, dp(44));
        kitchen = new WebView(this);
        WebView web = kitchen;
        page.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(page);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
                return !sameKitchen(r.getUrl());
            }
            @Override public void onReceivedError(WebView w, WebResourceRequest r, WebResourceError error) {
                if (r.isForMainFrame()) w.post(() -> { if (kitchen == w) connect("Could not reach the kitchen. Check the address and Wi-Fi, then try again."); });
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                boolean audio = java.util.Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
                if (!audio || !sameKitchen(request.getOrigin()) || kitchen != web) { request.deny(); return; }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                } else if (microphone == null) {
                    microphone = request;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1);
                } else request.deny();
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (microphone == request) microphone = null;
            }
        });
        web.loadUrl(server + "/");
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] grants) {
        super.onRequestPermissionsResult(code, perms, grants);
        if (code == 1 && microphone != null) {
            if (grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED && sameKitchen(microphone.getOrigin()))
                microphone.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else microphone.deny();
            microphone = null;
        }
    }

    @Override public void onBackPressed() {
        if (kitchen != null && kitchen.canGoBack()) kitchen.goBack();
        else super.onBackPressed();
    }

    @Override public void onDestroy() { closeKitchen(); super.onDestroy(); }
}
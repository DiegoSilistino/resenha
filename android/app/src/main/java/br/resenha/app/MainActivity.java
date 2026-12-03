package br.resenha.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.google.firebase.messaging.FirebaseMessaging;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * O Resenha num WebView: o mesmo site do navegador (atualiza sozinho a cada deploy), mais o que o
 * navegador não dá: microfone com a tela bloqueada (CallService) e notificação com o app fechado (PushService).
 * O site conversa com o app por mensagens JSON (web/src/lib/android.ts).
 */
public class MainActivity extends Activity {
    static final String EXTRA_PATH = "path";
    private static final int REQ_MEDIA = 1, REQ_FILES = 2, REQ_NOTIFY = 3;

    /** A tela aberta, para o PushService avisar quando o Firebase troca o token. */
    private static MainActivity current;

    private Uri site;
    private WebView web;
    private FrameLayout root;
    private final Chrome chrome = new Chrome();
    /** A página do site (chega na primeira mensagem dela); null antes disso. */
    private JavaScriptReplyProxy page;
    private PermissionRequest pendingMedia;
    private ValueCallback<Uri[]> pendingFiles;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        current = this;
        site = Uri.parse(BuildConfig.SITE_URL);
        root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // sons da chamada e da mesa tocam sem tocar na tela
        s.setUserAgentString(s.getUserAgentString() + " ResenhaAndroid/" + BuildConfig.VERSION_NAME);
        CookieManager.getInstance().setAcceptCookie(true);

        // só a página do próprio site recebe o objeto (nem o YouTube embutido, nem outro site)
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            String origin = site.getScheme() + "://" + site.getEncodedAuthority();
            WebViewCompat.addWebMessageListener(web, "resenhaAndroid", Collections.singleton(origin), this::onPageMessage);
        }
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                if (!req.isForMainFrame()) return false;
                Uri url = req.getUrl();
                if (!sameSite(url)) {
                    openOutside(url); // YouTube, links da conversa: no app ou navegador do celular
                    return true;
                }
                String path = url.getPath();
                if (path != null && path.startsWith("/api/")) {
                    download(url.toString(), null, null); // anexo aberto "em outra aba": baixa em vez de sair do app
                    return true;
                }
                return false;
            }
        });
        web.setWebChromeClient(chrome);
        web.setDownloadListener((url, userAgent, disposition, mime, length) -> download(url, disposition, mime));
        web.loadUrl(urlFor(getIntent()));

        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFY);
        }
    }

    /** Endereço a abrir: o canal da notificação tocada, senão o início. */
    private String urlFor(Intent intent) {
        String path = intent.getStringExtra(EXTRA_PATH);
        return path != null && path.startsWith("/") ? site.buildUpon().encodedPath(path).build().toString() : BuildConfig.SITE_URL;
    }

    /** Notificação tocada com o app já aberto: a página abre o canal sem recarregar. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String path = intent.getStringExtra(EXTRA_PATH);
        if (path == null) return;
        if (page == null) {
            web.loadUrl(urlFor(intent));
            return;
        }
        try {
            post(new JSONObject().put("type", "open").put("path", path));
        } catch (JSONException ignored) {
            // put com texto não falha
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.requestFocus();
        // voltou ao app: as notificações já vistas somem (a da chamada fica, é de serviço)
        getSystemService(NotificationManager.class).cancelAll();
        if (page != null) sendPush(); // pode ter liberado as notificações nas configurações do Android
    }

    @Override
    protected void onDestroy() {
        if (current == this) current = null;
        CallService.set(this, false);
        web.destroy();
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (chrome.fullscreen != null) chrome.onHideCustomView();
        else if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true); // sem fechar: a chamada continua
    }

    // ---------------------------------------------------------------- conversa com o site

    private void onPageMessage(WebView view, WebMessageCompat message, Uri origin, boolean mainFrame, JavaScriptReplyProxy reply) {
        if (!mainFrame || message.getData() == null) return;
        try {
            JSONObject msg = new JSONObject(message.getData());
            switch (msg.optString("type")) {
                case "hello": // página (re)carregada
                    page = reply;
                    CallService.set(this, msg.optBoolean("call"));
                    sendPush();
                    break;
                case "call":
                    CallService.set(this, msg.optBoolean("on"));
                    break;
                default:
                    break;
            }
        } catch (JSONException ignored) {
            // mensagem que não é do site
        }
    }

    private void post(JSONObject msg) {
        if (page != null) page.postMessage(msg.toString());
    }

    /** Conta à página o token do Firebase (ela registra no servidor) e se o Android deixa notificar. */
    private void sendPush() {
        boolean enabled = getSystemService(NotificationManager.class).areNotificationsEnabled();
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> postPush(task.isSuccessful() ? task.getResult() : null, enabled));
        } catch (IllegalStateException noFirebase) {
            postPush(null, enabled); // app montado sem o google-services.json: sem push
        }
    }

    private void postPush(String token, boolean enabled) {
        try {
            post(new JSONObject().put("type", "push").put("token", token == null ? JSONObject.NULL : token).put("enabled", enabled));
        } catch (JSONException ignored) {
            // put com texto não falha
        }
    }

    /** O Firebase trocou o token deste aparelho. */
    static void pushTokenChanged() {
        MainActivity a = current;
        if (a != null) a.runOnUiThread(a::sendPush);
    }

    // ---------------------------------------------------------------- links, arquivos e permissões

    private boolean sameSite(Uri url) {
        return url != null
                && site.getScheme().equals(url.getScheme())
                && site.getHost() != null
                && site.getHost().equalsIgnoreCase(url.getHost())
                && site.getPort() == url.getPort();
    }

    private void openOutside(Uri url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, url));
        } catch (ActivityNotFoundException ignored) {
            // nenhum app abre esse tipo de link
        }
    }

    private void download(String url, String disposition, String mime) {
        String name = URLUtil.guessFileName(url, disposition, mime);
        try {
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
            r.addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url)); // anexos exigem estar logado
            r.addRequestHeader("User-Agent", web.getSettings().getUserAgentString());
            if (mime != null) r.setMimeType(mime);
            r.setTitle(name);
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            getSystemService(DownloadManager.class).enqueue(r);
            Toast.makeText(this, "Baixando " + name, Toast.LENGTH_SHORT).show();
        } catch (RuntimeException e) {
            openOutside(Uri.parse(url));
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (code == REQ_NOTIFY && page != null) sendPush();
        if (code != REQ_MEDIA || pendingMedia == null) return;
        List<String> granted = new ArrayList<>();
        for (String resource : pendingMedia.getResources()) {
            String needs = androidPermission(resource);
            if (needs != null && checkSelfPermission(needs) == PackageManager.PERMISSION_GRANTED) granted.add(resource);
        }
        if (granted.isEmpty()) pendingMedia.deny();
        else pendingMedia.grant(granted.toArray(new String[0]));
        pendingMedia = null;
    }

    private static String androidPermission(String resource) {
        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) return Manifest.permission.RECORD_AUDIO;
        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) return Manifest.permission.CAMERA;
        return null;
    }

    @SuppressWarnings("deprecation")
    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != REQ_FILES || pendingFiles == null) return;
        Uri[] files = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                files = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < files.length; i++) files[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                files = new Uri[] {data.getData()};
            }
        }
        pendingFiles.onReceiveValue(files);
        pendingFiles = null;
    }

    @SuppressWarnings("deprecation")
    private void immersive(boolean on) {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            if (on) {
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                c.hide(WindowInsets.Type.systemBars());
            } else {
                c.show(WindowInsets.Type.systemBars());
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    on ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY : 0);
        }
    }

    /** Microfone e câmera, escolher arquivos e tela cheia: o que o WebView pede ao app. */
    private class Chrome extends WebChromeClient {
        View fullscreen;
        private CustomViewCallback fullscreenDone;

        @Override
        public void onPermissionRequest(PermissionRequest req) {
            if (!sameSite(req.getOrigin())) {
                req.deny();
                return;
            }
            List<String> missing = new ArrayList<>();
            for (String resource : req.getResources()) {
                String needs = androidPermission(resource);
                if (needs != null && checkSelfPermission(needs) != PackageManager.PERMISSION_GRANTED) missing.add(needs);
            }
            if (missing.isEmpty()) {
                req.grant(req.getResources());
                return;
            }
            if (pendingMedia != null) pendingMedia.deny();
            pendingMedia = req;
            requestPermissions(missing.toArray(new String[0]), REQ_MEDIA);
        }

        @SuppressWarnings("deprecation")
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (pendingFiles != null) pendingFiles.onReceiveValue(null);
            Intent intent = params.createIntent();
            if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try {
                startActivityForResult(intent, REQ_FILES);
            } catch (ActivityNotFoundException e) {
                pendingFiles = null;
                return false;
            }
            pendingFiles = callback;
            return true;
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback done) {
            if (fullscreen != null) {
                done.onCustomViewHidden();
                return;
            }
            fullscreen = view;
            fullscreenDone = done;
            root.addView(view, new FrameLayout.LayoutParams(-1, -1));
            web.setVisibility(View.GONE);
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE); // vídeo e tela deitados
            immersive(true);
        }

        @Override
        public void onHideCustomView() {
            if (fullscreen == null) return;
            root.removeView(fullscreen);
            fullscreen = null;
            web.setVisibility(View.VISIBLE);
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            immersive(false);
            fullscreenDone.onCustomViewHidden();
            fullscreenDone = null;
        }
    }
}

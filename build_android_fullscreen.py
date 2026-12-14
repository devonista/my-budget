#!/usr/bin/env python3
"""Generate an offline Android project from My Budget's static site.
Standard library only. Does not modify the website or access personal records.
Android compilation runs separately with Gradle / GitHub Actions.
"""
from pathlib import Path
from html.parser import HTMLParser
import argparse
import base64
import os
import re
import shutil
import xml.etree.ElementTree as ET

# Selected by the user: Manat wallet. Embedded fallback needs no separate upload.
MANAT_ICON_BASE64 = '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'

JAVA = r'''package az.revan.mybudget;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;
import androidx.webkit.WebViewAssetLoader;
import java.io.ByteArrayInputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/assets/site/index.html";
    private static final int SAVE_BACKUP = 1001, OPEN_BACKUP = 1002;
    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private volatile PendingBackup pendingBackup;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private boolean printing;
    private static final class PendingBackup {
        final String name;
        final byte[] bytes;
        PendingBackup(String name, byte[] bytes) { this.name = name; this.bytes = bytes; }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(23, 45, 73));
        getWindow().setNavigationBarColor(Color.rgb(23, 45, 73));
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(23, 45, 73));
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams layout = getWindow().getAttributes();
            layout.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(layout);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                // Do not reserve space for hidden system bars or apply insets twice.
                android.graphics.Insets cutout = insets.getInsets(WindowInsets.Type.displayCutout());
                boolean keyboard = insets.isVisible(WindowInsets.Type.ime());
                int bottom = keyboard ? insets.getInsets(WindowInsets.Type.ime()).bottom : cutout.bottom;
                v.setPadding(cutout.left, cutout.top, cutout.right, bottom);
                setKeyboardVisible(keyboard);
                return WindowInsets.CONSUMED;
            });
        } else {
            root.setFitsSystemWindows(false);
            root.getViewTreeObserver().addOnGlobalLayoutListener(() -> {
                android.graphics.Rect visible = new android.graphics.Rect();
                root.getWindowVisibleDisplayFrame(visible);
                int gap = Math.max(0, root.getRootView().getHeight() - visible.bottom);
                boolean keyboard = gap > 120 * getResources().getDisplayMetrics().density;
                int bottom = keyboard ? gap : 0;
                if (root.getPaddingBottom() != bottom) root.setPadding(0, 0, 0, bottom);
                setKeyboardVisible(keyboard);
            });
        }
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(23, 45, 73));
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        hideSystemBars();
        if (Build.VERSION.SDK_INT >= 30) root.requestApplyInsets();
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true); // SAF file picker, no storage permission.
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (trusted(request.getUrl()) && "GET".equals(request.getMethod())) {
                    WebResourceResponse response = loader.shouldInterceptRequest(request.getUrl());
                    if (response != null) return response;
                }
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !trusted(request.getUrl());
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (!HOME.equals(url)) return;
                hideSystemBars();
                view.requestApplyInsets();
                view.evaluateJavascript("Boolean(window.isSecureContext && window.crypto && window.crypto.subtle)", result -> {
                    if (!"true".equals(result)) tell("Şifrəli yedək üçün Android System WebView-ni yenilə.");
                });
            }
        });
        web.addJavascriptInterface(new NativeBridge(), "BudgetNative");
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                       FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(intent, OPEN_BACKUP); }
                catch (ActivityNotFoundException error) {
                    fileCallback.onReceiveValue(null); fileCallback = null;
                    tell("Fayl seçimi bu cihazda açılmadı.");
                }
                return true;
            }
        });
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        web.loadUrl(HOME);
    }
    private Boolean lastKeyboardVisible;
    private void setKeyboardVisible(boolean visible) {
        if (web == null || Boolean.valueOf(visible).equals(lastKeyboardVisible)) return;
        lastKeyboardVisible = visible;
        web.evaluateJavascript("document.documentElement.classList.toggle('native-keyboard-open'," + visible + ")", null);
    }
    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsets.Type.systemBars());
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN |
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }
    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }
    private static boolean trusted(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && HOST.equals(uri.getHost())
            && uri.getPort() == -1 && uri.getUserInfo() == null
            && uri.getPath() != null && uri.getPath().startsWith("/assets/site/");
    }
    private void tell(String message) {
        runOnUiThread(() -> { if (!isDestroyed()) Toast.makeText(this, message, Toast.LENGTH_LONG).show(); });
    }
    private void handleBack() {
        if (web.canGoBack()) web.goBack(); else moveTaskToBack(true);
    }
    @Override public void onBackPressed() { handleBack(); }

    private synchronized String queueBackup(String name, String json) {
        if (pendingBackup != null) return "Əvvəl açıq fayl saxlama pəncərəsini tamamla.";
        if (name == null || !name.matches("[a-zA-Z0-9._-]{1,150}\\.json")) return "Fayl adı etibarsızdır.";
        if (json == null || json.length() > 20000000) return "Yedək 20 MB-dan böyük ola bilməz.";
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > 20000000) return "Yedək 20 MB-dan böyük ola bilməz.";
        pendingBackup = new PendingBackup(name, bytes);
        runOnUiThread(() -> {
            if (isDestroyed()) { pendingBackup = null; return; }
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                .putExtra(Intent.EXTRA_TITLE, name);
            try { startActivityForResult(intent, SAVE_BACKUP); }
            catch (ActivityNotFoundException error) { pendingBackup = null; tell("Fayl saxlama açılmadı."); }
        });
        return "";
    }
    public final class NativeBridge {
        @JavascriptInterface public String saveBackup(String name, String json) { return queueBackup(name, json); }
        @JavascriptInterface public void printReport() {
            runOnUiThread(() -> {
                if (printing || isDestroyed()) return;
                printing = true;
                web.evaluateJavascript("window.BudgetAndroidUI.preparePrint();" +
                    "requestAnimationFrame(function(){requestAnimationFrame(function(){BudgetNative.printPrepared();});});", null);
            });
        }
        @JavascriptInterface public void printPrepared() {
            runOnUiThread(() -> { if (printing && !isDestroyed()) startPrint(); });
        }
    }
    private void finishPrint() {
        if (!printing) return;
        printing = false;
        if (!isDestroyed()) web.evaluateJavascript("window.BudgetAndroidUI.finishPrint()", null);
    }
    private void startPrint() {
        try {
            PrintManager manager = (PrintManager) getSystemService(PRINT_SERVICE);
            if (manager == null) throw new IllegalStateException("Print service unavailable");
            final PrintDocumentAdapter delegate = web.createPrintDocumentAdapter("My Budget");
            manager.print("My Budget hesabatı", new PrintDocumentAdapter() {
                @Override public void onStart() { delegate.onStart(); }
                @Override public void onLayout(PrintAttributes oldAttrs, PrintAttributes attrs,
                    CancellationSignal signal, LayoutResultCallback callback, Bundle extras) {
                    delegate.onLayout(oldAttrs, attrs, signal, callback, extras);
                }
                @Override public void onWrite(PageRange[] pages, ParcelFileDescriptor destination,
                    CancellationSignal signal, WriteResultCallback callback) {
                    delegate.onWrite(pages, destination, signal, callback);
                }
                @Override public void onFinish() { delegate.onFinish(); finishPrint(); }
            }, new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
        } catch (RuntimeException error) { finishPrint(); tell("PDF / Çap bu cihazda açılmadı."); }
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (request == OPEN_BACKUP) {
            if (fileCallback != null) {
                fileCallback.onReceiveValue(uri == null ? null : new Uri[]{uri});
                fileCallback = null;
            }
        } else if (request == SAVE_BACKUP) {
            PendingBackup backup = pendingBackup;
            if (backup == null) return;
            if (uri == null) { pendingBackup = null; tell("Yedəyin saxlanması ləğv edildi."); return; }
            final Uri destination = uri;
            io.execute(() -> {
                try (OutputStream stream = getContentResolver().openOutputStream(destination, "wt")) {
                    if (stream == null) throw new java.io.IOException("Cannot open output");
                    stream.write(backup.bytes); stream.flush();
                } catch (Exception error) {
                    tell("Yedək saxlanmadı. Boş yer və fayl icazəsini yoxla.");
                    pendingBackup = null; return;
                }
                pendingBackup = null;
                tell("Yedək faylı saxlanıldı.");
            });
        }
    }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); hideSystemBars(); }
    @Override protected void onDestroy() {
        if (fileCallback != null) { fileCallback.onReceiveValue(null); fileCallback = null; }
        if (isFinishing()) pendingBackup = null;
        web.removeJavascriptInterface("BudgetNative"); web.destroy(); io.shutdown();
        super.onDestroy();
    }
}
'''

BRIDGE = r'''/* Native-only adapter. No records or passwords are sent to a server. */
(function () {
    'use strict';
    if (!window.BudgetNative) return;
    document.documentElement.classList.add('android-native');
    let selection = null;
    let printActive = false;
    window.BudgetAndroidUI = {
        preparePrint: function () {
            if (printActive) return;
            printActive = true;
            selection = typeof activeSectionId === 'string' ? activeSectionId : null;
            window.dispatchEvent(new Event('beforeprint'));
        },
        finishPrint: function () {
            if (!printActive) return;
            window.dispatchEvent(new Event('afterprint'));
            if (selection && typeof placeWorkspaceSection === 'function') placeWorkspaceSection(selection);
            selection = null;
            printActive = false;
        }
    };
    window.print = function () { window.BudgetNative.printReport(); };
})();
'''


# APK-only positioning: web/desktop CSS and all financial calculations are untouched.
ANDROID_CSS = r'''
/* Immersive Android shell: no duplicate safe-area gap below the app navigation. */
@media screen {
 html.android-native,html.android-native body{min-height:100%;margin:0}
 html.android-native main{padding-bottom:96px}
 html.android-native .bank-bottom-nav{
  display:grid;position:fixed;inset:auto 0 0;z-index:80;
  grid-template-columns:repeat(3,minmax(0,1fr));box-sizing:border-box;
  height:72px;min-height:72px;max-height:72px;margin:0;padding:4px 8px;
  gap:4px;border:0;border-top:1px solid var(--artifact-bank-line);border-radius:0;
  background:var(--artifact-bank-navigation);color:var(--artifact-text-secondary)
 }
 html.android-native .bank-bottom-nav button{
  display:flex;flex-direction:column;align-items:center;justify-content:center;
  gap:4px;min-width:0;min-height:56px;height:100%;margin:0;padding:4px;
  border:0;border-radius:12px;font-size:11px;line-height:1.2;
  background:transparent;color:var(--artifact-text-secondary)
 }
 html.android-native .bank-bottom-nav svg{width:24px;height:24px;flex-shrink:0}
 html.android-native .bank-bottom-nav button[aria-pressed="true"]{
  background:var(--artifact-bank-brand-tint);color:var(--artifact-primary-brand)
 }
 html.android-native.native-keyboard-open .bank-bottom-nav{display:none}
 html.android-native.native-keyboard-open main{padding-bottom:24px}
}
@media print{html.android-native .bank-bottom-nav{display:none!important}@page{size:auto !important}}
'''

MANIFEST = '''<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <!-- Intentionally no INTERNET, storage, camera, or account permissions. -->
    <application android:allowBackup="false" android:fullBackupContent="false"
        android:usesCleartextTraffic="false" android:label="My Budget"
        android:icon="@mipmap/ic_launcher" android:roundIcon="@mipmap/ic_launcher"
        android:supportsRtl="true" android:theme="@style/AppTheme">
        <activity android:name=".MainActivity" android:exported="true"
            android:windowSoftInputMode="adjustResize"
            android:configChanges="orientation|screenSize|keyboardHidden|smallestScreenSize|screenLayout|uiMode">
            <intent-filter>
                <action android:name="android.intent.action.MAIN"/>
                <category android:name="android.intent.category.LAUNCHER"/>
            </intent-filter>
        </activity>
    </application>
</manifest>
'''
THEME = '''<resources><style name="AppTheme" parent="android:style/Theme.Material.NoActionBar">
    <item name="android:fontFamily">sans</item><item name="android:colorAccent">#78D9C6</item>
    <item name="android:windowLightStatusBar">false</item>
    <item name="android:windowLightNavigationBar">false</item>
    <item name="android:windowBackground">#172D49</item>
    <item name="android:statusBarColor">#172D49</item>
    <item name="android:navigationBarColor">#172D49</item>
    <item name="android:windowActionModeOverlay">true</item>
    <item name="android:forceDarkAllowed">false</item>
</style></resources>
'''
ICON = '''<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="#78D9C6" android:pathData="M32,35 L73,35 Q78,35 78,40 L78,73 Q78,78 73,78 L32,78 Q26,78 26,72 L26,37 Q26,30 33,30 L69,30 L69,35 L33,35 Q31,35 31,38 Q31,41 34,41 L73,41 L73,46 L34,46 Q32,46 31,45 L31,72 Q31,73 33,73 L73,73 L73,66 L61,66 Q55,66 55,60 Q55,54 61,54 L73,54 L73,46 L78,46 L78,59 L61,59 Q60,59 60,60 Q60,61 61,61 L78,61 L78,73 Q78,78 73,78 L32,78 Z"/>
</vector>
'''


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8')


def pick(source, *choices):
    for choice in choices:
        path = source / choice
        if path.is_file():
            return path
    raise ValueError('Fayl tapılmadı: ' + ' / '.join(choices))


def generate(source, output):
    source = source.resolve()
    output = output.resolve()
    if output == source or source.is_relative_to(output):
        raise ValueError('Çıxış qovluğu mənbə və ya onun üst qovluğu ola bilməz.')
    if output.exists() and any(output.iterdir()):
        raise ValueError('Çıxış qovluğu boş deyil; əvvəlki fayllara toxunulmadı.')
    html = pick(source, 'index.html').read_text(encoding='utf-8')
    css = pick(source, 'styles.css', 'assets/css/styles.css').read_text(encoding='utf-8')
    app = pick(source, 'app.js', 'assets/js/app.js').read_text(encoding='utf-8')
    if 'id="appMain"' not in html or 'function downloadJSON(data,filename){' not in app:
        raise ValueError('Gözlənilən My Budget faylları deyil; mənbəyə toxunulmadı.')
    # Only Android export is adapted; financial calculations remain unchanged.
    marker = 'function downloadJSON(data,filename){'
    assert app.count(marker) == 1
    app = app.replace(marker, marker + "if(window.BudgetNative){const problem=window.BudgetNative.saveBackup(filename,JSON.stringify(data));if(problem)throw Error(problem);return;}", 1)
    for before, after in [('./styles.css','./assets/css/styles.css'),
                           ('./app.js','./assets/js/app.js'),
                           ('./favicon.svg','./assets/favicon.svg')]:
        html = html.replace('"' + before + '"', '"' + after + '"')
    html = html.replace('<html lang="az">', '<html lang="az" class="android-native">', 1)
    css += ANDROID_CSS
    # Root-flattened font URLs from the web deployment are restored in the APK.
    for weight in (400, 500, 600):
        css = css.replace(f'"./inter-{weight}.woff"', f'"../fonts/inter-{weight}.woff"')
    csp = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
           "img-src 'self' data: blob:; font-src 'self'; connect-src 'none'; "
           "frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")
    html = html.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="' + csp + '">', 1)
    html = html.replace('</body>', '<script defer src="./assets/js/android-bridge.js"></script></body>', 1)
    # All inputs are validated before any generated output is written.
    fonts = {w: pick(source, f'inter-{w}.woff', f'assets/fonts/inter-{w}.woff') for w in (400,500,600)}
    favicon = pick(source, 'favicon.svg', 'assets/favicon.svg')
    license_file = pick(source, 'OFL.txt', 'assets/fonts/OFL.txt')
    version = int(os.environ.get('GITHUB_RUN_NUMBER', '1'))
    if not 1 <= version <= 2100000000:
        raise ValueError('Etibarsız versiya nömrəsi.')
    site = output / 'app/src/main/assets/site'
    write(site / 'index.html', html)
    write(site / 'assets/css/styles.css', css)
    write(site / 'assets/js/app.js', app)
    write(site / 'assets/js/android-bridge.js', BRIDGE)
    for weight, path in fonts.items():
        (site/'assets/fonts').mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, site/f'assets/fonts/inter-{weight}.woff')
    shutil.copyfile(license_file, site/'assets/fonts/OFL.txt')
    shutil.copyfile(favicon, site/'assets/favicon.svg')
    write(output/'settings.gradle', '''pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS); repositories { google(); mavenCentral() } }
rootProject.name = 'MyBudgetOffline'
include ':app'
''')
    write(output/'build.gradle', "plugins { id 'com.android.application' version '8.9.2' apply false }\n")
    write(output/'gradle.properties', 'android.useAndroidX=true\norg.gradle.jvmargs=-Xmx2g -Dfile.encoding=UTF-8\n')
    write(output/'app/build.gradle', '''plugins { id 'com.android.application' }
android {
    namespace 'az.revan.mybudget'
    compileSdk 35
    buildToolsVersion '35.0.0'
    defaultConfig {
        applicationId 'az.revan.mybudget'
        minSdk 26
        targetSdk 35
        versionCode VERSION_NUMBER
        versionName '1.1.VERSION_NUMBER'
    }
    buildFeatures { buildConfig true }
    compileOptions { sourceCompatibility JavaVersion.VERSION_17; targetCompatibility JavaVersion.VERSION_17 }
}
dependencies { implementation 'androidx.webkit:webkit:1.13.0' }
'''.replace('VERSION_NUMBER', str(version)))
    write(output/'app/src/main/AndroidManifest.xml', MANIFEST)
    write(output/'app/src/main/java/az/revan/mybudget/MainActivity.java', JAVA)
    write(output/'app/src/main/res/values/styles.xml', THEME)
    write(output/'app/src/main/res/values/colors.xml', '<resources><color name="icon_background">#172D49</color></resources>\n')
    selected_icon = source/'app-icon.png'
    if selected_icon.is_file():
        if selected_icon.read_bytes()[:8] != b'\x89PNG\r\n\x1a\n':
            raise ValueError('app-icon.png etibarlı PNG faylı deyil.')
        icon_destination = output/'app/src/main/res/drawable-nodpi/ic_launcher_foreground.png'
        icon_destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(selected_icon, icon_destination)
    else:
        icon_destination = output/'app/src/main/res/drawable-nodpi/ic_launcher_foreground.png'
        icon_destination.parent.mkdir(parents=True, exist_ok=True)
        icon_destination.write_bytes(base64.b64decode(MANAT_ICON_BASE64))
    write(output/'app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml', '''<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/icon_background"/><foreground android:drawable="@drawable/ic_launcher_foreground"/></adaptive-icon>\n''')
    # Validate XML, HTML and fonts without an Android SDK.
    for path in output.rglob('*.xml'):
        ET.parse(path)
    class References(HTMLParser):
        def handle_starttag(self, tag, attrs):
            attrs = dict(attrs)
            for attribute in ('src', 'href'):
                reference = attrs.get(attribute, '')
                if reference and not reference.startswith('#'):
                    target = (site/reference).resolve()
                    if not target.is_relative_to(site.resolve()) or not target.is_file():
                        raise ValueError('APK resursu tapılmadı: ' + reference)
    References().feed(html)
    for reference in re.findall(r'url\(["\']?([^"\')]+)', css):
        path = (site/'assets/css'/reference).resolve()
        if not path.is_relative_to(site.resolve()) or not path.is_file():
            raise ValueError('APK şrifti tapılmadı: ' + reference)
    print('My Budget: FULLSCREEN_V2 / fixed bottom navigation / Manat launcher icon')
    print('Offline Android project generated:', output)
    print('Local HTML/CSS asset references and XML checked. Android compilation is still required.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path('.'))
    parser.add_argument('--output', type=Path, default=Path('android-offline'))
    args = parser.parse_args()
    generate(args.source, args.output)

if __name__ == '__main__':
    main()

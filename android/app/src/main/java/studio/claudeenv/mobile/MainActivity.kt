package studio.claudeenv.mobile

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.WindowInsets
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.FileProvider
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.File
import java.util.Locale
import java.util.TimeZone

class MainActivity : Activity() {
    private lateinit var web: WebView

    // Strict PC0 isolation: WebView ONLY permits local assets and neutral IP/DNS probe hosts.
    // Never allows claude.ai / anthropic.com / claude.com inside the prep tool.
    private val allowedProbeHosts = setOf(
        "ipinfo.io",
        "ipwho.is",
        "ipapi.co",
        "api64.ipify.org",
        "api6.ipify.org"
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = WebView(this)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
        }

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                val uri = request.url
                if (uri.scheme == "https" && request.method == "GET") {
                    loader.shouldInterceptRequest(uri)?.let { return it }
                    if (!request.isForMainFrame && uri.authority in allowedProbeHosts) {
                        return null
                    }
                }
                return WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), null)
            }
        }

        web.addJavascriptInterface(ClaudeAndroidBridge(this), "AndroidBridge")

        if (Build.VERSION.SDK_INT >= 35) {
            web.setOnApplyWindowInsetsListener { view, insets ->
                val bars = insets.getInsets(
                    WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()
                )
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                insets
            }
        }

        setContentView(web)
        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
    }

    override fun onDestroy() {
        web.removeJavascriptInterface("AndroidBridge")
        web.destroy()
        super.onDestroy()
    }
}

class ClaudeAndroidBridge(private val activity: Activity) {
    private val flclashPackages = listOf(
        "com.follow.clash",
        "com.github.metacubex.clash.meta",
        "com.github.kr328.clash.foss"
    )

    @JavascriptInterface
    fun getDeviceAudit(): String {
        val cm = activity.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        var vpnActive = false
        var hasValidatedNet = false
        if (cm != null) {
            val activeNet = cm.activeNetwork
            val caps = activeNet?.let { cm.getNetworkCapabilities(it) }
            if (caps != null) {
                vpnActive = caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
                hasValidatedNet = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            }
            if (!vpnActive) {
                @Suppress("DEPRECATION")
                for (net in cm.allNetworks) {
                    val c = cm.getNetworkCapabilities(net) ?: continue
                    if (c.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
                        vpnActive = true
                        break
                    }
                }
            }
        }

        val tz = TimeZone.getDefault()
        val autoTz = runCatching {
            Settings.Global.getInt(activity.contentResolver, Settings.Global.AUTO_TIME_ZONE, 1) == 1
        }.getOrDefault(true)

        val installedProxyApp = flclashPackages.firstOrNull { pkg ->
            runCatching {
                activity.packageManager.getPackageInfo(pkg, 0)
                true
            }.getOrDefault(false)
        }

        return JSONObject().apply {
            put("androidVersion", "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
            put("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}")
            put("vpnActive", vpnActive)
            put("hasInternet", hasValidatedNet)
            put("timezoneId", tz.id)
            put("timezoneDisplay", tz.displayName)
            put("autoTimezoneEnabled", autoTz)
            put("locale", Locale.getDefault().toLanguageTag())
            put("proxyAppPackage", installedProxyApp ?: "")
        }.toString()
    }

    @JavascriptInterface
    fun openVpnSettings(): Boolean = runCatching {
        activity.startActivity(Intent(Settings.ACTION_VPN_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    }.getOrDefault(false)

    @JavascriptInterface
    fun openDateSettings(): Boolean = runCatching {
        activity.startActivity(Intent(Settings.ACTION_DATE_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    }.getOrDefault(false)

    @JavascriptInterface
    fun openProxyApp(): Boolean {
        for (pkg in flclashPackages) {
            val launch = activity.packageManager.getLaunchIntentForPackage(pkg)
            if (launch != null) {
                return runCatching {
                    activity.startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    true
                }.getOrDefault(false)
            }
        }
        return openExternalUrl("https://github.com/chen08209/FlClash/releases/latest")
    }

    @JavascriptInterface
    fun openExternalUrl(url: String): Boolean {
        val allowed = listOf(
            "https://ip.net.coffee/",
            "https://github.com/chen08209/FlClash",
            "https://github.com/tongren9986/claude-env-studio"
        )
        if (allowed.none { url.startsWith(it) }) return false
        return runCatching {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun copyText(text: String): Boolean {
        val cm = activity.getSystemService(ClipboardManager::class.java) ?: return false
        if (text.length > 262144) return false
        return runCatching {
            cm.setPrimaryClip(ClipData.newPlainText("ClaudeEnvStudio", text))
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun shareYaml(filename: String, content: String): Boolean {
        if (content.length > 524288) return false
        val safeName = filename.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "Claude-ISP-Chain.yaml" }
        return runCatching {
            val dir = File(activity.cacheDir, "exports").apply { mkdirs() }
            val file = File(dir, safeName)
            file.writeText(content, Charsets.UTF_8)
            val uri = FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.fileprovider",
                file
            )
            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, safeName)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val chooser = Intent.createChooser(shareIntent, "导出/分享配置到 FlClash")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.startActivity(chooser)
            true
        }.getOrDefault(false)
    }
}

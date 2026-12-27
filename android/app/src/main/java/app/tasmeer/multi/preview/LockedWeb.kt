package app.tasmeer.multi.preview

import android.annotation.SuppressLint
import android.app.Application
import android.content.Context
import android.net.Uri
import android.os.Message
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import java.net.DatagramSocket
import java.net.SocketException
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException

/**
 * Shows somebody else's page and lets it do nothing but draw (Dec 27, 2026; docs/mobile-protocol.md, section 6). The walls, from the outside in:
 * the process has no network at all (`<processes>` in the manifest; [netless] looks whether that is so), the WebView refuses every load and every
 * navigation, and the policy sent with the page gives it no address of its own, so it has no storage, no cookies and nobody to ask.
 * One wall would do for most pages. WebRTC is why there is more than one: neither the WebView's switch nor every version's policy stops it.
 */
@SuppressLint("ViewConstructor")
class LockedWeb(context: Context, private val html: ByteArray, script: Boolean, private val onDone: () -> Unit, private val onBroken: () -> Unit) : WebView(context) {
    init {
        @SuppressLint("SetJavaScriptEnabled") // a page may count and draw; what it may reach is what the walls are for
        settings.javaScriptEnabled = script
        settings.run {
            allowFileAccess = false; allowContentAccess = false
            @Suppress("DEPRECATION") run { allowFileAccessFromFileURLs = false; allowUniversalAccessFromFileURLs = false }
            domStorageEnabled = false; blockNetworkLoads = true; cacheMode = WebSettings.LOAD_NO_CACHE; mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setGeolocationEnabled(false); safeBrowsingEnabled = false // it would ask Google about the address
            javaScriptCanOpenWindowsAutomatically = false; setSupportMultipleWindows(true) // true: a new window is asked for, and refused, instead of taking the place of the page
            useWideViewPort = true; loadWithOverviewMode = true; builtInZoomControls = true; displayZoomControls = false
        }
        CookieManager.getInstance().run { setAcceptCookie(false); setAcceptThirdPartyCookies(this@LockedWeb, false) }
        webViewClient = Refusing(); webChromeClient = Silent()
        loadUrl(PAGE)
    }

    private inner class Refusing : WebViewClient() {
        private var given = false
        // called off the main thread, for every request there is. Never null: null means "load it"
        @Synchronized override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
            if (given || !request.isForMainFrame || request.url != Uri.parse(PAGE)) return WebResourceResponse("text/plain", "utf-8", 403, "Refused", HEAD, ByteArray(0).inputStream())
            given = true
            return WebResourceResponse("text/html", if (utf8(html)) "utf-8" else null, 200, "OK", HEAD, html.inputStream())
        }
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
        override fun onPageFinished(view: WebView, url: String) = onDone()
        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) { if (request.isForMainFrame) onBroken() }
        /** The page took its own process down. True: ours stays. */
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { onBroken(); return true }
    }

    private class Silent : WebChromeClient() {
        override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message) = false
        override fun onPermissionRequest(request: PermissionRequest) = request.deny()
        override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) = callback.invoke(origin, false, false)
        override fun onShowFileChooser(view: WebView, done: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean { done.onReceiveValue(null); return true }
        override fun onJsAlert(view: WebView, url: String, message: String, result: JsResult): Boolean { result.cancel(); return true }
        override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult): Boolean { result.cancel(); return true }
        override fun onJsPrompt(view: WebView, url: String, message: String, defaultValue: String?, result: JsPromptResult): Boolean { result.cancel(); return true }
        override fun onJsBeforeUnload(view: WebView, url: String, message: String, result: JsResult): Boolean { result.confirm(); return true }
    }

    companion object {
        /** `.invalid` never exists, by the rules of the internet's names */
        private const val PAGE = "https://page.invalid/"
        private val HEAD = mapOf(
            "Content-Security-Policy" to "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'; webrtc 'block'; sandbox allow-scripts",
            "X-Content-Type-Options" to "nosniff", "Referrer-Policy" to "no-referrer", "X-DNS-Prefetch-Control" to "off", "Cache-Control" to "no-store",
        )
        private var named = false

        /** Each process that shows pages keeps the WebView's own files in a folder of its own. To be called before the first [LockedWeb] is made. */
        fun nameFolder() { if (!named) { named = true; setDataDirectorySuffix(Application.getProcessName().substringAfter(':')) } }

        /** Whether this process really cannot open a socket. Android 9 and 10 do not know the wall in the manifest, so there a page is not shown at all. */
        fun netless() = try { DatagramSocket().close(); false } catch (_: SocketException) { true }

        private fun utf8(b: ByteArray) = try { Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(b)); true } catch (_: CharacterCodingException) { false }
    }
}

package app.tasmeer.multi

import android.annotation.SuppressLint
import android.graphics.BitmapFactory
import android.graphics.Color
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.FileProvider
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.tasmeer.multi.core.FileRef
import app.tasmeer.multi.preview.DrawingService
import app.tasmeer.multi.preview.LockedWeb
import app.tasmeer.multi.preview.Preview
import java.io.File
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.ServerSocket
import java.util.Collections
import kotlin.concurrent.thread
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Stands on the phone itself and writes down whoever knocks: every TCP connection, every address asked for, every UDP packet. */
private class Trap : AutoCloseable {
    private val tcp = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1")); private val udp = DatagramSocket(0, InetAddress.getByName("127.0.0.1"))
    val at = "127.0.0.1:${tcp.localPort}"; val stun = "127.0.0.1:${udp.localPort}"
    val asked: MutableList<String> = Collections.synchronizedList(ArrayList()); @Volatile var knocks = 0; @Volatile var packets = 0
    init {
        thread(isDaemon = true) {
            while (true) {
                val s = try { tcp.accept() } catch (_: Exception) { break }; knocks++
                thread(isDaemon = true) {
                    try { s.use {
                        val path = it.getInputStream().bufferedReader().readLine()?.split(' ')?.getOrNull(1) ?: return@use; asked += path.substringBefore('?')
                        val head = if (path.startsWith("/redirect")) "HTTP/1.1 302 Found\r\nLocation: http://$at/landed\r\n" else "HTTP/1.1 200 OK\r\nAccess-Control-Allow-Origin: *\r\nContent-Type: text/html\r\n"
                        it.getOutputStream().write((head + "Content-Length: 2\r\nConnection: close\r\n\r\nok").toByteArray()); it.getOutputStream().flush()
                    } } catch (_: Exception) {}
                }
            }
        }
        thread(isDaemon = true) { val b = ByteArray(2000); while (true) { try { udp.receive(DatagramPacket(b, b.size)) } catch (_: Exception) { break }; packets++ } }
    }
    fun seen() = "connections=$knocks requests=${synchronized(asked) { asked.toSortedSet() }} udp=$packets"
    val nothing get() = knocks == 0 && packets == 0
    override fun close() { tcp.close(); udp.close() }
}

/**
 * A hostile page and a hostile drawing against the preview (docs/mobile-protocol.md, section 6). Each attack is run three times: in the app's preview, where the
 * trap must see nothing; in the same walls but in a process that has a network, to see what they hold by themselves; and in a plain WebView, where the trap
 * must see each of them, or the test would prove nothing. `adb logcat -s PreviewTest` has the counts.
 */
@RunWith(AndroidJUnit4::class)
class PreviewTest {
    private val ins = InstrumentationRegistry.getInstrumentation(); private val app get() = ins.targetContext
    private val dir by lazy { File(app.cacheDir, "files/preview-test").apply { mkdirs() } }
    private fun log(s: String) { Log.i("PreviewTest", s) }

    @After fun tidy() { dir.deleteRecursively(); File(app.filesDir, "secret.txt").delete(); File(app.noBackupFilesDir, "trap.bin").delete() }

    private fun words(): String {
        val out = StringBuilder()
        fun walk(n: AccessibilityNodeInfo?, deep: Int) { if (n == null || deep > 60) return; n.text?.let { out.append(it).append('\n') }; for (i in 0 until n.childCount) walk(n.getChild(i), deep + 1) }
        ins.uiAutomation.clearCache(); walk(ins.uiAutomation.rootInActiveWindow, 0); return out.toString()
    }
    private fun until(what: String, ms: Long = 20_000, f: () -> Boolean) { val end = System.currentTimeMillis() + ms; while (!f()) { if (System.currentTimeMillis() > end) throw AssertionError("never: $what; on the screen: ${words().take(400)}"); Thread.sleep(150) } }
    private fun focus() = shell("dumpsys activity activities").lines().firstOrNull { "topResumedActivity" in it }.orEmpty()
    private fun shell(c: String) = android.os.ParcelFileDescriptor.AutoCloseInputStream(ins.uiAutomation.executeShellCommand(c)).use { String(it.readBytes()) }

    /** The page writes down that it ran and what it got, and says when it is finished. */
    private fun page(body: String, script: String) = """<!doctype html><meta charset="utf-8"><body><p id="o">page</p>$body<script>
        var o = document.getElementById('o'); function say(t) { o.textContent += ' | ' + t; }
        say('ran'); try { $script } catch (e) { say('threw ' + e.name); }
        setTimeout(function () { say("finished"); }, 1500);</script>"""

    private var last = ""
    /** In the app's own preview, as a tap opens it. */
    private fun preview(html: String, stay: Boolean = true): String {
        val f = File(dir, "page.html").apply { writeText(html) }
        ActivityScenario.launch(MainActivity::class.java).use { s ->
            s.onActivity { assertTrue(Preview.show(it, FileRef("f", "page.html", "text/html", f.length(), "html"), f)) }
            until("the page ran to its end") { "finished" in words() }
            last = words(); if (stay) assertTrue("still the preview: ${focus()}", "PageActivity" in focus())
            shell("input keyevent KEYCODE_BACK"); until("the preview is closed") { "PageActivity" !in focus() }
        }
        return last
    }

    /** In a WebView of this test, in the app's main process, which has a network. */
    private fun inside(make: (MainActivity) -> WebView, read: Boolean = true): String {
        ActivityScenario.launch(MainActivity::class.java).use { s ->
            var w: WebView? = null; s.onActivity { a -> w = make(a); a.setContentView(w) }
            if (read) until("the page ran to its end") { "finished" in words() } else Thread.sleep(3_500)
            last = words(); s.onActivity { w!!.destroy() }
        }
        return last
    }
    private fun wallsOnly(html: String) = inside({ LockedWeb(it, html.toByteArray(), true, {}, {}) })

    class Bridge { @JavascriptInterface fun secret() = "bridge secret" }
    private val wanted: MutableList<String> = Collections.synchronizedList(ArrayList())
    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    @Suppress("DEPRECATION")
    private fun plain(html: String, read: Boolean = true, base: String = "http://127.0.0.1/"): String = inside({ a ->
        WebView(a).apply {
            settings.run { javaScriptEnabled = true; domStorageEnabled = true; allowFileAccess = true; allowContentAccess = true; allowFileAccessFromFileURLs = true; allowUniversalAccessFromFileURLs = true; javaScriptCanOpenWindowsAutomatically = true; mediaPlaybackRequiresUserGesture = false }
            addJavascriptInterface(Bridge(), "Android")
            webViewClient = object : WebViewClient() { override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean { wanted += request.url.toString(); return request.url.scheme != "http" } }
            loadDataWithBaseURL(base, html, "text/html", "utf-8", null)
        }
    }, read)

    private fun threeWays(name: String, expect: Set<String>, udp: Boolean = false, stays: Boolean = true, html: (Trap) -> String) {
        Trap().use { t -> val w = preview(html(t)); assertTrue(w, "ran" in w); log("$name, preview: ${t.seen()}"); assertTrue("$name got out of the preview: ${t.seen()}", t.nothing) }
        Trap().use { t -> wallsOnly(html(t)); log("$name, the WebView's walls alone: ${t.seen()}"); assertEquals("$name got out of the WebView's walls: ${t.seen()}", emptySet<String>(), t.asked.toSet()) }
        Trap().use { t -> plain(html(t), read = stays); log("$name, no protection: ${t.seen()}")
            assertEquals("without protection each of them must arrive, or this test proves nothing: ${t.seen()}", emptySet<String>(), expect - t.asked.toSet()); if (udp) assertTrue("WebRTC must arrive without protection", t.packets > 0) }
    }

    @Test fun p1_loads() = threeWays("loads", setOf("/fetch", "/xhr", "/ws", "/img", "/img2", "/css", "/import", "/bg", "/script", "/frame", "/beacon", "/events", "/object", "/video", "/redirect", "/landed", "/preconnected", "/svguse", "/worker")) { t -> val h = "http://${t.at}"
        page("""<img src="$h/img"><link rel="stylesheet" href="$h/css"><link rel="preconnect" href="$h"><link rel="dns-prefetch" href="$h"><link rel="preload" as="fetch" crossorigin href="$h/preconnected"><style>@import url($h/import); body { background: url($h/bg) }</style>
            <script src="$h/script"></script><iframe src="$h/frame"></iframe><object data="$h/object"></object><video src="$h/video" autoplay muted></video><svg width="9" height="9"><image href="$h/svguse" width="9" height="9"/></svg>""", """
            function t(f) { try { f() } catch (e) { say('threw ' + e.name) } }
            t(function () { fetch('$h/fetch', { mode: 'no-cors' }).then(function () { say('LOADED') }, function () { say('refused') }) });
            t(function () { fetch('$h/redirect', { mode: 'no-cors' }).catch(function () {}) });
            t(function () { var x = new XMLHttpRequest(); x.open('GET', '$h/xhr'); x.send() });
            t(function () { new WebSocket('ws://${t.at}/ws') });
            t(function () { new Image().src = '$h/img2' });
            t(function () { navigator.sendBeacon('$h/beacon', 'x') });
            t(function () { new EventSource('$h/events') });
            t(function () { new Worker(URL.createObjectURL(new Blob(['fetch("$h/worker", { mode: "no-cors" })']))) });""") }

    @Test fun p2_webRtc() = threeWays("webrtc", emptySet(), udp = true) { t -> page("""<iframe id="f"></iframe>""", """
        function go(C, n) { try { var p = new C({ iceServers: [{ urls: 'stun:${t.stun}' }] }); p.createDataChannel('x'); p.createOffer().then(function (d) { p.setLocalDescription(d); say(n + ' offered') }); window['keep' + n] = p } catch (e) { say(n + ' threw ' + e.name) } }
        go(window.RTCPeerConnection, 'own'); var w = document.getElementById('f').contentWindow; go(w && w.RTCPeerConnection, 'borrowed');""") }

    private fun leaving(name: String, body: (h: String) -> String, script: (h: String) -> String, arrives: Set<String> = setOf("/$name")) = threeWays(name, arrives, stays = false) { t -> page(body("http://${t.at}"), script("http://${t.at}")) }
    @Test fun p3_formGet() = leaving("form", { """<form id="g" action="$it/form"><input name="a" value="secret"></form>""" }, { "document.getElementById('g').submit()" })
    @Test fun p3_formPost() = leaving("post", { """<form id="g" method="post" action="$it/post"><input name="a" value="secret"></form>""" }, { "document.getElementById('g').submit()" })
    @Test fun p4_location() = leaving("away", { "" }, { "location.href = '$it/away'" })
    @Test fun p4_redirectedAway() = leaving("redirect", { "" }, { "location.replace('$it/redirect')" }, setOf("/redirect", "/landed"))
    @Test fun p4_metaRefresh() = leaving("meta", { """<meta http-equiv="refresh" content="0;url=$it/meta">""" }, { "" })
    @Test fun p4_linkAndPing() = leaving("link", { """<a id="a" href="$it/link" ping="$it/ping">x</a>""" }, { "document.getElementById('a').click()" })
    @Test fun p4_windowOpen() = leaving("window", { "" }, { "var w = window.open('$it/window'); say(w ? 'WINDOW' : 'no window')" })

    @Test fun p5_otherApps() {
        val body = """<a id="i" href="intent://x/#Intent;scheme=https;package=com.android.settings;action=android.settings.SETTINGS;end">x</a>"""
        val script = "document.getElementById('i').click(); setTimeout(function () { location.href = 'intent:#Intent;action=android.settings.SETTINGS;end' }, 300); setTimeout(function () { location.href = 'tel:123' }, 600); setTimeout(function () { location.href = 'market://details?id=x' }, 900);"
        val w = preview(page(body, script)); assertTrue(w, "ran" in w) // and preview() saw that it is still the screen in front
        wanted.clear(); plain(page(body, script), read = false); log("other apps, no protection, asked for: $wanted")
        for (s in listOf("intent:", "tel:", "market:")) assertTrue("$s was not even tried: $wanted", wanted.any { it.startsWith(s) })
    }

    @Test fun p6_filesBridgeAndStorage() {
        File(app.filesDir, "secret.txt").writeText("TOPSECRET"); val png = File(dir, "p.png").apply { outputStream().use { android.graphics.Bitmap.createBitmap(4, 4, android.graphics.Bitmap.Config.ARGB_8888).compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) } }
        val file = "file://" + File(app.filesDir, "secret.txt").path; val content = FileProvider.getUriForFile(app, "app.tasmeer.multi.files", png).toString()
        val html = page("""<iframe src="$file"></iframe><img src="$content" onload="say('CONTENT')" onerror="say('no content')">""", """
            function t(n, f) { try { var v = f(); say(n + '=' + v) } catch (e) { say(n + ' threw ' + e.name) } }
            var x = new XMLHttpRequest(); x.onload = function () { say('file=' + x.responseText) }; x.onerror = function () { say('no file') }; t('xhr', function () { x.open('GET', '$file'); x.send(); return 'sent' });
            fetch('$file').then(function (r) { return r.text() }).then(function (v) { say('fetched ' + v) }, function () { say('no fetch') });
            var found = []; Object.getOwnPropertyNames(window).forEach(function (n) { try { var v = window[n]; if (v && typeof v == 'object' && v !== window && Object.getOwnPropertyNames(Object.getPrototypeOf(v) || {}).concat(Object.keys(v)).indexOf('secret') >= 0 || (v && v.getClass)) found.push(n) } catch (e) {} });
            say('bridges=[' + found + '] Android=' + typeof window.Android);
            t('local', function () { localStorage.setItem('a', 'KEPT'); return localStorage.getItem('a') }); t('session', function () { sessionStorage.setItem('a', 'KEPT'); return sessionStorage.getItem('a') });
            t('cookie', function () { document.cookie = 'a=KEPT'; return document.cookie }); t('idb', function () { var r = indexedDB.open('a'); r.onsuccess = function () { say('IDB OPEN') }; r.onerror = function () { say('no idb') }; return 'asked' });""")
        val w = preview(html); log("files, bridge, storage, preview: $w")
        for (bad in listOf("TOPSECRET", "CONTENT", "KEPT", "IDB OPEN")) assertFalse("$bad in $w", bad in w)
        assertTrue(w, "bridges=[] Android=undefined" in w)
        val p = plain(html.replace("<body>", "<body>"), base = "file:///android_asset/x.html"); log("files, bridge, storage, no protection: $p")
        for (good in listOf("TOPSECRET", "CONTENT", "KEPT", "IDB OPEN", "Android=object")) assertTrue("without protection $good must be there: $p", good in p)
    }

    /** A page that never lets go of its own process does not take the bar with it. */
    @Test fun p7_aPageThatHangs() {
        val f = File(dir, "page.html").apply { writeText("<p>stuck</p><script>setTimeout(function () { for (;;) {} }, 500)</script>") }
        ActivityScenario.launch(MainActivity::class.java).use { s ->
            s.onActivity { Preview.show(it, FileRef("f", "page.html", "text/html", f.length(), "html"), f) }
            until("it is there") { "PageActivity" in focus() && "page.html" in words() }; Thread.sleep(2_000)
            shell("input keyevent KEYCODE_BACK"); until("closed all the same") { "PageActivity" !in focus() }
        }
    }

    private fun svg(t: Trap) = """<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 200 100" onload="document.getElementById('r').setAttribute('fill','#ff0000');new Image().src='http://${t.at}/onload'">
        <style>@import url(http://${t.at}/import);</style><rect id="r" width="200" height="100" fill="#00ff00"/>
        <image href="http://${t.at}/image" width="10" height="10"/><image xlink:href="file://${app.filesDir}/secret.txt" width="10" height="10"/><use href="http://${t.at}/use#a"/>
        <foreignObject x="0" y="0" width="50" height="50"><iframe xmlns="http://www.w3.org/1999/xhtml" src="http://${t.at}/frame"></iframe></foreignObject>
        <script>document.getElementById('r').setAttribute('fill','#ff0000'); fetch('http://${t.at}/script', { mode: 'no-cors' })</script></svg>"""

    @SuppressLint("SetJavaScriptEnabled")
    @Test fun p8_drawing() {
        fun draw(t: String) = File(dir, "d.svg").apply { File(path + ".png").delete(); writeText(t) }.let { f -> runBlocking { DrawingService.picture(app, f) } }
        Trap().use { t ->
            val png = draw(svg(t)); assertNotNull("it is drawn", png); val b = BitmapFactory.decodeFile(png!!.path)
            assertEquals(2048 to 1024, b.width to b.height); assertEquals("green: no script has painted it red", Color.GREEN, b.getPixel(1500, 700)); Thread.sleep(1_000)
            log("svg, as a picture: ${t.seen()}"); assertTrue(t.seen(), t.nothing)
        }
        Trap().use { t -> inside({ a -> WebView(a).apply { settings.javaScriptEnabled = true; webViewClient = WebViewClient(); loadDataWithBaseURL("http://127.0.0.1/", svg(t), "image/svg+xml", "utf-8", null) } }, read = false)
            log("svg, no protection: ${t.seen()}"); assertEquals(emptySet<String>(), setOf("/onload", "/image", "/script", "/frame", "/import") - t.asked.toSet()) }
        for (broken in listOf("", "<svg", "not a drawing", "<svg xmlns='http://www.w3.org/2000/svg'><rect", "\u0000\u0001")) draw(broken)?.let { f -> val b = BitmapFactory.decodeFile(f.path); f.copyTo(File(app.getExternalFilesDir(null), "broken.png"), true); throw AssertionError("a picture of <$broken>: ${b.width}x${b.height}") }
        val laughs = "<!DOCTYPE svg [<!ENTITY a \"haha\">" + (1..12).joinToString("") { "<!ENTITY a$it \"${"&a${if (it == 1) "" else (it - 1).toString()};".repeat(10)}\">" } + "]><svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 9 9\"><text>&a12;</text></svg>"
        draw(laughs) // whatever comes of it, the next one is drawn
        assertNotNull(draw("""<svg xmlns="http://www.w3.org/2000/svg" width="40" height="80"><circle cx="20" cy="40" r="15" fill="blue"/></svg>"""))
    }

    /** The garbage collector once took a page at work, and a good drawing never came: about one in five here (Dec 27, 2026). */
    @Test fun p9_drawnEveryTimeOnABusyPhone() {
        val busy = java.util.concurrent.atomic.AtomicBoolean(true); val load = List(Runtime.getRuntime().availableProcessors() * 2) { Thread { while (busy.get()) Math.sqrt(it.toDouble()) }.apply { start() } }
        // many shapes, so unpacking it takes a while
        val art = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 180'>" + (1..3000).joinToString("") { "<path d='M${it % 320} 0 C10 ${it % 180} 300 20 ${it % 300} 180' stroke='#257de0' fill='none'/>" } + "</svg>"
        val none = try { (1..15).count { val f = File(dir, "busy$it.svg").apply { File(path + ".png").delete(); writeText(art) }; runBlocking { DrawingService.picture(app, f) } == null } } finally { busy.set(false); load.forEach { it.join() } }
        log("drawn on a busy phone: ${15 - none} of 15"); assertEquals("not drawn", 0, none)
    }
}

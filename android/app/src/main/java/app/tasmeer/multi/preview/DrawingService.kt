package app.tasmeer.multi.preview

import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.os.ParcelFileDescriptor
import android.os.Process
import android.util.Base64
import android.view.View
import android.webkit.WebView
import java.io.File
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Turns an SVG into a PNG, in a process of its own without a network (Dec 27, 2026). The drawing is the background picture of a page without scripts: a picture runs
 * nothing and loads nothing by the web's own rules, and [LockedWeb]'s walls stand around it. The app itself never reads a line of the SVG but its size.
 */
class DrawingService : Service() {
    private val main = Handler(Looper.getMainLooper())
    /** The pages at work. No window holds them, so without this the garbage collector took one of them now and then, and its drawing never came (Dec 27, 2026). */
    private val atWork = HashSet<LockedWeb>()
    override fun onBind(intent: Intent): IBinder = Messenger(Handler(Looper.getMainLooper()) { m -> draw(m.data, m.replyTo); true }).binder

    private fun draw(d: Bundle, to: Messenger) {
        @Suppress("DEPRECATION") val from: ParcelFileDescriptor = d.getParcelable("from")!!
        @Suppress("DEPRECATION") val into: ParcelFileDescriptor = d.getParcelable("into")!!
        val w = d.getInt("w"); val h = d.getInt("h")
        val hung = Runnable { Process.killProcess(Process.myPid()) } // a drawing that never ends would hold up every next one in this process
        main.postDelayed(hung, 10_000)
        fun say(ok: Boolean) { main.removeCallbacks(hung); runCatching { to.send(Message.obtain(null, if (ok) 1 else 0)) } }
        val svg = ParcelFileDescriptor.AutoCloseInputStream(from).use { it.readBytes() }
        // a background and not an <img>: a broken one of those draws a frame, this draws nothing
        val page = "<!doctype html><style>html{height:100%;background:url(data:image/svg+xml;base64,${Base64.encodeToString(svg, Base64.NO_WRAP)}) center/contain no-repeat}</style>"
        LockedWeb.nameFolder()
        lateinit var web: LockedWeb
        web = LockedWeb(this, page.toByteArray(), script = false, onDone = {
            web.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
                override fun onComplete(id: Long) {
                    val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); web.draw(Canvas(b)); atWork -= web; web.destroy()
                    val empty = IntArray(w * h).also { b.getPixels(it, 0, w, 0, 0, w, h) }.all { it == 0 } // a broken picture leaves nothing at all
                    ParcelFileDescriptor.AutoCloseOutputStream(into).use { if (!empty) b.compress(Bitmap.CompressFormat.PNG, 100, it) }
                    say(!empty)
                }
            })
        }, onBroken = { atWork -= web; say(false) })
        atWork += web
        web.setBackgroundColor(Color.TRANSPARENT); web.setLayerType(View.LAYER_TYPE_SOFTWARE, null)
        web.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY)); web.layout(0, 0, w, h)
    }

    companion object {
        const val MAX_SVG = 5L * 1024 * 1024
        private const val SIDE = 2048
        private val one = Mutex()

        /** The picture of an SVG file, kept beside it; null when it cannot be drawn. */
        suspend fun picture(context: Context, svg: File): File? = withContext(Dispatchers.IO) {
            val png = File(svg.path + ".png")
            one.withLock {
                if (png.isFile && png.lastModified() >= svg.lastModified()) return@withLock png
                if (svg.length() > MAX_SVG) return@withLock null
                val (w, h) = sizeOf(svg.inputStream().use { i -> ByteArray(16 * 1024).let { b -> String(b, 0, i.read(b).coerceAtLeast(0)) } })
                val part = File(png.path + ".part")
                val ok = withTimeoutOrNull(15_000) { ask(context.applicationContext, svg, part, w, h) } == true
                if (ok && part.renameTo(png)) png else { part.delete(); null }
            }
        }

        private suspend fun ask(context: Context, svg: File, part: File, w: Int, h: Int): Boolean = suspendCancellableCoroutine { go ->
            val line = object : ServiceConnection {
                private var let = false
                @Synchronized fun end(ok: Boolean) { if (!let) { let = true; context.unbindService(this) }; if (go.isActive) go.resume(ok) }
                override fun onServiceConnected(name: ComponentName, service: IBinder) = try {
                    ParcelFileDescriptor.open(svg, ParcelFileDescriptor.MODE_READ_ONLY).use { from ->
                        ParcelFileDescriptor.open(part, ParcelFileDescriptor.parseMode("wt")).use { into ->
                            Messenger(service).send(Message.obtain().apply {
                                data = Bundle().apply { putParcelable("from", from); putParcelable("into", into); putInt("w", w); putInt("h", h) }
                                replyTo = Messenger(Handler(Looper.getMainLooper()) { m -> end(m.what == 1); true })
                            })
                        }
                    }
                } catch (_: Exception) { end(false) }
                override fun onServiceDisconnected(name: ComponentName) = end(false)
            }
            go.invokeOnCancellation { line.end(false) }
            if (!context.bindService(Intent(context, DrawingService::class.java), line, Context.BIND_AUTO_CREATE)) line.end(false)
        }

        /** Width and height for the PNG, from the first tag alone. Without a size: a square. */
        fun sizeOf(head: String): Pair<Int, Int> {
            val tag = Regex("<svg\\b[^>]*>", RegexOption.IGNORE_CASE).find(head)?.value.orEmpty()
            fun side(n: String) = Regex("\\s$n\\s*=\\s*[\"']\\s*([0-9]{1,6}(?:\\.[0-9]{1,6})?)\\s*(?:px)?\\s*[\"']").find(tag)?.groupValues?.get(1)?.toDoubleOrNull()
            val box = Regex("\\sviewBox\\s*=\\s*[\"']([^\"']{1,200})[\"']").find(tag)?.groupValues?.get(1)?.trim()?.split(Regex("[\\s,]+"))?.mapNotNull { it.toDoubleOrNull() }?.takeIf { it.size == 4 }
            val w = side("width") ?: box?.get(2) ?: 1.0; val h = side("height") ?: box?.get(3) ?: 1.0
            val ratio = (w / h).takeIf { it.isFinite() && it > 0 }?.coerceIn(0.05, 20.0) ?: 1.0
            return if (ratio >= 1) SIDE to (SIDE / ratio).toInt() else (SIDE * ratio).toInt() to SIDE
        }
    }
}

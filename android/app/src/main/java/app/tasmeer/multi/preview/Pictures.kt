package app.tasmeer.multi.preview

import android.content.Context
import android.graphics.ImageDecoder
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import app.tasmeer.multi.core.FileRef
import java.io.File
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

object Pictures {
    /** A few kilobytes can unfold to a picture of gigabytes; more than this is not even begun. */
    private const val MOST = 100_000_000L

    /** An image, or an SVG as the picture [DrawingService] made of it, no larger than [side] either way. null: it cannot be shown. */
    suspend fun load(context: Context, ref: FileRef, file: File, side: Int): ImageBitmap? {
        val f = if (ref.kind == "svg") DrawingService.picture(context, file) ?: return null else file
        return withContext(Dispatchers.IO) {
            try {
                ImageDecoder.decodeBitmap(ImageDecoder.createSource(f)) { d, info, _ ->
                    val w = info.size.width; val h = info.size.height
                    if (w.toLong() * h > MOST) throw IOException("too many pixels")
                    val part = side / maxOf(w, h).toFloat()
                    if (part < 1) d.setTargetSize((w * part).toInt().coerceAtLeast(1), (h * part).toInt().coerceAtLeast(1))
                }.asImageBitmap()
            } catch (_: IOException) { null } catch (_: OutOfMemoryError) { null }
        }
    }
}

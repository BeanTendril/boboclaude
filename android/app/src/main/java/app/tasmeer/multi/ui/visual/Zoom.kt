package app.tasmeer.multi.ui.visual

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.isSpecified
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import app.tasmeer.multi.R
import app.tasmeer.multi.ui.IconAction
import app.tasmeer.multi.ui.Icons
import app.tasmeer.multi.ui.tm

/** How far something is magnified and moved. A place p of it is drawn at p * [scale] + [shift], and it never leaves its frame. */
@Stable
class Zoom(private val most: Float = 12f) {
    var scale by mutableFloatStateOf(1f); private set
    var shift by mutableStateOf(Offset.Zero); private set
    var frame = Size.Zero

    fun by(f: Float, at: Offset = Offset(frame.width / 2, frame.height / 2), move: Offset = Offset.Zero) {
        val next = (scale * f).coerceIn(1f, most); val s = (shift - at) * (next / scale) + at + move
        scale = next; shift = Offset(s.x.coerceIn(frame.width * (1 - next), 0f), s.y.coerceIn(frame.height * (1 - next), 0f))
    }
    fun back(p: Offset) = (p - shift) / scale
}

/** Two fingers magnify and move, one finger moves, two taps magnify and go back, one tap is [onTap] in the drawing's own places. */
fun Modifier.zooming(z: Zoom, onTap: (Offset) -> Unit = {}) = pointerInput(z) {
    awaitEachGesture {
        awaitFirstDown(requireUnconsumed = false); var moved = Offset.Zero; var ours = false
        do {
            val e = awaitPointerEvent(); val two = e.changes.count { it.pressed } > 1; moved += e.calculatePan()
            // one finger on a drawing that is not magnified scrolls the page around it
            if (two || (z.scale > 1.01f && moved.getDistance() > viewConfiguration.touchSlop)) ours = true
            val at = e.calculateCentroid(useCurrent = false)
            if (ours && at.isSpecified) { z.by(e.calculateZoom(), at, e.calculatePan()); e.changes.forEach { if (it.positionChanged()) it.consume() } }
        } while (e.changes.any { it.pressed })
    }
}
    .pointerInput(z, onTap) { detectTapGestures(onDoubleTap = { if (z.scale > 1.01f) z.by(0f) else z.by(3f, it) }, onTap = onTap) }

/** The same without two fingers. */
@Composable
fun ZoomButtons(z: Zoom, modifier: Modifier = Modifier) = Row(modifier.padding(8.dp).clip(RoundedCornerShape(24.dp)).background(tm.raise)) {
    IconAction(Icons.minus, R.string.zoom_out, Modifier.testTag("zoom-out"), enabled = z.scale > 1.01f) { z.by(1 / 1.6f) }
    IconAction(Icons.plus, R.string.zoom_in, Modifier.testTag("zoom-in")) { z.by(1.6f) }
}

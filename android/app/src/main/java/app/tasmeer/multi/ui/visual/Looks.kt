package app.tasmeer.multi.ui.visual

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.unit.dp
import app.tasmeer.multi.ui.tm

private fun list(vararg c: Long) = c.map { Color(0xff000000 or it) }

/**
 * Eight hues in a fixed order (Dec 27, 2026). Worked out, not picked by eye: neighbours stay apart for people who do not see red or green, and each has a contrast
 * of 3 to 1 on the app's background. A ninth series is the first hue again in another fill and line, and every hue has a mark of its own shape, so colour never says it alone.
 */
private val light = list(0x257de0, 0xd9541a, 0x009a7e, 0xb07d00, 0xdc5a95, 0x12761f, 0x6a4ce2, 0xd42f3a)
private val dark = list(0x338ced, 0xe76624, 0x00a888, 0xd28e05, 0xe24d8b, 0x0aac23, 0x9887ef, 0xeb6263)

/** [fill]: 0 full, 1 only its outline, 2 with stripes. */
class Look(val color: Color, val shape: Int, val fill: Int)

@Composable
fun looks(count: Int): List<Look> { val c = if (tm.dark) dark else light; return List(count) { Look(c[it % 8], it % 8, it / 8) } }

/** One of eight shapes around [at], of about the same weight. */
fun mark(shape: Int, at: Offset, r: Float): Path = Path().apply {
    fun line(vararg p: Float) { for (i in p.indices step 2) { val x = at.x + p[i] * r; val y = at.y + p[i + 1] * r; if (i == 0) moveTo(x, y) else lineTo(x, y) }; close() }
    val t = 0.38f
    when (shape) {
        0 -> addOval(androidx.compose.ui.geometry.Rect(at, r))
        1 -> line(-.88f, -.88f, .88f, -.88f, .88f, .88f, -.88f, .88f)
        2 -> line(0f, -1.15f, 1.1f, .85f, -1.1f, .85f)
        3 -> line(0f, -1.25f, 1.25f, 0f, 0f, 1.25f, -1.25f, 0f)
        4 -> line(-t, -1.15f, t, -1.15f, t, -t, 1.15f, -t, 1.15f, t, t, t, t, 1.15f, -t, 1.15f, -t, t, -1.15f, t, -1.15f, -t, -t, -t)
        5 -> line(0f, 1.15f, 1.1f, -.85f, -1.1f, -.85f)
        6 -> line(-1.1f, -.6f, -.6f, -1.1f, 0f, -.5f, .6f, -1.1f, 1.1f, -.6f, .5f, 0f, 1.1f, .6f, .6f, 1.1f, 0f, .5f, -.6f, 1.1f, -1.1f, .6f, -.5f, 0f)
        else -> line(0f, -1.15f, 1.1f, -.35f, .68f, .95f, -.68f, .95f, -1.1f, -.35f)
    }
}

fun DrawScope.drawMark(l: Look, at: Offset, r: Float, ground: Color, ring: Boolean = true) {
    val p = mark(l.shape, at, r)
    if (ring) drawPath(p, ground, style = Stroke(4.dp.toPx(), join = StrokeJoin.Round))
    if (l.fill == 0) drawPath(p, l.color) else { drawPath(p, ground); drawPath(p, l.color, style = Stroke(1.75.dp.toPx())); if (l.fill == 2) drawCircle(l.color, r * .35f, at) }
}

/** The body of a bar or a slice. */
fun DrawScope.drawBody(l: Look, p: Path, ground: Color) {
    if (l.fill == 0) return drawPath(p, l.color)
    val s = 2.dp.toPx(); drawPath(p, l.color.copy(alpha = .16f))
    clipPath(p) {
        drawPath(p, l.color, style = Stroke(s * 2))
        if (l.fill == 2) { val b = p.getBounds(); val gap = 6.dp.toPx(); var x = b.left - b.height; var n = 0; while (x < b.right && n++ < 2000) { drawLine(l.color, Offset(x, b.bottom), Offset(x + b.height, b.top), s * .8f); x += gap } }
    }
}

fun DrawScope.lineOf(l: Look): Stroke {
    val w = 2.dp.toPx()
    return Stroke(w, cap = StrokeCap.Round, join = StrokeJoin.Round, pathEffect = when (l.fill) { 0 -> null; 1 -> PathEffect.dashPathEffect(floatArrayOf(w * 4, w * 3)); else -> PathEffect.dashPathEffect(floatArrayOf(w * .5f, w * 2.5f)) })
}

/** How a series looks, for the legend and beside a picked value. */
@Composable
fun Key(l: Look, kind: Kind) { val ground = tm.bg; Canvas(Modifier.size(14.dp)) {
    if (kind == Kind.bar || kind == Kind.pie) drawBody(l, Path().apply { addRoundRect(androidx.compose.ui.geometry.RoundRect(1f, 1f, size.width - 1f, size.height - 1f, androidx.compose.ui.geometry.CornerRadius(3.dp.toPx()))) }, ground)
    else drawMark(l, center, 4.5.dp.toPx(), ground, ring = false)
} }

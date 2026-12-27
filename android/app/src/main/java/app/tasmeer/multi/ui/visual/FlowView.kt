package app.tasmeer.multi.ui.visual

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.tasmeer.multi.ui.Colors
import app.tasmeer.multi.ui.Type
import app.tasmeer.multi.ui.tm
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin

/** A flow chart, made as small as it must be to fit. [height] null: all the room there is, and [zoom] works. */
@Composable
fun FlowView(f: Flow, height: Dp?, modifier: Modifier = Modifier, zoom: Zoom? = null) {
    val c = tm; val d = LocalDensity.current; val text = rememberTextMeasurer(0)
    val both = remember(f, c, d) {
        fun px(dp: Float) = dp * d.density
        val words = f.nodes.associateWith { n -> text.measure(n.label, Type.control.copy(color = c.fg, textAlign = TextAlign.Center), constraints = Constraints(maxWidth = px(if (n.shape == Shape.diamond) 140f else 180f).toInt())) }
        val notes = f.edges.associateWith { e -> text.measure(e.label, Type.meta.copy(color = c.fg2, textAlign = TextAlign.Center), constraints = Constraints(maxWidth = px(140f).toInt())) }
        fun plan(f: Flow) = FlowLayout.plan(f, { n ->
            val t = words.getValue(n).size; val w = t.width + px(28f); val h = t.height + px(20f)
            // the words of a diamond have to fit in its middle
            if (n.shape == Shape.diamond) t.width * 1.45f + px(36f) to t.height * 1.9f + px(26f) else maxOf(w, px(64f)) to maxOf(h, px(40f))
        }, { e -> if (e.label.isEmpty()) 0f to 0f else notes.getValue(e).size.run { this.width.toFloat() to this.height.toFloat() } }, px(20f), px(34f))
        listOfNotNull(f, if (f.leftToRight) Flow(false, f.nodes, f.edges) else null).map { Drawn(plan(it), words, notes) }
    }
    BoxWithConstraints(modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        val pad = with(d) { 4.dp.toPx() }; val w = constraints.maxWidth.toFloat()
        val most = if (height == null) constraints.maxHeight.toFloat() else with(d) { height.toPx() }
        fun fit(x: Drawn) = minOf(1f, w / (x.plan.w + pad * 2), most / (x.plan.h + pad * 2))
        // from left to right as asked, but on a narrow screen that can be too small to read: then from top to bottom, where that is larger
        val drawn = both[0].takeIf { fit(it) >= .7f } ?: both.maxBy { fit(it) }; val fit = fit(drawn)
        val h = if (height == null) most else (drawn.plan.h + pad * 2) * fit
        val room = Size(w, h); zoom?.frame = room
        Canvas((if (height == null) Modifier.fillMaxSize() else Modifier.fillMaxWidth().height(with(d) { h.toDp() })).then(if (zoom != null) Modifier.zooming(zoom) else Modifier)) {
            clipRect {
                val s = zoom?.scale ?: 1f; val shift = zoom?.shift ?: Offset.Zero
                translate(shift.x + (w - drawn.plan.w * fit) / 2 * s, shift.y + (h - drawn.plan.h * fit) / 2 * s) { scale(fit * s, fit * s, Offset.Zero) { paint(drawn, c) } }
            }
        }
    }
}

private class Drawn(val plan: FlowPlan, val words: Map<Node, TextLayoutResult>, val notes: Map<Edge, TextLayoutResult>)

private fun DrawScope.paint(x: Drawn, c: Colors) {
    val line = 1.5.dp.toPx(); val r = 10.dp.toPx()
    for (way in x.plan.ways) {
        val p = way.points.map { Offset(it.first, it.second) }; val end = p.last(); val a = p[p.size - 2]; val turn = atan2(end.y - a.y, end.x - a.x); val head = 8.dp.toPx()
        // corners a little round; the line ends inside the arrow's head
        val path = Path().apply {
            moveTo(p[0].x, p[0].y)
            for (i in 1 until p.size - 1) {
                fun towards(q: Offset): Offset { val v = q - p[i]; val l = v.getDistance(); return if (l == 0f) p[i] else p[i] + v * (minOf(r, l / 2) / l) }
                val b = towards(p[i - 1]); val e = towards(p[i + 1]); lineTo(b.x, b.y); quadraticTo(p[i].x, p[i].y, e.x, e.y)
            }
            lineTo(end.x - cos(turn) * head * .7f, end.y - sin(turn) * head * .7f)
        }
        drawPath(path, c.fg3, style = Stroke(line, join = StrokeJoin.Round))
        drawPath(Path().apply { moveTo(end.x, end.y); for (s in listOf(.42f, -.42f)) lineTo(end.x - cos(turn + s) * head, end.y - sin(turn + s) * head); close() }, c.fg3)
    }
    for (n in x.plan.nodes) {
        val at = Offset(n.x - n.w / 2, n.y - n.h / 2); val size = Size(n.w, n.h)
        if (n.node.shape == Shape.diamond) {
            val p = Path().apply { moveTo(n.x, at.y); lineTo(at.x + n.w, n.y); lineTo(n.x, at.y + n.h); lineTo(at.x, n.y); close() }
            drawPath(p, c.bubble); drawPath(p, c.fg3, style = Stroke(line, join = StrokeJoin.Round))
        } else {
            val round = CornerRadius(if (n.node.shape == Shape.round) minOf(n.h / 2, 24.dp.toPx()) else 6.dp.toPx())
            drawRoundRect(c.bubble, at, size, round); drawRoundRect(c.fg3, at, size, round, style = Stroke(line))
        }
        val t = x.words.getValue(n.node); drawText(t, topLeft = Offset(n.x - t.size.width / 2, n.y - t.size.height / 2))
    }
    for (way in x.plan.ways) if (way.edge.label.isNotEmpty()) {
        val t = x.notes.getValue(way.edge); val at = Offset(way.labelAt.first - t.size.width / 2, way.labelAt.second - t.size.height / 2); val m = 3.dp.toPx()
        drawRoundRect(c.bg, at - Offset(m, 0f), Size(t.size.width + m * 2, t.size.height.toFloat()), CornerRadius(m)); drawText(t, topLeft = at)
    }
}

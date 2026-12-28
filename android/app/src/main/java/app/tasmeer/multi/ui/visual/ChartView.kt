package app.tasmeer.multi.ui.visual

import android.icu.text.CompactDecimalFormat
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toSize
import app.tasmeer.multi.ui.Colors
import app.tasmeer.multi.ui.Type
import app.tasmeer.multi.ui.tm
import java.util.Locale
import kotlin.math.PI
import kotlin.math.atan2

/** One value where it is drawn. */
private class Spot(val pick: Pick, val at: Offset, val bar: Rect?)

private class Paints(val c: Colors, val looks: List<Look>, val text: TextMeasurer, val d: Density, val say: Say, val locale: Locale) {
    val style = Type.meta.copy(color = c.fg2)
    fun write(s: String, max: Int = Constraints.Infinity, st: TextStyle = style) = text.measure(s, st, TextOverflow.Ellipsis, softWrap = false, maxLines = 1, constraints = Constraints(maxWidth = max.coerceAtLeast(0)))
    fun px(dp: Float) = dp * d.density
    fun tick(v: Double): String = if (kotlin.math.abs(v) in 1e5..1e14) CompactDecimalFormat.getInstance(locale, CompactDecimalFormat.CompactStyle.SHORT).apply { maximumFractionDigits = 2 }.format(v) else say.number(v)
}

/** The slices of a pie: at most eight, the smallest ones together in the last. [at] is null for those. [look]: a slice keeps its colour when others are filtered away. */
class Slice(val at: Int?, val share: Double, val count: Int, val look: Int)
fun slices(points: List<IndexedValue<Point>>, whole: Int): List<Slice> {
    val top = points.maxOfOrNull { it.value.y } ?: 0.0; if (top <= 0) return emptyList()
    val all = points.filter { it.value.y > 0 }; val sum = all.sumOf { it.value.y / top } // by the largest first: the plain sum may be longer than a number can be
    val own = if (all.size <= 8) all else all.sortedByDescending { it.value.y }.take(7).let { big -> all.filter { it in big } }
    val rest = all.size - own.size
    return own.mapIndexed { i, q -> Slice(q.index, q.value.y / top / sum, 1, if (whole <= 8) q.index else i) } + if (rest > 0) listOf(Slice(null, (all - own.toSet()).sumOf { it.value.y / top } / sum, rest, -1)) else emptyList()
}

/** Everything of one picture of a chart: worked out once for its size, its values and its zoom, then drawn and asked where a finger is. */
private class Plot(val v: Chart, val shown: List<List<IndexedValue<Point>>>, val size: Size, val p: Paints, scale: Float, shift: Offset) {
    val spots = ArrayList<Spot>()
    val area: Rect
    private val yTicks: List<Pair<Float, TextLayoutResult>>; private val xTicks: List<Pair<Float, TextLayoutResult>>
    private val base: Float; private val bySeries: List<List<Spot>>

    init {
        val all = shown.flatMap { s -> s.map { it.value } }
        val bars = v.kind == Kind.bar; val zero = bars || v.kind == Kind.area
        val line = p.write("0").size.height.toFloat()
        val rows = ((size.height - line * 2) / (line * 2.4f)).toInt().coerceIn(1, 8)
        val y = Axis.numbers(all.minOfOrNull { it.y } ?: 0.0, all.maxOfOrNull { it.y } ?: 1.0, rows, zero)
        val yy = if (v.kind == Kind.scatter) scale else 1f; val dy = if (v.kind == Kind.scatter) shift.y else 0f
        val labels = y.ticks.map { it to p.write(p.tick(it), (size.width * .3f).toInt()) }
        val left = (labels.maxOfOrNull { it.second.size.width } ?: 0) + p.px(8f)
        area = Rect(left, line / 2 + p.px(4f), maxOf(size.width - p.px(8f), left + 1), maxOf(size.height - line - p.px(8f), line + 1))
        val h = area.height * yy; val w = area.width * scale
        fun py(n: Double) = area.top + h * (1 - y.share(n)) + dy
        yTicks = labels.map { (t, l) -> py(t) to l }.filter { it.first in area.top - 1..area.bottom + 1 }
        base = py(0.0.coerceIn(y.lo, y.hi))

        val left0 = area.left + shift.x; val r = v.xType
        if (bars || r == XType.category) {
            // each different x has a band of its own
            val places = LinkedHashMap<Any, Int>(); val key = { q: Point -> if (r == XType.category) q.word else q.at }
            (if (r == XType.category) all.map(key) else all.sortedBy { it.at }.map(key)).forEach { places.getOrPut(it) { places.size } }
            val band = w / places.size.coerceAtLeast(1)
            fun mid(i: Int) = left0 + band * (i + .5f)
            if (bars) {
                // one series can have several values at one x (such as one for each system): they stand side by side, not on each other
                val wide = shown.map { s -> s.groupingBy { key(it.value) }.eachCount().values.maxOrNull() ?: 0 }; val slots = wide.sum().coerceAtLeast(1)
                val slot = minOf(band * .8f / slots, p.px(44f)); val gap = if (slot > p.px(5f)) p.px(2f) else 0f
                var before = 0
                bySeries = shown.mapIndexed { s, points ->
                    val seen = HashMap<Any, Int>()
                    points.map { (i, q) ->
                        val k = seen.merge(key(q), 1, Int::plus)!! - 1; val x = mid(places.getValue(key(q))) + (before + k - slots / 2f) * slot; val top = py(q.y)
                        Spot(Pick(s, i), Offset(x + slot / 2, top), Rect(x + gap / 2, minOf(top, base), maxOf(x + slot - gap / 2, x + gap / 2 + 1), maxOf(top, base)))
                    }.also { before += wide[s] }
                }
            } else bySeries = shown.mapIndexed { s, points -> points.map { (i, q) -> Spot(Pick(s, i), Offset(mid(places.getValue(key(q))), py(q.y)), null) }.sortedBy { it.at.x } }
            // as many words as there is room for
            val words = { a: Any -> if (a is String) a else (a as Double).let { if (r == XType.time) p.say.time(it) else p.tick(it) } }
            val first = ((area.left - left0) / band).toInt().coerceIn(0, places.size); val last = ((area.right - left0) / band).toInt().coerceIn(0, places.size - 1)
            val seen = places.keys.toList().let { if (it.isEmpty()) it else it.subList(first.coerceAtMost(it.size), last + 1) }
            val widest = seen.take(60).maxOfOrNull { p.write(words(it)).size.width } ?: 0
            // a name cut short says more than a bar with no name
            val every = if (r == XType.category && band >= p.px(44f) * p.d.fontScale) 1 else kotlin.math.ceil((minOf(widest.toFloat(), p.px(96f)) + p.px(8f)) / band).toInt().coerceAtLeast(1)
            xTicks = seen.mapIndexedNotNull { i, a -> (first + i).takeIf { it % every == 0 }?.let { mid(it) to p.write(words(a), (band * every - p.px(6f)).toInt()) } }
        } else {
            val lo = all.minOfOrNull { it.at } ?: 0.0; val hi = all.maxOfOrNull { it.at } ?: 1.0
            val side = if (v.kind == Kind.scatter) p.px(8f) else p.px(4f) * scale.coerceAtMost(1f)
            val whole = Axis(lo, hi, emptyList())
            fun px(n: Double) = left0 + side + (w - 2 * side) * whole.share(n)
            fun at(x: Float): Double = ((x - left0 - side) / (w - 2 * side)).toDouble().coerceIn(0.0, 1.0).let { f -> lo * (1 - f) + hi * f }
            bySeries = shown.mapIndexed { s, points -> points.map { (i, q) -> Spot(Pick(s, i), Offset(px(q.at), py(q.y)), null) }.let { l -> if (v.kind == Kind.scatter) l else l.sortedBy { it.at.x } } }
            val a = at(area.left); val b = at(area.right); val room = if (r == XType.time) 76f else 40f
            val x = Axis.between(a, b, (area.width / (p.px(room) * p.d.fontScale)).toInt().coerceIn(1, 8), r == XType.time)
            var free = Float.NEGATIVE_INFINITY
            xTicks = x.ticks.map { px(it) to p.write(if (r == XType.time) p.say.time(it, x.pattern) else p.tick(it), (area.width * .6f).toInt()) }
                .filter { (at, l) -> (at in area.left - 1..area.right + 1 && at - l.size.width / 2 > free).also { if (it) free = at + l.size.width / 2 + p.px(6f) } }
        }
        bySeries.forEach { spots += it }
    }

    fun DrawScope.paint(pick: Pick?) {
        for ((y, l) in yTicks) { drawLine(p.c.line2, Offset(area.left, y), Offset(area.right, y), 1.dp.toPx()); drawText(l, topLeft = Offset(area.left - 8.dp.toPx() - l.size.width, y - l.size.height / 2)) }
        for ((x, l) in xTicks) drawText(l, topLeft = Offset((x - l.size.width / 2).coerceIn(0f, maxOf(0f, size.width - l.size.width)), area.bottom + 6.dp.toPx()))
        val chosen = spots.find { it.pick == pick }
        clipRect(area.left - 1, area.top - 6.dp.toPx(), area.right + 6.dp.toPx(), area.bottom + 1) {
            if (chosen != null && chosen.bar == null) drawLine(p.c.fg3, Offset(chosen.at.x, area.top), Offset(chosen.at.x, area.bottom), 1.dp.toPx())
            bySeries.forEachIndexed { i, s -> if (s.isNotEmpty()) series(s, p.looks[i]) }
            if (v.kind == Kind.bar || v.kind == Kind.area) drawLine(p.c.fg3, Offset(area.left, base), Offset(area.right, base), 1.dp.toPx())
            if (chosen != null) {
                if (chosen.bar != null) drawPath(body(chosen.bar), p.c.fg, style = Stroke(2.dp.toPx(), join = StrokeJoin.Round))
                else { drawCircle(p.c.fg, 10.dp.toPx(), chosen.at, style = Stroke(2.dp.toPx())); drawMark(p.looks[chosen.pick.series], chosen.at, 5.dp.toPx(), p.c.bg) }
            }
        }
    }

    private fun DrawScope.series(s: List<Spot>, l: Look) {
        val inside = s.filter { it.at.x > area.left - 20 && it.at.x < area.right + 20 }
        when (v.kind) {
            Kind.bar -> {
                inside.forEach { drawBody(l, body(it.bar!!), p.c.bg) }
                // a number on its bar where all of them have room
                if (spots.size <= 12) for (b in inside) { val t = p.write(p.say.number(v.series[b.pick.series].points[b.pick.point].y)); val y = if (b.at.y > base) b.bar!!.bottom + 1.dp.toPx() else b.bar!!.top - t.size.height - 1.dp.toPx(); if (t.size.width <= b.bar.width + 6.dp.toPx() && y > area.top - 7.dp.toPx() && y + t.size.height <= area.bottom + 1) drawText(t, topLeft = Offset(b.at.x - t.size.width / 2, y)) }
            }
            Kind.scatter -> { val many = spots.size > 400; for (b in inside) drawMark(l, b.at, (if (many) 3f else 4.5f).dp.toPx(), p.c.bg, ring = !many) }
            else -> {
                val path = Path(); s.forEachIndexed { i, b -> if (i == 0) path.moveTo(b.at.x, b.at.y) else path.lineTo(b.at.x, b.at.y) }
                if (v.kind == Kind.area) drawPath(Path().apply { addPath(path); lineTo(s.last().at.x, base); lineTo(s[0].at.x, base); close() }, l.color.copy(alpha = .16f))
                drawPath(path, l.color, style = lineOf(l))
                // where the dots would be a second line, a few of them still tell the series apart
                val every = kotlin.math.ceil(inside.size * 26.dp.toPx() / area.width).toInt().coerceAtLeast(1)
                inside.forEachIndexed { i, b -> if (i % every == 0) drawMark(l, b.at, 4.dp.toPx(), p.c.bg) }
            }
        }
    }

    /** Round at the end of the value, straight on the line it stands on. */
    private fun body(r: Rect) = Path().apply {
        val c = CornerRadius(minOf(p.px(4f), r.width / 2, r.height)); val o = CornerRadius.Zero; val up = r.bottom <= base + 1
        addRoundRect(if (up) RoundRect(r, c, c, o, o) else RoundRect(r, o, o, c, c))
    }

    /** Beside a bar counts as on it; a dot has to be near. */
    fun near(at: Offset): Pick? {
        if (at.y > size.height || spots.isEmpty()) return null
        val s = spots.minBy { if (it.bar != null) kotlin.math.abs(it.at.x - at.x) else (it.at - at).run { x * x + y * y } }
        return s.pick.takeIf { v.kind != Kind.scatter || (s.at - at).getDistance() < p.px(36f) }
    }
}

private class Pie(val slices: List<Slice>, size: Size, val p: Paints) {
    val r = minOf(size.width, size.height) / 2 - p.px(4f); val mid = Offset(size.width / 2, size.height / 2)
    fun DrawScope.paint(pick: Pick?) {
        if (r <= 0) return
        var from = -90f
        slices.forEach { s ->
            val sweep = (s.share * 360).toFloat(); val on = pick != null && s.at == pick.point
            val path = Path().apply { if (sweep > 359.9f) addOval(Rect(mid, r)) else { moveTo(mid.x, mid.y); arcTo(Rect(mid, r), from, sweep, false); close() } }
            drawBody(if (s.at == null) Look(p.c.fg3, 0, 0) else p.looks[s.look], path, p.c.bg)
            drawPath(path, p.c.bg, style = Stroke(2.dp.toPx(), join = StrokeJoin.Round))
            if (on) drawPath(path, p.c.fg, style = Stroke(2.5.dp.toPx(), join = StrokeJoin.Round))
            from += sweep
        }
    }
    fun near(at: Offset): Pick? {
        val d = at - mid; if (d.getDistance() > r + p.px(12f)) return null
        var turn = (atan2(d.y, d.x) / (2 * PI) + .25).let { if (it < 0) it + 1 else it }
        return slices.firstOrNull { s -> (turn < s.share).also { if (!it) turn -= s.share } }?.at?.let { Pick(0, it) }
    }
}

/** The drawing of a chart without its words. [zoom]: only in full screen; there the axes stay and the values move. */
@Composable
fun ChartView(v: Chart, shown: List<List<IndexedValue<Point>>>, pick: Pick?, onPick: (Pick?) -> Unit, modifier: Modifier, zoom: Zoom? = null) {
    val locale = LocalConfiguration.current.locales[0]; val c = tm; val density = LocalDensity.current; val text = rememberTextMeasurer(64); val looks = looks(maxOf(v.series.size, 8))
    val p = remember(c, density, locale, text) { Paints(c, looks, text, density, Say(locale), locale) }
    var size by remember { mutableStateOf(IntSize.Zero) }
    val scale = zoom?.scale ?: 1f; val shift = zoom?.shift ?: Offset.Zero
    if (size.width < 40 || size.height < 40) { Canvas(modifier.onSizeChanged { size = it }) {}; return }
    val plot = if (v.kind == Kind.pie) null else remember(v, shown, size, p, scale, shift) { Plot(v, shown, size.toSize(), p, scale, shift) }
    val pie = if (v.kind == Kind.pie) remember(v, shown, size, p) { Pie(slices(shown[0], v.series[0].points.size), size.toSize(), p) } else null
    // the finger is asked against the newest picture without starting the gesture anew
    val hit by androidx.compose.runtime.rememberUpdatedState { at: Offset -> onPick(if (pie != null) pie.near(zoom?.back(at) ?: at) else plot!!.near(at)) }
    val touch = if (zoom != null) Modifier.zooming(zoom.also { it.frame = if (plot != null) plot.area.size else size.toSize() }, remember { { at: Offset -> hit(at) } }) else Modifier.pointerInput(Unit) { detectTapGestures { hit(it) } }
    Canvas(modifier.onSizeChanged { size = it }.then(touch)) {
        if (plot != null) with(plot) { paint(pick) }
        else clipRect { drawContext.transform.run { translate(shift.x, shift.y); scale(scale, scale, Offset.Zero) }; with(pie!!) { paint(pick) } }
    }
}

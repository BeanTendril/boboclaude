package app.tasmeer.multi.ui.visual

import java.text.NumberFormat
import java.time.DateTimeException
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.math.BigDecimal
import java.math.MathContext
import java.util.Locale
import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// A chart or flow chart (`tmviz` 1), Dec 27, 2026; docs/visuals.md. The rules are those of src/mobile/visual.js, all of them once more: in a chat the PC
// has checked the file, but one opened from the list of files comes as Claude wrote it. No Android in here, so it is tested on the PC.

enum class Kind { bar, line, area, scatter, pie }
enum class XType { category, number, time }
enum class Shape { box, round, diamond }

/** [word] is the x of a category; [at] that of a number, or of a time in milliseconds since 1970. */
class Point(val word: String, val at: Double, val y: Double, val note: String, val tags: Map<String, String>)
class Series(val name: String, val points: List<Point>)
class Chart(val kind: Kind, val xLabel: String, val xType: XType, val yLabel: String, val unit: String, val series: List<Series>)
class Node(val id: String, val label: String, val shape: Shape)
class Edge(val from: String, val to: String, val label: String)
class Flow(val leftToRight: Boolean, val nodes: List<Node>, val edges: List<Edge>)
sealed interface Control { val label: String }
class Filter(val tag: String, override val label: String) : Control
class Range(val onX: Boolean, override val label: String) : Control
class Visual(val title: String, val summary: String, val chart: Chart?, val flow: Flow?, val controls: List<Control>, val ask: String)

/** [visual] is null when a rule is broken; [summary] is what the file says about itself, when that could be read. */
class Parsed(val visual: Visual?, val summary: String)

object Tmviz {
    const val MAX_BYTES = 256 * 1024
    private const val SERIES = 20; private const val POINTS = 5000; private const val NODES = 200; private const val EDGES = 400
    private const val TEXT = 300; private const val CONTROLS = 8; private const val TAGS = 20; private const val DEEP = 32

    private class Bad : Exception() { override fun fillInStackTrace() = this }
    private fun bad(): Nothing = throw Bad()

    private val invisible = Regex("[\\u0000-\\u0009\\u000b-\\u001f\\u007f-\\u009f\\u200b\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]")
    private val number = Regex("-?\\d+(\\.\\d+)?([eE][+-]?\\d+)?") // Kotlin would also take NaN, 0x1p3 and 1f
    private val date = Regex("(\\d{4}-\\d\\d)(-\\d\\d)?(T\\d\\d:\\d\\d(:\\d\\d(\\.\\d+)?)?(Z|[+-]\\d\\d:\\d\\d)?)?")

    /** The file as it lies on the PC. */
    fun read(raw: String): Parsed {
        if (raw.length > MAX_BYTES || raw.toByteArray().size > MAX_BYTES || tooDeep(raw)) return Parsed(null, "")
        val o = try { Json.parseToJsonElement(raw.removePrefix("\ufeff")) } catch (_: SerializationException) { null }
        return if (o is JsonObject) read(o) else Parsed(null, "")
    }

    fun read(o: JsonObject): Parsed {
        val summary = (o["summary"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.take(TEXT)?.replace(invisible, "")?.trim().orEmpty()
        return try { Parsed(visual(o), summary) } catch (_: Bad) { Parsed(null, summary) }
    }

    /** The reader of JSON goes one call deeper for each bracket; nothing of ours is deeper than eight. */
    private fun tooDeep(s: String): Boolean {
        var deep = 0; var quoted = false; var i = 0
        while (i < s.length) {
            when (s[i]) {
                '\\' -> if (quoted) i++
                '"' -> quoted = !quoted
                '{', '[' -> if (!quoted && ++deep > DEEP) return true
                '}', ']' -> if (!quoted) deep--
            }
            i++
        }
        return false
    }

    private fun obj(v: JsonElement?) = v as? JsonObject ?: bad()
    private fun text(v: JsonElement?, need: Boolean = false): String {
        if (v == null || v is JsonNull) return if (need) bad() else ""
        val s = (v as? JsonPrimitive)?.takeIf { it.isString }?.content ?: bad()
        if (s.length > TEXT) bad()
        return s.replace(invisible, "").trim().also { if (need && it.isEmpty()) bad() }
    }
    private fun numberOrNull(v: JsonElement?): Double? = (v as? JsonPrimitive)?.takeIf { !it.isString && number.matches(it.content) }?.content?.toDouble()
    private fun number(v: JsonElement?) = numberOrNull(v)?.takeIf { it.isFinite() } ?: bad()
    /** Words, or a number or yes and no written as words. */
    private fun words(v: JsonElement?): String {
        if (v is JsonPrimitive && v !is JsonNull && !v.isString) return if (v.content == "true" || v.content == "false") v.content else plain(number(v))
        return text(v, true)
    }
    private fun list(v: JsonElement?, max: Int, min: Int = 0) = (v as? JsonArray ?: bad()).also { if (it.size !in min..max) bad() }
    private inline fun <reified T : Enum<T>> one(v: JsonElement?, first: T?): T {
        if (v == null) return first ?: bad()
        val s = (v as? JsonPrimitive)?.takeIf { it.isString }?.content
        return enumValues<T>().find { it.name == s } ?: bad()
    }

    private fun visual(o: JsonObject): Visual {
        if (numberOrNull(o["tmviz"]) != 1.0) bad()
        val title = text(o["title"]); val summary = text(o["summary"], true)
        if (("chart" in o) == ("flow" in o)) bad()
        val chart = if ("chart" in o) chart(obj(o["chart"])) else null
        val controls = if (chart != null && "controls" in o) list(o["controls"], CONTROLS).map { control(obj(it), chart) } else emptyList()
        return Visual(title, summary, chart, if (chart == null) flow(obj(o["flow"])) else null, controls, text(o["ask"]))
    }

    private fun chart(c: JsonObject): Chart {
        val kind = one<Kind>(c["type"], null)
        val x = c["x"] as? JsonObject; val y = c["y"] as? JsonObject
        val type = one(x?.get("type"), XType.category)
        val xLabel = text(x?.get("label")); val yLabel = text(y?.get("label")); val unit = text(y?.get("unit"))
        var points = 0
        val series = list(c["series"], SERIES, 1).map { e ->
            val s = obj(e); val l = list(s["points"], POINTS)
            points += l.size; if (points > POINTS) bad()
            Series(text(s["name"]), l.map { point(obj(it), type, kind) })
        }
        if (points == 0 || (kind == Kind.pie && series.size > 1)) bad()
        return Chart(kind, xLabel, type, yLabel, unit, series)
    }

    private fun point(p: JsonObject, type: XType, kind: Kind): Point {
        val x = p["x"]
        val at = when (type) {
            XType.category -> Double.NaN
            XType.number -> number(x)
            XType.time -> numberOrNull(x)?.also { if (!(kotlin.math.abs(it) <= 8.64e15)) bad() } ?: time((x as? JsonPrimitive)?.takeIf { it.isString }?.content ?: bad())
        }
        val y = number(p["y"]); if (kind == Kind.pie && y < 0) bad()
        val tags = if ("tags" in p) obj(p["tags"]).also { if (it.size > TAGS) bad() }.entries.associate { (k, v) -> text(JsonPrimitive(k), true) to words(v) } else emptyMap()
        return Point(if (type == XType.category) words(x).also { if ((x as JsonPrimitive).content in listOf("true", "false") && !x.isString) bad() } else "", at, y, text(p["note"]), tags)
    }

    private fun time(s: String): Double {
        val m = date.matchEntire(s) ?: bad(); val (month, day, clock) = m.destructured; val zone = m.groupValues[6]
        val whole = month + day.ifEmpty { "-01" } + clock
        return try {
            when {
                clock.isEmpty() -> LocalDate.parse(whole).atStartOfDay(ZoneOffset.UTC).toInstant()
                zone.isEmpty() -> LocalDateTime.parse(whole).atZone(ZoneId.systemDefault()).toInstant() // as JavaScript on the PC reads it: the clock on the wall
                else -> OffsetDateTime.parse(whole).toInstant()
            }.toEpochMilli().toDouble()
        } catch (_: DateTimeException) { bad() }
    }

    private fun control(c: JsonObject, chart: Chart): Control {
        val label = text(c["label"])
        return when ((c["type"] as? JsonPrimitive)?.takeIf { it.isString }?.content) {
            "filter" -> { val tag = text(c["tag"], true); if (chart.series.none { s -> s.points.any { tag in it.tags } }) bad(); Filter(tag, label) }
            "range" -> { val axis = (c["axis"] as? JsonPrimitive)?.takeIf { it.isString }?.content; if ((axis != "x" && axis != "y") || (axis == "x" && chart.xType == XType.category)) bad(); Range(axis == "x", label) }
            else -> bad()
        }
    }

    private fun flow(f: JsonObject): Flow {
        val ids = HashSet<String>()
        val nodes = list(f["nodes"], NODES, 1).map { e -> val n = obj(e); val id = text(n["id"], true); if (!ids.add(id)) bad(); Node(id, text(n["label"]).ifEmpty { id }, one(n["shape"], Shape.box)) }
        val edges = if ("edges" in f) list(f["edges"], EDGES).map { e ->
            val o = obj(e); val from = text(o["from"], true); val to = text(o["to"], true); if (from !in ids || to !in ids) bad(); Edge(from, to, text(o["label"]))
        } else emptyList()
        val way = f["direction"]
        val name = (way as? JsonPrimitive)?.takeIf { it.isString }?.content
        if (way != null && name != "TB" && name != "LR") bad()
        return Flow(name == "LR", nodes, edges)
    }

    /** A number as JavaScript writes it into words: 1, not 1.0. */
    private fun plain(d: Double) = if (d == Math.rint(d) && kotlin.math.abs(d) < 1e15) d.toLong().toString() else d.toString()
}

/** One value of a chart: which series, and which of its points. */
@Serializable
data class Pick(val series: Int, val point: Int)

/** What the person set: for each control by its place in the list a tag, or the two ends of a range; and the picked value. */
@Serializable
data class Choice(val tags: Map<Int, String> = emptyMap(), val ends: Map<Int, List<Double>> = emptyMap(), val pick: Pick? = null) {
    val all get() = tags.isEmpty() && ends.isEmpty()
}

fun Visual.tagsOf(f: Filter): List<String> = chart!!.series.flatMapTo(LinkedHashSet()) { s -> s.points.mapNotNull { it.tags[f.tag] } }.toList()

fun Visual.endsOf(r: Range): Pair<Double, Double> {
    val all = chart!!.series.flatMap { s -> s.points.map { if (r.onX) it.at else it.y } }
    return all.min() to all.max()
}

/** The points left, each series at its old place and each point under its old number, so colours and picks stay what they were. */
fun Visual.shown(c: Choice): List<List<IndexedValue<Point>>> = chart!!.series.map { s ->
    s.points.withIndex().filter { (_, p) ->
        c.tags.all { (i, v) -> p.tags[(controls.getOrNull(i) as? Filter ?: return@all true).tag] == v } &&
            c.ends.all { (i, e) -> val r = controls.getOrNull(i) as? Range ?: return@all true; e.size != 2 || (if (r.onX) p.at else p.y).let { it >= e[0] && it <= e[1] } }
    }
}

/** The question for a picked value. Each place is filled in once: a series called "{x}" stays a name. */
fun fill(ask: String, series: String, x: String, y: String) = Regex("\\{(series|x|y)\\}").replace(ask) { when (it.groupValues[1]) { "series" -> series; "x" -> x; else -> y } }

/** Numbers and times in the person's own language. Times are shown in UTC, as the contract gives them. */
class Say(private val locale: Locale) {
    fun number(d: Double): String {
        val size = kotlin.math.abs(d)
        if (size != 0.0 && (size >= 1e15 || size < 1e-6)) return String.format(locale, "%.3g", d)
        // twelve digits: 0.1 + 0.2 is 0.3 here
        val n = BigDecimal(d).round(MathContext(12)).stripTrailingZeros()
        return NumberFormat.getNumberInstance(locale).apply { maximumFractionDigits = 20 }.format(n)
    }
    fun time(ms: Double, pattern: String? = null): String {
        val t = Instant.ofEpochMilli(ms.toLong()).atOffset(ZoneOffset.UTC)
        val day = t.toLocalTime().toSecondOfDay() == 0
        return DateTimeFormatter.ofPattern(pattern ?: if (day) "d MMM uuuu" else if (t.second == 0) "d MMM uuuu HH:mm" else "d MMM uuuu HH:mm:ss", locale).format(t)
    }
    fun x(c: Chart, p: Point) = when (c.xType) { XType.category -> p.word; XType.number -> number(p.at); XType.time -> time(p.at) }
    fun y(c: Chart, p: Point) = number(p.y) + if (c.unit.isEmpty()) "" else if (c.unit == "%") "%" else " " + c.unit
}

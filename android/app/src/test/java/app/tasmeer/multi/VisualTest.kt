package app.tasmeer.multi

import app.tasmeer.multi.ui.visual.*
import java.io.File
import java.util.Locale
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class VisualTest {
    private fun fixture(n: String) = Tmviz.read(File("../../test/fixtures/tmviz/$n.tmviz.json").readText()).visual!!
    private fun chart(points: String = """[{"x":"a","y":1}]""", type: String = "bar", x: String = """{"type":"category"}""", more: String = "") =
        """{"tmviz":1,"summary":"s","chart":{"type":"$type","x":$x,"series":[{"name":"n","points":$points}]}$more}"""
    private fun flow(f: String) = """{"tmviz":1,"summary":"s","flow":$f}"""
    private fun ok(s: String) = assertNotNull(s.take(200), Tmviz.read(s).visual)
    private fun no(s: String) = assertNull(s.take(200), Tmviz.read(s).visual)

    @Test fun theThreeExamples() {
        val bar = fixture("bar-filter")
        assertEquals(Kind.bar, bar.chart!!.kind); assertEquals(listOf("Linux", "Windows"), bar.chart.series.map { it.name })
        assertEquals("cold cache", bar.chart.series[0].points[2].note); assertEquals("s", bar.chart.unit)
        assertEquals(2, fixture("scatter-range").controls.size)
        val flow = fixture("flow").flow!!
        assertEquals(5, flow.nodes.size); assertEquals(Shape.diamond, flow.nodes[2].shape); assertFalse(flow.leftToRight)
    }

    @Test fun whatMayBeLeftOut() {
        ok("""{"tmviz":1,"summary":"s","chart":{"type":"pie","series":[{"points":[{"x":"a","y":1}]}]}}""")
        val f = Tmviz.read(flow("""{"nodes":[{"id":"a"}]}""")).visual!!.flow!!
        assertEquals("a", f.nodes[0].label); assertEquals(Shape.box, f.nodes[0].shape)
        val p = Tmviz.read(chart("""[{"x":2026,"y":1,"tags":{"n":3,"b":true,"f":1.5}}]""")).visual!!.chart!!.series[0].points[0]
        assertEquals("2026", p.word); assertEquals(mapOf("n" to "3", "b" to "true", "f" to "1.5"), p.tags)
        ok("\ufeff" + chart()) // the mark some editors put in front
        assertEquals("ab", Tmviz.read(chart("""[{"x":"a\u202eb","y":1}]""")).visual!!.chart!!.series[0].points[0].word) // signs that turn text around
    }

    @Test fun brokenRules() {
        for (s in listOf("", "null", "[]", "{", "1", """{"tmviz":1}""", """{"tmviz":2,"summary":"s","flow":{"nodes":[{"id":"a"}]}}""", """{"tmviz":"1","summary":"s","flow":{"nodes":[{"id":"a"}]}}""",
            """{"tmviz":1,"summary":"","flow":{"nodes":[{"id":"a"}]}}""", """{"tmviz":1,"summary":"s"}""", chart(more = ""","flow":{"nodes":[{"id":"a"}]}"""), chart(more = ""","flow":null"""),
            chart(type = "map"), chart("[]"), chart("{}"), chart("[1]"), chart("""[{"x":null,"y":1}]"""), chart("""[{"x":true,"y":1}]"""), chart("""[{"x":{},"y":1}]"""),
            chart("""[{"x":"a","y":1,"note":7}]"""), chart("""[{"x":"a","y":1,"tags":[]}]"""), chart("""[{"x":"a","y":1,"tags":{"k":null}}]"""), chart("""[{"x":"a","y":-1}]""", "pie"),
            chart(x = """{"type":null}"""), chart(x = """{"type":"log"}"""), chart(more = ""","controls":{}"""), chart(more = ""","controls":[{"type":"filter","tag":"os"}]"""),
            chart(more = ""","controls":[{"type":"range","axis":"x"}]"""), chart(more = ""","controls":[{"type":"range","axis":"z"}]"""), chart(more = ""","ask":["x"]"""),
            """{"tmviz":1,"summary":"s","chart":{"type":"pie","series":[{"points":[{"x":"a","y":1}]},{"points":[]}]}}""",
            flow("{}"), flow("""{"nodes":[]}"""), flow("""{"nodes":[{"id":"a"},{"id":"a"}]}"""), flow("""{"nodes":[{"id":"a"}],"edges":[{"from":"a","to":"b"}]}"""),
            flow("""{"nodes":[{"id":"a","shape":"star"}]}"""), flow("""{"nodes":[{"id":"a"}],"direction":"RL"}"""), flow("""{"nodes":[{"id":"\u200b"}]}"""))) no(s)
        assertEquals("what it says", Tmviz.read("""{"tmviz":9,"summary":" what it says "}""").summary)
    }

    @Test fun notANumber() {
        for (y in listOf("NaN", "Infinity", "-Infinity", "1e999", "-1e999", "\"41\"", "null", "true", "0x10", "1f", "[1]", "{}")) { no(chart("""[{"x":"a","y":$y}]""")); no(chart("""[{"x":$y,"y":1}]""", "scatter", """{"type":"number"}""")) }
        ok(chart("""[{"x":"a","y":1.7976931348623157e308},{"x":"b","y":-1.7976931348623157e308},{"x":"c","y":5e-324}]"""))
    }

    @Test fun times() {
        fun at(x: String) = Tmviz.read(chart("""[{"x":$x,"y":1}]""", "line", """{"type":"time"}""")).visual?.chart?.series?.get(0)?.points?.get(0)?.at
        assertEquals(1798243200000.0, at("\"2026-12-26\"")!!, 0.0); assertEquals(1798295400000.0, at("\"2026-12-26T14:30:00Z\"")!!, 0.0)
        assertEquals(1798291800000.0, at("\"2026-12-26T14:30+01:00\"")!!, 0.0); assertEquals(1796083200000.0, at("\"2026-12\"")!!, 0.0); assertEquals(5.0, at("5")!!, 0.0)
        for (x in listOf("\"yesterday\"", "\"2026-13-01\"", "\"2026-12-26 14:30\"", "\"\"", "9e15", "\"5\"", "null")) assertNull(x, at(x))
    }

    @Test(timeout = 10_000) fun hugeAndDeep() {
        fun points(n: Int) = (1..n).joinToString(",", "[", "]") { """{"x":$it,"y":$it}""" }
        ok(chart(points(5000), "scatter", """{"type":"number"}""")); no(chart(points(5001), "scatter", """{"type":"number"}"""))
        no(chart(more = ""","pad":"${"x".repeat(Tmviz.MAX_BYTES)}"""")); no(chart(more = ""","pad":"${"é".repeat(Tmviz.MAX_BYTES / 2)}""""))
        no("[".repeat(200_000)); no(chart(more = ""","deep":${"[".repeat(60_000)}${"]".repeat(60_000)}""")); no("{\"a\":".repeat(40_000))
        ok(chart(more = ""","note":"${"[{".repeat(100)}\\\"["""")) // brackets in words are words
        no(chart("""[{"x":"${"a".repeat(301)}","y":1}]""")); ok(chart("""[{"x":"${"a".repeat(300)}","y":1}]"""))
        fun many(n: Int, one: (Int) -> String) = (0 until n).joinToString(",", "[", "]", transform = one)
        no("""{"tmviz":1,"summary":"s","chart":{"type":"bar","series":${many(21) { """{"points":[{"x":"a","y":1}]}""" }}}}""")
        no(chart(more = ""","controls":${many(9) { """{"type":"range","axis":"y"}""" }}"""))
        no(chart("""[{"x":"a","y":1,"tags":{${(0..20).joinToString(",") { "\"t$it\":1" }}}}]"""))
        no(flow("""{"nodes":${many(201) { """{"id":"$it"}""" }}}""")); no(flow("""{"nodes":[{"id":"a"}],"edges":${many(401) { """{"from":"a","to":"a"}""" }}}"""))
    }

    @Test fun theCheckedCopyReadsTheSame() {
        val o = Json.parseToJsonElement(File("../../test/fixtures/tmviz/bar-filter.tmviz.json").readText()) as JsonObject
        assertEquals("Build time by day", Tmviz.read(o).visual!!.title)
    }

    @Test fun filtersAndRanges() {
        val v = fixture("bar-filter"); val f = v.controls[0] as Filter
        assertEquals(listOf("linux", "windows"), v.tagsOf(f))
        assertEquals(listOf(3, 3), v.shown(Choice()).map { it.size }); assertEquals(listOf(0, 3), v.shown(Choice(mapOf(0 to "windows"))).map { it.size })
        assertEquals(listOf(0, 0), v.shown(Choice(mapOf(0 to "mac"))).map { it.size })
        val s = fixture("scatter-range"); assertEquals(1.0 to 25.0, s.endsOf(s.controls[0] as Range)); assertEquals(110.0 to 940.0, s.endsOf(s.controls[1] as Range))
        val part = s.shown(Choice(ends = mapOf(0 to listOf(2.0, 9.0), 1 to listOf(0.0, 500.0))))[0]
        assertEquals(listOf(2, 3), part.map { it.index }) // under their old numbers
        assertEquals("the ends themselves are in", 6, s.shown(Choice(ends = mapOf(0 to listOf(1.0, 25.0))))[0].size)
        assertEquals("what does not fit the chart is not a reason to fail", 6, s.shown(Choice(tags = mapOf(0 to "x", 77 to "y"), ends = mapOf(5 to listOf(1.0), 0 to listOf(1.0))))[0].size)
    }

    @Test fun theQuestion() {
        val s = fixture("scatter-range")
        assertEquals("Why did the request of 2 KB in Requests take 940 ms?", fill(s.ask, "Requests", "2", "940"))
        assertEquals("{x} {y} {z} {", fill("{series} {x} {z} {", "{x}", "{y}", "{series}")) // each place once
        assertEquals("\$1 \\", fill("{x} {y}", "", "\$1", "\\"))
    }

    @Test fun words() {
        val en = Say(Locale.ENGLISH); val hu = Say(Locale.forLanguageTag("hu"))
        assertEquals("0.3", en.number(0.1 + 0.2)); assertEquals("1,234.5", en.number(1234.5)); assertEquals("4,5", hu.number(4.5)); assertEquals("0", en.number(0.0))
        assertEquals("1.80e+308", en.number(Double.MAX_VALUE)); assertTrue(en.number(5e-324).length < 12)
        assertEquals("26 Dec 2026", en.time(1798243200000.0)); assertEquals("26 Dec 2026 14:30", en.time(1798295400000.0)); assertTrue(en.time(-8.64e15).isNotEmpty())
    }

    @Test(timeout = 10_000) fun axes() {
        assertEquals(listOf(0.0, 50.0, 100.0, 150.0), Axis.numbers(39.0, 121.0, 4, true).ticks)
        val big = listOf(-Double.MAX_VALUE, -1e300, -1.0, -5e-324, 0.0, 5e-324, 1e-300, 1.0, 1e16, 1e16 + 2, 1e300, Double.MAX_VALUE)
        for (a in big) for (b in big) if (a <= b) for (zero in listOf(true, false)) for (x in listOf(Axis.numbers(a, b, 5, zero), Axis.between(a, b, 5, false))) {
            assertTrue("$a..$b: ${x.ticks}", x.ticks.size <= 121 && x.ticks.all { it.isFinite() }); for (v in listOf(a, b)) assertTrue("$a..$b", x.share(v) in -0.01f..1.01f)
        }
        val day = 86_400_000.0
        assertEquals("HH:mm", Axis.between(0.0, day / 2, 5, true).pattern); assertEquals("uuuu", Axis.between(0.0, 365 * 30 * day, 5, true).pattern)
        assertEquals(listOf(0.0, 31 * day, 59 * day), Axis.between(0.0, 70 * day, 3, true).ticks)
        for ((a, b) in listOf(-8.64e15 to 8.64e15, 0.0 to 0.0, 0.5 to 0.7, 8.63e15 to 8.64e15, -3.0 to 1e13)) for (n in 1..8) assertTrue(Axis.between(a, b, n, true).ticks.let { l -> l.size <= 121 && l.all { it in a..b } })
    }

    private fun plan(f: Flow) = FlowLayout.plan(f, { 100f + it.label.length to 40f }, { it.label.length * 8f to 16f }, 24f, 40f)
    private fun sound(f: Flow) {
        val p = plan(f)
        assertEquals(f.nodes.size, p.nodes.size); assertEquals(f.edges.size, p.ways.size)
        for (n in p.nodes) assertTrue("inside", n.x - n.w / 2 >= -0.5f && n.y - n.h / 2 >= -0.5f && n.x + n.w / 2 <= p.w + 0.5f && n.y + n.h / 2 <= p.h + 0.5f)
        for (w in p.ways) if (w.edge.label.isNotEmpty()) { // its words are whole, and those of a loop lie on no neighbour
            val half = w.edge.label.length * 4f; val (x, y) = w.labelAt; assertTrue("words of ${w.edge.label}", x - half >= -0.5f && x + half <= p.w + 0.5f && y >= 7.5f && y + 7.5f <= p.h)
            if (w.edge.from == w.edge.to) for (n in p.nodes) assertTrue("a loop on ${n.node.id}", kotlin.math.abs(x - n.x) >= half + n.w / 2 - 0.5f || kotlin.math.abs(y - n.y) >= 8 + n.h / 2 - 0.5f)
        }
        for ((i, a) in p.nodes.withIndex()) for (b in p.nodes.drop(i + 1)) assertTrue("${a.node.id} and ${b.node.id} lie on each other", kotlin.math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 0.5f || kotlin.math.abs(a.y - b.y) >= (a.h + b.h) / 2 - 0.5f)
        assertTrue(p.ways.all { w -> w.points.size >= 2 && w.points.all { it.first.isFinite() && it.second.isFinite() } })
    }

    @Test(timeout = 20_000) fun flowCharts() {
        val f = fixture("flow").flow!!; sound(f)
        val at = plan(f).nodes.associate { it.node.id to it.y }
        assertTrue("down the page, and the way back does not turn it over", at["change"]!! < at["tests"]!! && at["tests"]!! < at["ok"]!! && at["ok"]!! < at["look"]!! && at["look"]!! < at["out"]!!)
        val lr = plan(Flow(true, f.nodes, f.edges)).nodes.associate { it.node.id to it.x }; assertTrue(lr["change"]!! < lr["out"]!!)
        val abc = listOf("a", "b", "c").map { Node(it, it, Shape.box) }; for (lr in listOf(true, false)) sound(Flow(lr, abc, listOf(Edge("a", "b", "a rather long word on an arrow"), Edge("a", "c", ""), Edge("b", "b", "once more, please"), Edge("c", "c", "again"))))
        sound(Flow(false, f.nodes, f.edges + Edge("ok", "ok", "again") + Edge("ok", "look", "twice")))
        val n = List(200) { Node("$it", "node $it", Shape.box) }; val r = java.util.Random(1)
        sound(Flow(false, n, List(199) { Edge("$it", "${it + 1}", "") } + List(201) { Edge("0", "199", "") })) // one long chain, passed by 201 arrows
        sound(Flow(true, n, List(400) { Edge("${r.nextInt(200)}", "${r.nextInt(200)}", "x") })); sound(Flow(false, n, emptyList()))
        sound(Flow(false, n, List(200) { Edge("$it", "${(it + 1) % 200}", "") }))
    }
}

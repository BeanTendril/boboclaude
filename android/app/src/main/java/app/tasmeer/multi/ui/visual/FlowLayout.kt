package app.tasmeer.multi.ui.visual

/** Where a node lies: its middle and its size. */
class Placed(val node: Node, val x: Float, val y: Float, val w: Float, val h: Float)
/** The way of an edge from node to node, by points; [labelAt] is the point its words stand on. */
class Way(val edge: Edge, val points: List<Pair<Float, Float>>, val labelAt: Pair<Float, Float>)
class FlowPlan(val nodes: List<Placed>, val ways: List<Way>, val w: Float, val h: Float)

/**
 * Puts a flow chart in rows (Dec 27, 2026): every arrow leads to a later row, except those that close a circle; an arrow that passes rows gets a place of
 * its own in each of them, so it goes around the nodes; then each row is sorted by where its neighbours lie. The work is bounded: at most 200 nodes and 400 edges.
 */
object FlowLayout {
    private const val SWEEPS = 8; private const val PLACES = 4000

    private class Cell(val node: Node?, val across: Float, val along: Float) { var side = 0f; var row = 0; var at = 0f; val up = ArrayList<Cell>(); val down = ArrayList<Cell>() }

    /** [size]: width and height of a node with its words; [label]: those of an edge's words. [gap] between neighbours, [step] between rows at the least. */
    fun plan(flow: Flow, size: (Node) -> Pair<Float, Float>, label: (Edge) -> Pair<Float, Float>, gap: Float, step: Float): FlowPlan {
        val lr = flow.leftToRight
        val cells = flow.nodes.associate { n -> val (w, h) = size(n); n.id to Cell(n, if (lr) h else w, if (lr) w else h) }
        for (e in flow.edges) if (e.from == e.to) cells.getValue(e.from).run { side = maxOf(side, gap * 0.7f + label(e).let { if (lr) it.second else it.first } + 4) } // a loop and its words, at the side
        val back = circles(flow)
        val real = flow.edges.filter { it.from != it.to }
        val next = real.groupBy({ if (it in back) it.to else it.from }, { if (it in back) it.from else it.to })

        // the row of a node is the longest way to it
        val open = HashMap<String, Int>(); next.values.forEach { l -> l.forEach { open.merge(it, 1, Int::plus) } }
        val ready = ArrayDeque(flow.nodes.map { it.id }.filter { it !in open })
        while (ready.isNotEmpty()) {
            val id = ready.removeFirst()
            for (to in next[id].orEmpty()) { cells.getValue(to).run { row = maxOf(row, cells.getValue(id).row + 1) }; if (open.merge(to, -1, Int::plus) == 0) ready += to }
        }

        val rows = ArrayList<MutableList<Cell>>(); fun put(c: Cell) { while (rows.size <= c.row) rows += ArrayList<Cell>(); rows[c.row] += c }
        flow.nodes.forEach { put(cells.getValue(it.id)) }
        var room = PLACES
        val chains = real.associateWith { e ->
            val a = cells.getValue(if (e in back) e.to else e.from); val b = cells.getValue(if (e in back) e.from else e.to)
            val between = (a.row + 1 until b.row).toList().takeIf { it.size <= room }.orEmpty().map { r -> Cell(null, gap, 0f).also { it.row = r; put(it) } }
            room -= between.size
            (listOf(a) + between + b).also { it.zipWithNext { x, y -> x.down += y; y.up += x } }
        }

        for (i in 0 until SWEEPS) {
            val order = if (i % 2 == 0) rows.indices else rows.indices.reversed()
            for (r in order) { rows[r].forEachIndexed { k, c -> c.at = k.toFloat() } }
            for (r in order) {
                val near = { c: Cell -> (if (i % 2 == 0) c.up else c.down).let { l -> if (l.isEmpty()) c.at else l.sumOf { it.at.toDouble() }.toFloat() / l.size } }
                val want = rows[r].associateWith(near); rows[r].sortBy { want.getValue(it) }; rows[r].forEachIndexed { k, c -> c.at = k.toFloat() }
            }
        }
        // side by side, then each row pulled towards its neighbours as far as there is room
        for (row in rows) { var x = 0f; for (c in row) { c.at = x + c.across / 2; x += c.across + c.side + gap }; val half = (x - gap) / 2; row.forEach { it.at -= half } }
        repeat(SWEEPS) { i -> for (row in if (i % 2 == 0) rows else rows.asReversed()) pull(row, if (i % 2 == 0) { c -> c.up } else { c -> c.down }, gap) }

        val labels = real.associateWith { label(it) }
        val start = FloatArray(rows.size); val deep = FloatArray(rows.size) { r -> rows[r].maxOf { it.along } }
        for (r in 1 until rows.size) {
            val words = real.filter { e -> chains.getValue(e).let { it[(it.size - 1) / 2].row == r - 1 } }.maxOfOrNull { e -> labels.getValue(e).let { if (lr) it.first else it.second } } ?: 0f
            start[r] = start[r - 1] + deep[r - 1] + maxOf(step, words + step * 0.8f)
        }
        val left = rows.minOf { row -> row.minOf { it.at - it.across / 2 } }
        fun spot(across: Float, along: Float) = if (lr) along to across - left else across - left to along
        val placed = flow.nodes.map { n -> val c = cells.getValue(n.id); val (x, y) = spot(c.at, start[c.row] + deep[c.row] / 2); if (lr) Placed(n, x, y, c.along, c.across) else Placed(n, x, y, c.across, c.along) }

        val ways = flow.edges.map { e ->
            if (e.from == e.to) { // around its own corner
                val c = cells.getValue(e.from); val mid = start[c.row] + deep[c.row] / 2; val side = c.at + c.across / 2; val out = side + gap * 0.7f; val q = c.along / 4
                Way(e, listOf(spot(side, mid - q), spot(out, mid - q), spot(out, mid + q), spot(side, mid + q)), spot(out + label(e).let { if (lr) it.second else it.first } / 2 + 4, mid))
            } else {
                val chain = chains.getValue(e); val points = ArrayList<Pair<Float, Float>>()
                chain.forEachIndexed { i, c ->
                    val mid = start[c.row] + deep[c.row] / 2
                    if (i > 0) points += spot(c.at, if (c.node != null) mid - c.along / 2 else start[c.row])
                    if (i < chain.size - 1) points += spot(c.at, if (c.node != null) mid + c.along / 2 else start[c.row] + deep[c.row])
                }
                val k = (chain.size - 1) / 2 * 2; val a = points[k]; val b = points[k + 1]
                Way(e, if (e in back) points.reversed() else points, (a.first + b.first) / 2 to (a.second + b.second) / 2)
            }
        }
        val across = rows.maxOf { row -> row.maxOf { it.at + it.across / 2 + it.side } } - left; val along = start.last() + deep.last()
        // words wider than what they stand beside still have to be inside
        val said = ways.filter { it.edge.label.isNotEmpty() }.map { it.labelAt to label(it.edge) }
        val x0 = said.minOfOrNull { (at, s) -> at.first - s.first / 2 }?.coerceAtMost(0f) ?: 0f; val y0 = said.minOfOrNull { (at, s) -> at.second - s.second / 2 }?.coerceAtMost(0f) ?: 0f
        val x1 = maxOf(if (lr) along else across, said.maxOfOrNull { (at, s) -> at.first + s.first / 2 } ?: 0f); val y1 = maxOf(if (lr) across else along, said.maxOfOrNull { (at, s) -> at.second + s.second / 2 } ?: 0f)
        fun Pair<Float, Float>.moved() = first - x0 to second - y0
        return FlowPlan(placed.map { Placed(it.node, it.x - x0, it.y - y0, it.w, it.h) }, ways.map { Way(it.edge, it.points.map { p -> p.moved() }, it.labelAt.moved()) }, x1 - x0, y1 - y0)
    }

    private fun pull(row: List<Cell>, near: (Cell) -> List<Cell>, gap: Float) {
        val want = FloatArray(row.size) { i -> near(row[i]).let { l -> if (l.isEmpty()) row[i].at else l.map { it.at }.sorted().let { (it[(it.size - 1) / 2] + it[it.size / 2]) / 2 } } }
        // the middle of what the left and the right packing allow keeps the order and the gaps
        val low = want.copyOf(); val high = want.copyOf()
        for (i in 1 until row.size) low[i] = maxOf(low[i], low[i - 1] + (row[i - 1].across + row[i].across) / 2 + row[i - 1].side + gap)
        for (i in row.size - 2 downTo 0) high[i] = minOf(high[i], high[i + 1] - (row[i + 1].across + row[i].across) / 2 - row[i].side - gap)
        for (i in row.indices) row[i].at = (low[i] + high[i]) / 2
    }

    /** The arrows that close a circle; without them the rest leads one way only. Without recursion: a chain of 200 is fine, but so is any other. */
    private fun circles(flow: Flow): Set<Edge> {
        val out = flow.edges.filter { it.from != it.to }.groupBy { it.from }
        val state = HashMap<String, Int>(); val back = java.util.Collections.newSetFromMap(java.util.IdentityHashMap<Edge, Boolean>())
        for (n in flow.nodes) {
            if (n.id in state) continue
            val stack = ArrayDeque(listOf(n.id to out[n.id].orEmpty().iterator())); state[n.id] = 1
            while (stack.isNotEmpty()) {
                val (id, rest) = stack.last()
                if (!rest.hasNext()) { state[id] = 2; stack.removeLast(); continue }
                val e = rest.next()
                when (state[e.to]) { 1 -> back += e; null -> { state[e.to] = 1; stack.addLast(e.to to out[e.to].orEmpty().iterator()) } }
            }
        }
        return back
    }
}

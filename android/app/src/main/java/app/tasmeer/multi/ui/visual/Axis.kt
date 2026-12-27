package app.tasmeer.multi.ui.visual

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.pow

/** From [lo] to [hi], with the places for its lines. [pattern]: how a time is written there. No number that fits a chart breaks it, however large. */
class Axis(val lo: Double, val hi: Double, val ticks: List<Double>, val pattern: String? = null) {
    /** 0 at [lo], 1 at [hi]. Halves, because the way from -1e308 to 1e308 is longer than a number can be. */
    fun share(v: Double): Float = if (hi == lo) 0.5f else if ((hi - lo).isFinite()) ((v - lo) / (hi - lo)).toFloat() else ((v / 2 - lo / 2) / (hi / 2 - lo / 2)).toFloat()

    companion object {
        private const val MOST = 60

        /** Round steps around the values; the ends are round as well. */
        fun numbers(from: Double, to: Double, count: Int, zero: Boolean): Axis {
            var lo = if (zero) minOf(from, 0.0) else from; var hi = if (zero) maxOf(to, 0.0) else to
            if (lo == hi) { val room = if (abs(lo) < 1e-300) 1.0 else abs(lo) * 0.1; lo = maxOf(lo - room, -Double.MAX_VALUE); hi = minOf(hi + room, Double.MAX_VALUE); if (zero) { if (from >= 0) lo = 0.0 else hi = 0.0 } }
            val step = step((hi - lo) / count.coerceIn(1, MOST))
            if (!step.isFinite() || step <= 0 || lo + step == lo || hi - step == hi) return Axis(lo, hi, listOf(lo, hi).filter { it.isFinite() })
            lo = floor(lo / step) * step; hi = ceil(hi / step) * step
            if (!lo.isFinite() || !hi.isFinite()) return Axis(from, to, listOf(from, to))
            return Axis(lo, hi, inside(lo, hi, step))
        }

        /** The lines between two ends that stay where they are: an x axis, or a part of one while it is zoomed. */
        fun between(lo: Double, hi: Double, count: Int, time: Boolean): Axis {
            if (time) return times(lo, hi, count.coerceIn(1, MOST))
            val step = step((hi - lo) / count.coerceIn(1, MOST))
            return Axis(lo, hi, if (!step.isFinite() || step <= 0 || lo + step == lo) listOf(lo, hi).distinct() else inside(lo, hi, step))
        }

        private fun inside(lo: Double, hi: Double, step: Double): List<Double> {
            val first = ceil(lo / step - 1e-9)
            return (0..MOST * 2).map { (first + it) * step }.filter { it.isFinite() && it <= hi + step * 1e-9 }.map { if (abs(it) < step * 1e-9) 0.0 else it }
        }

        private fun step(rough: Double): Double {
            val ten = 10.0.pow(floor(log10(rough))); val n = rough / ten
            return ten * if (n <= 1.0001) 1 else if (n <= 2.0001) 2 else if (n <= 5.0001) 5 else 10
        }

        private const val MIN = 60_000L; private const val HOUR = 60 * MIN; private const val DAY = 24 * HOUR
        private val even = longArrayOf(1, 10, 100, 1000, 5000, 15_000, 30_000, MIN, 5 * MIN, 15 * MIN, 30 * MIN, HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY)

        private fun times(lo: Double, hi: Double, count: Int): Axis {
            val rough = (hi - lo) / count
            val unit = even.firstOrNull { it >= rough }
            if (unit != null) {
                val shift = if (unit == 7 * DAY) 4 * DAY else 0 // 1970 began on a Thursday, a week begins on Monday
                val first = Math.floorDiv(ceil(lo).toLong() - shift + unit - 1, unit) * unit + shift
                val ticks = (0..MOST * 2).map { (first + it * unit).toDouble() }.filter { it <= hi }
                return Axis(lo, hi, ticks, if (unit >= DAY) "d MMM" else if (hi - lo > DAY) "d MMM HH:mm" else if (unit >= MIN) "HH:mm" else if (unit >= 1000) "HH:mm:ss" else "HH:mm:ss.SSS")
            }
            val months = rough / (30.4 * DAY); val by = longArrayOf(1, 3, 6).firstOrNull { it >= months }
            val from = Instant.ofEpochMilli(lo.toLong()).atOffset(ZoneOffset.UTC).toLocalDate()
            val step = by ?: (step(months / 12).coerceAtLeast(1.0).toLong() * 12)
            var at = Math.floorDiv(from.year * 12L + from.monthValue - 1, step) * step
            val ticks = ArrayList<Double>()
            while (ticks.size < MOST * 2) {
                val ms = LocalDate.of(Math.floorDiv(at, 12L).toInt(), Math.floorMod(at, 12L).toInt() + 1, 1).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli().toDouble()
                if (ms > hi) break
                if (ms >= lo) ticks += ms
                at += step
            }
            return Axis(lo, hi, ticks, if (by != null) "MMM uuuu" else "uuuu")
        }
    }
}

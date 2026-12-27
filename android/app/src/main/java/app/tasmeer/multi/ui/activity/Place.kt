package app.tasmeer.multi.ui.activity

import androidx.compose.foundation.lazy.LazyListState

/** A line of the list that is in sight. [offset] is from the list's start: its lower edge, as the chat grows upwards from there. */
data class Seen(val key: String, val offset: Int, val size: Int)

/** These grow or go while an answer runs, so what is being read cannot hang on them. Of the words that come in only the newest block grows. */
private fun moves(key: String, was: List<String>) = key == "live" || key.startsWith("ask:") || key == "background" || key == "todo" || key == "memory" || (key.startsWith("live:") && key == was.firstOrNull { it.startsWith("live:") })

/**
 * Where the list has to stand so that nothing moves under the reader's eyes: the place of a line in [now] and its distance from the list's start.
 * [tapped]: the line that was just opened or folded stays, and what it opens comes in below it. Else the lowest line in sight that does not change by
 * itself; one just above the screen counts too, for a single block that fills it. null: nothing to hold on to.
 */
fun anchor(sight: List<Seen>, was: List<String>, now: List<String>, tapped: String?): Pair<Int, Int>? {
    if (tapped != null) sight.find { it.key == tapped }?.let { s -> val i = now.indexOf(tapped); if (i >= 0) return i to s.offset }
    val last = sight.lastOrNull() ?: return null
    val above = was.getOrNull(was.indexOf(last.key).let { if (it < 0) return@let -1 else it + 1 })?.let { Seen(it, last.offset + last.size, 0) }
    for (s in sight + listOfNotNull(above)) { if (moves(s.key, was)) continue; val i = now.indexOf(s.key); if (i >= 0) return i to s.offset }
    return null
}

/** Remembers the lines of the last picture and holds the list in place when the next one comes. */
class Place {
    /** the key of a line the person just opened or folded */
    var tapped: String? = null
    private var was = emptyList<String>()

    /** Call it after the lines were put together and before they are measured. [first]: how many lines stand before them in the list. */
    fun hold(state: LazyListState, now: List<String>, first: Int) {
        if (now === was) return
        val before = was; was = now
        val tap = tapped; tapped = null
        // at the end new words push the old ones up; while a finger moves the list, the list keeps its own place
        if (before.isEmpty() || (tap == null && (state.firstVisibleItemIndex == 0 || state.isScrollInProgress))) return
        val (i, offset) = anchor(state.layoutInfo.visibleItemsInfo.map { Seen(it.key as? String ?: "", it.offset, it.size) }.filter { it.key != "end" && it.key != "more" }, before, now, tap) ?: return
        state.requestScrollToItem(i + first, -offset)
    }
}

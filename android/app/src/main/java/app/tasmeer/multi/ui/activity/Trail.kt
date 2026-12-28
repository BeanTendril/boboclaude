package app.tasmeer.multi.ui.activity

import androidx.annotation.StringRes
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.setValue
import app.tasmeer.multi.R
import app.tasmeer.multi.core.*
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

// What the chat's activity comes to, without any drawing (Dec 27, 2026): tested on the PC in ActivityTest.

/**
 * An ask that went away while its card was on the screen. [after]: the entry that was the last one then, so the line about it stays there. That may be
 * a step the history never gets; then [orAfter], the last one the history had.
 */
data class Closed(val ask: Ask, val after: String?, val sameRun: Boolean, val orAfter: String? = after) {
    enum class Why { Elsewhere, Over }

    /** null: this phone answered it, so nothing has to be said. An answer under way counts: the PC may close the card before it confirms. */
    fun why(sent: Map<String, Answers.State>): Why? = when (sent[ask.id]) {
        Answers.State.Going, Answers.State.Done -> null
        Answers.State.Already -> Why.Elsewhere
        Answers.State.Lost -> Why.Over // it may well have been ours
        null -> if (sameRun) Why.Elsewhere else Why.Over
    }
}

class Shown(val items: List<Item>, val closed: List<Closed>, val liveKey: String, private val keys: Map<String, String>) {
    /** The list's key of an answer: the one its words had while they came in, so that nothing moves when it is finished. */
    fun textKey(item: AssistantItem) = keys[item.id] ?: ("i:" + item.id)
}

/**
 * What the screen of one chat remembers from one picture of the PC to the next. The live picture drops a step the moment it ends, and the history
 * brings it a little later; without this a short step would come, go and come again.
 */
class Trail {
    private var run: String? = null
    private var live = emptyList<StepItem>()
    private val held = LinkedHashMap<String, StepItem>()
    private var ask: Ask? = null
    private var closed = emptyList<Closed>()
    private var words = ""
    private var turn = 0
    private val keys = HashMap<String, String>()
    private var seen = emptySet<String>()

    fun next(open: OpenChat): Shown {
        if (!open.loaded) return Shown(open.items, closed, "live:$turn", keys)
        val l = open.live
        val ids = open.items.mapTo(HashSet(open.items.size * 2)) { it.id }
        // the history shows these calls as a plan, a question or a file, under the same call's id
        val other = open.items.mapNotNullTo(HashSet()) { if (it is StepItem) null else it.id.split(':').takeIf { p -> p.size > 1 && p[0] in OTHER }?.get(1) }
        val now = l?.steps.orEmpty().filter { it.name !in ASKING && it.id.substringAfter(':') !in other }

        if (l == null || l.runId != run) { held.clear(); live = emptyList() }
        for (s in live) if (LASTING.matches(s.id)) held[s.id] = s
        now.forEach { held.remove(it.id) }
        held.keys.removeAll { it in ids || it.substringAfter(':') in other }
        live = now

        val about = l?.ask?.takeIf { it.kind == "permission" }?.let { a -> now.lastOrNull { it.name == a.tool }?.id }
        val steps = held.values + now.map { if (it.id == about) it.copy(state = "waiting") else it }
        val items = Merge.shown(if (l == null) open else open.copy(live = l.copy(steps = steps)))
            .filterNot { (it is PlanItem && it.state == "open" && l?.ask?.kind == "plan") || (it is QuestionItem && it.state == "open" && l?.ask?.kind == "question") }

        val was = ask; ask = l?.ask
        // the PC may show one ask over another: the one below was not answered, and comes back
        closed = closed.filter { it.ask.id != ask?.id }
        if (was != null && was.id != ask?.id) closed = closed + Closed(was, items.lastOrNull()?.id, l != null && l.runId == run, open.items.lastOrNull()?.id)
        if (closed.isNotEmpty()) { val there = items.mapTo(HashSet()) { it.id }; closed = closed.map { if (it.after == null || it.after in there) it else it.copy(after = it.orAfter) } }
        run = l?.runId

        if (words.isNotBlank()) open.items.lastOrNull { it is AssistantItem && it.id !in seen && it.text.trim().startsWith(words.trim()) }?.let { keys[it.id] = "live:$turn"; turn++; words = "" }
        Merge.liveText(open).let { if (it.isNotBlank()) words = it }
        if (l == null) words = ""
        seen = ids
        return Shown(items, closed, "live:$turn", keys)
    }

    private companion object {
        val OTHER = setOf("p", "q", "f")
        val ASKING = setOf("AskUserQuestion", "ExitPlanMode")
        /** GPT numbers its steps anew in each turn (item_0) and the history calls them something else: held, they would be there twice. */
        val LASTING = Regex("t:(?!item_\\d+$).+")
    }
}

/** What the person has opened in one chat, by step id: it holds while steps come in before and after. */
class Folds(groups: Set<String> = emptySet(), steps: Set<String> = emptySet()) {
    var groups by mutableStateOf(groups); private set
    var steps by mutableStateOf(steps); private set

    fun open(l: List<StepItem>) = l.any { it.id in groups || it.id in steps }
    fun toggleGroup(l: List<StepItem>) { if (open(l)) { val ids = l.mapTo(HashSet()) { it.id }; groups = groups - ids; steps = steps - ids } else groups = groups + l.first().id }
    fun toggleStep(id: String) { if (id in steps) steps = steps - id else steps = steps + id }

    companion object { val Saver = listSaver<Folds, List<String>>({ listOf(it.groups.toList(), it.steps.toList()) }, { Folds(it[0].toSet(), it[1].toSet()) }) }
}

/** One line of the list each, so that a group of hundreds costs only what is in sight. */
sealed interface StepRow { val key: String }
data class GroupRow(val steps: List<StepItem>, val open: Boolean) : StepRow { override val key get() = "g:" + steps.first().id }
data class OneStep(val step: StepItem, val open: Boolean, val grouped: Boolean) : StepRow { override val key get() = "i:" + step.id }
data class StepDetail(val step: StepItem, val grouped: Boolean) : StepRow { override val key get() = "d:" + step.id }

fun stepRows(steps: List<StepItem>, folds: Folds): List<StepRow> = buildList {
    val many = steps.size > 1
    if (many) { val open = folds.open(steps); add(GroupRow(steps, open)); if (!open) return@buildList }
    for (s in steps) { val open = s.id in folds.steps; add(OneStep(s, open, many)); if (open) add(StepDetail(s, many)) }
}

private val WORST = listOf("waiting", "running", "error", "interrupted", "unknown")
/** The one word for a folded group. */
fun groupState(steps: List<StepItem>): String = WORST.firstOrNull { w -> steps.any { it.state == w } } ?: "ok"

/** The step the live line is about: the newest that runs. */
fun current(live: Live): StepItem? = if (live.phase == "tool") live.steps.lastOrNull { it.state == "running" } else null

/** What goes on, in words, and no more than the PC said. */
@StringRes
fun doing(live: Live): Int = when (live.phase) {
    "starting" -> R.string.phase_starting
    "thinking" -> R.string.phase_thinking
    "writing" -> R.string.phase_writing
    "preparing" -> R.string.phase_preparing
    "waiting" -> if (live.ask?.kind == "permission" || live.ask?.kind == "plan") R.string.doing_approval else R.string.phase_waiting
    else -> when (current(live)?.kind) {
        "read" -> R.string.doing_read
        "edit" -> R.string.doing_edit
        "search" -> R.string.doing_search
        "web" -> R.string.doing_web
        "shell" -> R.string.doing_shell
        "build" -> R.string.doing_build
        "test" -> R.string.doing_test
        "agent" -> R.string.doing_agent
        "browser" -> R.string.doing_browser
        "file" -> R.string.doing_file
        else -> R.string.doing_plain
    }
}

/** The answer to a question as the contract wants it, or null while a question has none. Own words take the place of a pick, or join several. */
fun answersOf(questions: List<Question>, picked: List<Set<String>>, own: List<String>): JsonObject? {
    val out = LinkedHashMap<String, JsonArray>()
    questions.forEachIndexed { i, q ->
        val said = q.options.map { it.label }.filter { it in picked[i] } + listOf(own[i].trim()).filter { it.isNotEmpty() }
        if (said.isEmpty()) return null
        out[q.question] = JsonArray(said.map { JsonPrimitive(it) })
    }
    return JsonObject(out.mapValues { (q, l) -> if (questions.any { it.question == q && it.multi }) l else l.last() })
}

/** The part of the list that counts now: what it is at, else the first that is not done, and what comes after it. A short list is there whole. */
fun todoInSight(l: List<TodoItem>): List<TodoItem> {
    if (l.size <= 4) return l
    val from = l.indexOfFirst { it.state == "now" }.takeIf { it >= 0 } ?: l.indexOfFirst { it.state != "done" }
    return if (from < 0) emptyList() else l.drop(from).take(4)
}

/** What runs, the longest first, then what ended, the newest first. */
fun tasksInOrder(l: List<Task>): List<Task> = l.filter { it.state == "running" }.sortedBy { it.startedAt } + l.filter { it.state != "running" }.sortedByDescending { it.endedAt ?: it.startedAt }

private fun JsonArray.at(i: Int) = (getOrNull(i) as? JsonPrimitive)?.contentOrNull
/** The lines of a change with their number, as wide as the widest. */
fun diffLines(h: Hunk): List<String> {
    val numbers = h.lines.map { it.at(if (it.at(0) == "-") 1 else 2) ?: it.at(1).orEmpty() }
    val wide = numbers.maxOfOrNull { it.length } ?: 0
    return h.lines.mapIndexed { i, l -> (l.at(0) ?: " ") + " " + (if (wide > 0) numbers[i].padStart(wide) + " " else "") + l.at(3).orEmpty() }
}

/** Letters that show as nothing or turn the writing direction can make a command look like another one. The PC writes them out too; an older one does not. */
fun visible(s: String): String = s.replace(ODD) { "<U+%04X>".format(it.value[0].code) }
private val ODD = Regex("[\\u0000-\\u0008\\u000b-\\u001f\\u007f-\\u009f\\u061c\\u200b\\u200e\\u200f\\u2028-\\u202e\\u2060-\\u2069\\ufeff]")

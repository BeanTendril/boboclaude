package app.tasmeer.multi.ui.activity

import android.text.format.DateUtils
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.tasmeer.multi.R
import app.tasmeer.multi.core.*
import app.tasmeer.multi.ui.*
import app.tasmeer.multi.ui.items.ItemActions
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** Steps outside of a chat's list, which draws its own line by line (see [stepRows]). */
@Composable
fun StepsEntry(steps: List<StepItem>, actions: ItemActions) = Column(Modifier.fillMaxWidth()) {
    val folds = rememberSaveable(saver = Folds.Saver) { Folds() }
    stepRows(steps, folds).forEach { StepRowView(it, folds) }
}

@Composable
fun PlanEntry(item: PlanItem, actions: ItemActions) = Card(
    stringResource(R.string.plan),
    when (item.state) { "open" -> stringResource(R.string.plan_open); "approved" -> stringResource(R.string.plan_approved); "rejected" -> stringResource(R.string.plan_rejected); else -> null },
) { MarkdownText(item.text) }

@Composable
fun QuestionEntry(item: QuestionItem, actions: ItemActions) = Card(
    stringResource(R.string.question),
    when (item.state) { "open" -> stringResource(R.string.plan_open); "skipped" -> stringResource(R.string.question_skipped); else -> null },
) {
    val answers = (item.answers as? JsonObject).orEmpty()
    fun words(a: Any?) = (a as? JsonPrimitive)?.content ?: a.toString()
    item.questions.forEach { q ->
        Text(q.question, Modifier.padding(bottom = 4.dp), color = tm.fg, style = Type.row)
        q.options.forEach { Text("\u2022 " + it.label + if (it.description.isEmpty()) "" else " - " + it.description, color = tm.fg2, style = Type.control) }
        answers[q.question]?.let { Answer(words(it)) } ?: Spacer(Modifier.height(8.dp))
    }
    answers.filterKeys { k -> item.questions.none { it.question == k } }.values.forEach { Answer(words(it)) }
}

@Composable
private fun Answer(text: String) = Row(Modifier.padding(top = 6.dp, bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    StateMark("ok"); Text(text, Modifier.weight(1f), color = tm.fg, style = Type.control.copy(fontWeight = FontWeight.W600))
}

/** The line of the running answer: who answers and what goes on. Always two lines high, so that a step that comes or goes moves nothing. */
@Composable
fun LiveEntry(live: Live, account: Account?, actions: ItemActions) = Row(
    Modifier.fillMaxWidth().padding(vertical = 8.dp).testTag("live"),
    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
) {
    val waits = live.phase == "waiting"
    SeatToken(account, 16.dp, busy = !waits)
    Column(Modifier.weight(1f)) {
        // only these words are told to TalkBack when they change, not the name of each file
        Text(stringResource(doing(live)), Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = if (waits) tm.warn else tm.fg, style = Type.control.copy(fontWeight = FontWeight.W500), maxLines = 1, overflow = TextOverflow.Ellipsis)
        val step = current(live); val more = if (step == null) 0 else live.steps.count { it.state == "running" } - 1
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (step == null || step.detail.isEmpty()) Text(live.account, color = tm.fg3, style = Type.meta, maxLines = 1, overflow = TextOverflow.Ellipsis)
            else Text(visible(step.detail), Modifier.weight(1f, fill = false), color = tm.fg3, style = Type.code.copy(fontSize = Type.meta.fontSize, lineHeight = Type.meta.lineHeight), maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
            if (more > 0) Text(stringResource(R.string.doing_more, more), color = tm.fg3, style = Type.meta, maxLines = 1)
        }
    }
    val now by rememberNow(1000) // tells slow from stuck; the clocks of phone and PC may differ a little
    if (live.startedAt > 0) Text(DateUtils.formatElapsedTime(((now - live.startedAt) / 1000).coerceAtLeast(0)), Modifier.testTag("clock"), color = tm.fg3, style = Type.meta, maxLines = 1)
}

/** What the chat still has to do, by its own list: what it is at and what comes next, all of it on a tap. */
@Composable
fun TodoEntry(todo: Todo, running: Boolean) = Card(
    stringResource(R.string.todo), if (todo.more > 0) null else stringResource(R.string.todo_count, todo.items.count { it.state == "done" }, todo.items.size), "todo",
) {
    var all by rememberSaveable { mutableStateOf(false) }
    val few = todoInSight(todo.items)
    (if (all) todo.items else few).forEach { t ->
        val now = t.state == "now"
        val word = stringResource(when { t.state == "done" -> R.string.todo_done; !now -> R.string.todo_next; running -> R.string.todo_now; else -> R.string.todo_left })
        Row(Modifier.fillMaxWidth().padding(vertical = 5.dp).semantics(mergeDescendants = true) { stateDescription = word }, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (t.state == "done" || now) StateMark(if (!now) "ok" else if (running) "running" else "stopped")
            else Box(Modifier.size(20.dp), contentAlignment = Alignment.Center) { Box(Modifier.size(12.dp).border(1.5.dp, tm.fg3, CircleShape)) }
            Column(Modifier.weight(1f)) {
                Text(visible(t.text), color = if (now) tm.fg else tm.fg2, style = Type.control.copy(fontWeight = if (now) FontWeight.W600 else FontWeight.W400))
                if (now && !running) Text(word, color = tm.fg3, style = Type.meta)
            }
        }
    }
    if (all && todo.more > 0) Text(stringResource(R.string.todo_rest, todo.more), Modifier.padding(top = 6.dp), color = tm.fg3, style = Type.meta)
    if (todo.items.size > few.size) QuietButton(if (all) stringResource(R.string.tasks_less) else stringResource(R.string.tasks_more, todo.items.size - few.size), Modifier.padding(top = 6.dp)) { all = !all }
}

/** As on the PC: nothing below 80 percent, a warning from 90. */
@Composable
fun MemoryEntry(memory: Memory) = Text(
    stringResource(R.string.memory_full, memory.usedPct.toInt()), Modifier.fillMaxWidth().testTag("memory").padding(vertical = 8.dp),
    color = if (memory.usedPct >= 90) tm.warn else tm.fg3, style = Type.meta, textAlign = TextAlign.Center,
)

/** The chat went on with another account: from which to which, why, and what became of what broke off. */
@Composable
fun SwitchEntry(item: SwitchItem) = Event(
    "switch",
    stringResource(R.string.switch_line, item.from, item.to),
    when (item.why) { "limit" -> stringResource(R.string.switch_limit); "low" -> stringResource(R.string.switch_low); "preferred" -> stringResource(R.string.switch_preferred); else -> null }?.let { stringResource(R.string.switch_why, it) },
    when (item.resumed) { "resent" -> stringResource(R.string.switch_resent); "carried" -> stringResource(R.string.switch_carried); "waiting" -> stringResource(R.string.switch_waiting); "no" -> stringResource(R.string.switch_not); else -> null },
)

/** Something that happened to the chat, in the middle; the first words count most. */
@Composable
internal fun Event(tag: String, head: String, vararg more: String?) = Column(Modifier.fillMaxWidth().testTag(tag).semantics(mergeDescendants = true) {}.padding(horizontal = 12.dp, vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    Text(head, color = tm.fg2, style = Type.control, textAlign = TextAlign.Center)
    more.filterNotNull().forEach { Text(it, color = tm.fg3, style = Type.meta, textAlign = TextAlign.Center) }
}

/** Work that goes on although no answer runs, and how the last of it ended. */
@Composable
fun BackgroundEntry(tasks: List<Task>, actions: ItemActions) = Card(stringResource(R.string.background_work), null, "background") {
    var all by rememberSaveable { mutableStateOf(false) }
    val l = tasksInOrder(tasks); val few = maxOf(3, l.count { it.state == "running" }) // the PC remembers the last twenty
    val context = LocalContext.current; val now by rememberNow()
    (if (all) l else l.take(few)).forEach { t ->
        Row(Modifier.fillMaxWidth().padding(vertical = 5.dp).semantics(mergeDescendants = true) {}, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            StateMark(t.state)
            Column(Modifier.weight(1f)) {
                Text(visible(t.title.ifEmpty { t.type }), color = tm.fg, style = Type.control)
                val word = when (t.state) { "running" -> R.string.task_running; "ok" -> R.string.task_ok; "error" -> R.string.task_error; "stopped" -> R.string.task_stopped; else -> null }
                val at = if (t.state == "running") t.startedAt else t.endedAt ?: 0
                Text(if (word == null) stringResource(R.string.task_unknown) else stringResource(word, if (at > 0) moment(context, at, now) else "").trim(' ', ':'), color = if (t.state == "error") tm.err else tm.fg3, style = Type.meta)
            }
        }
    }
    if (l.size > few) QuietButton(if (all) stringResource(R.string.tasks_less) else stringResource(R.string.tasks_more, l.size - few), Modifier.padding(top = 6.dp)) { all = !all }
}

@Composable
internal fun Card(title: String, state: String?, tag: String = "card", content: @Composable () -> Unit) = Column(
    Modifier.fillMaxWidth().padding(vertical = 6.dp).clip(RoundedCornerShape(16.dp)).background(tm.raise).border(1.dp, tm.line, RoundedCornerShape(16.dp)).testTag(tag).padding(16.dp),
) {
    Row(Modifier.padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, Modifier.weight(1f, fill = false).semantics { heading() }, color = tm.fg2, style = Type.control.copy(fontWeight = FontWeight.W600))
        if (state != null) Text(state, color = tm.fg3, style = Type.control)
    }
    content()
}

package app.tasmeer.multi.ui.activity

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.tasmeer.multi.R
import app.tasmeer.multi.core.*
import app.tasmeer.multi.ui.*
import app.tasmeer.multi.ui.items.ItemActions
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// Plain stand-ins (Dec 26, 2026). The activity part of the project replaces the bodies in this package; the signatures are the
// seam described in android/README.md.

/** Steps that follow each other in the chat, the running answer's included. */
@Composable
fun StepsEntry(steps: List<StepItem>, actions: ItemActions) = Column(Modifier.fillMaxWidth().padding(vertical = 2.dp)) { steps.forEach { Step(it) } }

@Composable
private fun Step(s: StepItem) {
    var open by rememberSaveable(s.id) { mutableStateOf(false) }
    val state = when (s.state) {
        "running" -> stringResource(R.string.step_running)
        "error" -> s.exitCode?.let { stringResource(R.string.step_error_code, it) } ?: stringResource(R.string.step_error)
        "interrupted" -> stringResource(R.string.step_interrupted)
        else -> null
    }
    val more = !s.output.isNullOrBlank()
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).then(if (more) Modifier.clickable { open = !open } else Modifier).padding(vertical = if (more) 13.dp else 5.dp)) {
        Row(Modifier.semantics(mergeDescendants = true) {}, horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(s.name, color = tm.fg2, style = Type.control)
            Text(s.detail, Modifier.weight(1f), color = tm.fg3, style = Type.code, maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
            if (state != null) Text(state, color = if (s.state == "error") tm.err else tm.fg3, style = Type.meta)
            if (s.state == "running") WorkingBars()
            if (more) Icon(if (open) Icons.up else Icons.down, null, Modifier.size(16.dp), tint = tm.fg3)
        }
        if (open) CodeBlock(s.output.orEmpty(), "")
    }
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
    Questions(item.questions)
    (item.answers as? JsonObject)?.values?.forEach { Text((it as? JsonPrimitive)?.content ?: it.toString(), Modifier.padding(top = 6.dp), color = tm.fg, style = Type.control.copy(fontWeight = FontWeight.W600)) }
}

@Composable
private fun Questions(l: List<Question>) = l.forEach { q ->
    Text(q.question, Modifier.padding(bottom = 4.dp), color = tm.fg, style = Type.row)
    q.options.forEach { Text("\u2022 " + it.label + if (it.description.isEmpty()) "" else " - " + it.description, color = tm.fg2, style = Type.control) }
}

/** The line of the running answer: who answers and what goes on. The answer's words and steps stand above it. */
@Composable
fun LiveEntry(live: Live, account: Account?, actions: ItemActions) = Row(
    Modifier.fillMaxWidth().padding(vertical = 8.dp).testTag("live").semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
) {
    SeatToken(account, 16.dp, busy = live.phase != "waiting")
    Text(
        stringResource(
            when (live.phase) {
                "starting" -> R.string.phase_starting; "thinking" -> R.string.phase_thinking; "writing" -> R.string.phase_writing
                "preparing" -> R.string.phase_preparing; "waiting" -> R.string.phase_waiting; else -> R.string.phase_tool
            },
        ),
        color = if (live.phase == "waiting") tm.warn else tm.fg2, style = Type.control,
    )
    Text(live.account, Modifier.weight(1f), color = tm.fg3, style = Type.meta, maxLines = 1, overflow = TextOverflow.Ellipsis)
}

/** The answer waits for the person: may it do something, a question, or a plan. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AskEntry(ask: Ask, actions: ItemActions) = Card(
    stringResource(when (ask.kind) { "plan" -> R.string.plan; "question" -> R.string.question; else -> R.string.may_it }), null,
) {
    if (ask.kind == "permission") { Text(ask.tool, color = tm.fg, style = Type.row); CodeBlock(ask.detail, "") }
    ask.plan?.let { MarkdownText(it) }
    Questions(ask.questions)
    if (ask.kind == "question") Text(stringResource(R.string.answer_on_pc), Modifier.padding(top = 8.dp), color = tm.fg3, style = Type.meta)
    else FlowRow(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        MainButton(stringResource(R.string.allow), Modifier.testTag("allow")) { actions.answer(ask.id, true) }
        QuietButton(stringResource(R.string.deny), Modifier.testTag("deny")) { actions.answer(ask.id, false) }
    }
}

/** Work that goes on although no answer runs. */
@Composable
fun BackgroundEntry(tasks: List<Task>, actions: ItemActions) = Card(stringResource(R.string.background_work), null) {
    tasks.forEach { t ->
        Row(Modifier.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (t.state == "running") WorkingBars() else Dot(if (t.state == "error") tm.err else tm.fg3)
            Text(t.title, Modifier.weight(1f), color = tm.fg, style = Type.control)
        }
    }
}

@Composable
private fun Card(title: String, state: String?, content: @Composable () -> Unit) = Column(
    Modifier.fillMaxWidth().padding(vertical = 6.dp).clip(RoundedCornerShape(16.dp)).background(tm.raise).border(1.dp, tm.line, RoundedCornerShape(16.dp)).padding(16.dp),
) {
    Row(Modifier.padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, color = tm.fg2, style = Type.control.copy(fontWeight = FontWeight.W600))
        if (state != null) Text(state, color = tm.fg3, style = Type.control)
    }
    content()
}

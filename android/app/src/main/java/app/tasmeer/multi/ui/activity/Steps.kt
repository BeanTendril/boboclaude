package app.tasmeer.multi.ui.activity

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.tasmeer.multi.R
import app.tasmeer.multi.core.StepItem
import app.tasmeer.multi.ui.*

/** One line of a group of steps. [toggled] is told the line's key before it opens or folds. */
@Composable
fun StepRowView(row: StepRow, folds: Folds, toggled: (String) -> Unit = {}) = when (row) {
    is GroupRow -> Group(row) { toggled(row.key); folds.toggleGroup(row.steps) }
    is OneStep -> Step(row) { toggled(row.key); folds.toggleStep(row.step.id) }
    is StepDetail -> Detail(row)
}

/** A state by its shape, so that it can be told without its colour. The word for it stands beside it or is told to TalkBack. */
@Composable
fun StateMark(state: String) = Box(Modifier.size(20.dp).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
    when (state) {
        "running" -> WorkingBars()
        "ok" -> Icon(Icons.check, null, Modifier.size(16.dp), tint = tm.done)
        "error" -> Icon(Icons.alert, null, Modifier.size(16.dp), tint = tm.err)
        "waiting" -> Icon(Icons.clock, null, Modifier.size(16.dp), tint = tm.warn)
        "interrupted", "stopped" -> Icon(Icons.stop, null, Modifier.size(16.dp), tint = tm.fg2)
        else -> Text("?", color = tm.fg3, style = Type.row.copy(fontWeight = FontWeight.W600))
    }
}

@Composable
private fun kind(s: StepItem): String = when (s.kind) {
    "read" -> stringResource(R.string.kind_read)
    "edit" -> stringResource(R.string.kind_edit)
    "search" -> stringResource(R.string.kind_search)
    "web" -> stringResource(R.string.kind_web)
    "shell" -> stringResource(R.string.kind_shell)
    "build" -> stringResource(R.string.kind_build)
    "test" -> stringResource(R.string.kind_test)
    "agent" -> stringResource(R.string.kind_agent)
    "browser" -> stringResource(R.string.kind_browser)
    "file" -> stringResource(R.string.kind_file)
    else -> s.name.substringAfterLast("__").ifEmpty { stringResource(R.string.kind_other) } // a tool nobody has a word for keeps its name
}

@Composable
private fun word(s: StepItem): String = when (s.state) {
    "ok" -> stringResource(R.string.step_ok)
    "running" -> stringResource(R.string.step_running)
    "waiting" -> stringResource(R.string.step_waiting)
    "error" -> s.exitCode?.let { stringResource(R.string.step_error_code, it) } ?: stringResource(R.string.step_error)
    "interrupted" -> stringResource(R.string.step_interrupted)
    else -> stringResource(R.string.step_unknown)
}

@Composable
private fun wordColor(state: String) = when (state) { "error" -> tm.err; "waiting" -> tm.warn; else -> tm.fg3 }

/** 48 dp and more to touch, in one piece for TalkBack. */
@Composable
private fun Line(open: Boolean, state: String, words: String, grouped: Boolean, tag: String, onClick: () -> Unit, content: @Composable () -> Unit) = Row(
    Modifier.fillMaxWidth().padding(start = if (grouped) 14.dp else 0.dp).clip(RoundedCornerShape(8.dp))
        .clickable(role = Role.Button, onClickLabel = stringResource(if (open) R.string.fold_it else R.string.open_it), onClick = onClick)
        .testTag(tag).semantics { stateDescription = words }.heightIn(min = 48.dp).padding(vertical = 6.dp),
    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
) {
    StateMark(state)
    Column(Modifier.weight(1f)) { content() }
    Icon(if (open) Icons.up else Icons.down, null, Modifier.size(16.dp), tint = tm.fg3)
}

@Composable
private fun Group(g: GroupRow, onClick: () -> Unit) {
    val of = g.steps.groupingBy { it.state }.eachCount()
    val said = listOfNotNull(
        of["waiting"]?.let { stringResource(R.string.count_waiting) }, of["running"]?.let { stringResource(R.string.count_running, it) }, of["error"]?.let { stringResource(R.string.count_error, it) },
        of["interrupted"]?.let { stringResource(R.string.count_interrupted, it) }, of["unknown"]?.let { stringResource(R.string.count_unknown, it) },
    )
    val state = groupState(g.steps)
    // what was done, the most frequent first; a tool without a word of its own counts as "other"
    val kinds = g.steps.groupBy { if (it.kind in KINDS) it.kind else "other" }.values.sortedByDescending { it.size }.map { l -> stringResource(R.string.kind_count, if (l[0].kind in KINDS) kind(l[0]) else stringResource(R.string.kind_other), l.size) }
    Line(g.open, state, said.ifEmpty { listOf(stringResource(R.string.step_ok)) }.joinToString(), false, "group", onClick) {
        Text(pluralStringResource(R.plurals.steps, g.steps.size, g.steps.size), color = tm.fg2, style = Type.control.copy(fontWeight = FontWeight.W500))
        Text(kinds.joinToString(" \u00b7 "), color = tm.fg3, style = Type.meta, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (said.isNotEmpty()) Text(said.joinToString(), color = wordColor(state), style = Type.meta)
    }
}
private val KINDS = setOf("read", "edit", "search", "web", "shell", "build", "test", "agent", "browser", "file")

@Composable
private fun Step(r: OneStep, onClick: () -> Unit) {
    val s = r.step; val words = word(s)
    Line(r.open, s.state, words, r.grouped, "step:" + s.id, onClick) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(kind(s), color = tm.fg2, style = Type.control, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (s.state != "ok") Text(words, color = wordColor(s.state), style = Type.meta)
        }
        if (s.detail.isNotEmpty()) Text(visible(s.detail), color = tm.fg3, style = Type.code, maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
    }
}

/** Everything the PC told about one step. */
@Composable
private fun Detail(r: StepDetail) = Column(Modifier.fillMaxWidth().padding(start = if (r.grouped) 44.dp else 30.dp, bottom = 10.dp).testTag("detail"), verticalArrangement = Arrangement.spacedBy(4.dp)) {
    val s = r.step; val context = LocalContext.current; val now = System.currentTimeMillis()
    if (s.detail.isNotEmpty()) SelectionContainer { Text(visible(s.detail), color = tm.fg, style = Type.code) }
    val facts = listOfNotNull(
        s.name.takeIf { it.isNotEmpty() }?.let { stringResource(R.string.step_tool, it) },
        s.exitCode?.let { stringResource(R.string.step_code, it) },
        s.at.takeIf { it > 0 }?.let { stringResource(R.string.step_from, moment(context, it, now)) },
        s.endedAt?.takeIf { it > 0 }?.let { stringResource(R.string.step_until, moment(context, it, now)) },
    )
    facts.forEach { Text(it, color = tm.fg2, style = Type.meta) }
    val out = s.output.orEmpty()
    when {
        out.isNotBlank() -> CodeBlock(visible(out), stringResource(if (out.length >= 2000) R.string.step_output_end else R.string.step_output)) // the PC sends the last 2000 characters
        s.state == "running" || s.state == "waiting" -> Text(stringResource(R.string.step_output_later), color = tm.fg3, style = Type.meta)
        else -> Text(stringResource(R.string.step_output_none), color = tm.fg3, style = Type.meta)
    }
}

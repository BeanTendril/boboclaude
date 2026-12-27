package app.tasmeer.multi.ui.activity

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.R
import app.tasmeer.multi.core.*
import app.tasmeer.multi.ui.*
import app.tasmeer.multi.ui.items.ItemActions
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonObject

/** The buttons of a card that has just come take no press: a tap meant for what stood there before must not allow anything. */
private const val PAUSE = 700L

/** The answer waits for the person: may it do something, a question, or a plan. */
@Composable
fun AskEntry(ask: Ask, actions: ItemActions) {
    val sent by actions.sent.collectAsStateWithLifecycle()
    val state = sent[ask.id]
    fun say(allow: Boolean, answers: JsonObject? = null, why: String = "") = actions.answer(ask.id, allow, answers, why.trim().ifEmpty { null })
    var ready by remember(ask.id) { mutableStateOf(false) }; LaunchedEffect(ask.id) { delay(PAUSE); ready = true }
    Card(stringResource(when (ask.kind) { "plan" -> R.string.plan_ask; "question" -> R.string.question; else -> R.string.permission }), null, "ask") {
        when (ask.kind) {
            "plan" -> { MarkdownText(ask.plan.orEmpty()); Decide(ask, state, R.string.plan_yes, R.string.plan_no, R.string.plan_why, true, ready, ::say) }
            "question" -> Questions(ask.questions, state, ready, ::say)
            else -> { var seen by rememberSaveable { mutableStateOf(false) }; What(ask) { seen = true }; Decide(ask, state, R.string.allow, R.string.deny, R.string.permission_why, seen, ready, ::say) }
        }
    }
}

/** All of what is asked for, wrapped, never cut and never off to the side. [onSeen]: its beginning and its end were on the screen, in the box or on the full screen. */
@Composable
private fun What(ask: Ask, onSeen: () -> Unit) {
    if (ask.tool.isNotEmpty()) Text(stringResource(R.string.permission_tool, ask.tool), Modifier.padding(bottom = 8.dp), color = tm.fg2, style = Type.control)
    val scroll = rememberScrollState()
    var top by rememberSaveable { mutableStateOf(false) }; var end by rememberSaveable { mutableStateOf(false) }
    // its own height, so that the question and the buttons stay on the screen with it
    val most = with(LocalDensity.current) { LocalWindowInfo.current.containerSize.height.toDp() } * 0.38f
    val shape = RoundedCornerShape(12.dp)
    val watch = Modifier.onGloballyPositioned { c ->
        val y = c.positionInWindow().y; val sight = c.boundsInWindow() // cut to what the box and the chat let through
        if (sight.height > 0) { if (sight.top <= y + 1) top = true; if (sight.bottom >= y + c.size.height - 1) end = true; if (top && end) onSeen() }
    }
    All(ask, Modifier.fillMaxWidth().clip(shape).background(tm.bg).border(1.dp, tm.line2, shape).heightIn(max = most).testTag("what").verticalScroll(scroll).then(watch).padding(14.dp))
    var big by rememberSaveable { mutableStateOf(false) }
    if (scroll.maxValue in 1 until Int.MAX_VALUE) QuietButton(stringResource(R.string.permission_big), Modifier.padding(top = 10.dp).testTag("big")) { big = true }
    if (big) Dialog({ big = false }, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        val view = LocalView.current; val dark = tm.dark
        SideEffect { (view.parent as? DialogWindowProvider)?.window?.let { w -> WindowCompat.getInsetsController(w, view).run { isAppearanceLightStatusBars = !dark; isAppearanceLightNavigationBars = !dark } } } // a window of its own: else white on white
        Column(Modifier.fillMaxSize().background(tm.bg).safeDrawingPadding()) {
            Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(ask.tool.ifEmpty { stringResource(R.string.permission_what) }, Modifier.weight(1f), color = tm.fg, style = Type.title); IconAction(Icons.close, R.string.close) { big = false }
            }
            All(ask, Modifier.fillMaxSize().testTag("whole").verticalScroll(rememberScrollState()).then(watch).padding(20.dp))
        }
    }
}

@Composable
private fun All(ask: Ask, modifier: Modifier) {
    SelectionContainer {
        Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            val f = ask.full
            if (f == null) Part(R.string.permission_what, ask.detail)
            else {
                f.command?.let { Part(R.string.permission_command, it) }
                f.file?.let { file ->
                    Part(R.string.permission_file, file.path)
                    if (!file.inside) Text(stringResource(R.string.permission_outside), color = tm.warn, style = Type.control)
                    val gone = file.exists && ask.tool == "Write" // the only one that puts a new file in the place of an old one
                    if (f.hunks.isNotEmpty() || gone) Text(stringResource(if (gone) R.string.permission_replaces else if (file.exists) R.string.permission_changes else R.string.permission_new), color = if (gone) tm.warn else tm.fg2, style = Type.control)
                    if (file.hidden) Text(stringResource(R.string.permission_hidden), color = tm.warn, style = Type.control)
                }
                f.hunks.forEach { h ->
                    val c = tm
                    Text(buildAnnotatedString { diffLines(h).forEach { l -> withStyle(SpanStyle(color = when (l[0]) { '+' -> c.done; '-' -> c.err; else -> c.fg2 })) { append(visible(l)); append('\n') } } }, style = Type.code)
                }
                f.fields.forEach { Part(null, it.value, it.name) }
                if (f.command == null && f.file == null && f.fields.isEmpty() && !f.odd) Text(stringResource(R.string.permission_empty), color = tm.fg2, style = Type.control)
            }
        }
    }
}

@Composable
private fun Part(title: Int?, text: String, name: String = "") {
    Text(if (title == null) visible(name) else stringResource(title), color = tm.fg3, style = Type.meta)
    Text(visible(text), color = tm.fg, style = Type.code)
}

/** Yes, or no with a reason. Yes only when all of it is here and was in sight. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Decide(ask: Ask, state: Answers.State?, yes: Int, no: Int, reason: Int, seen: Boolean, ready: Boolean, say: (Boolean, JsonObject?, String) -> Unit) {
    if (outcome(state)) return
    val why = rememberTextFieldState()
    if (!ask.whole) Hint(if (ask.missing > 0) stringResource(R.string.permission_missing, ask.missing) else stringResource(R.string.permission_cut))
    else {
        if (ask.kind == "permission" && ask.full == null && ask.tool.isNotEmpty()) Hint(stringResource(R.string.permission_old)) // without a tool it is a whole sentence: may it use a site
        if (!seen) Hint(stringResource(R.string.permission_read_on))
    }
    Words(why, reason, "why")
    FlowRow(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        MainButton(stringResource(yes), Modifier.testTag("allow"), enabled = ask.whole && seen && ready) { say(true, null, "") }
        QuietButton(stringResource(no), Modifier.testTag("deny"), enabled = ready) { say(false, null, why.text.toString()) }
    }
}

@Composable
private fun Hint(text: String) = Text(text, Modifier.padding(top = 10.dp), color = tm.warn, style = Type.control)

/** What became of the answer; true: it is on its way or there, so there is nothing left to press. */
@Composable
private fun outcome(state: Answers.State?): Boolean {
    val text = when (state) { null -> return false; Answers.State.Going -> R.string.answer_going; Answers.State.Done -> R.string.answer_done; Answers.State.Already -> R.string.answer_already; Answers.State.Lost -> R.string.answer_lost }
    Text(stringResource(text), Modifier.padding(top = 10.dp).testTag("outcome").semantics { liveRegion = LiveRegionMode.Polite }, color = if (state == Answers.State.Lost) tm.warn else tm.fg2, style = Type.control)
    return state != Answers.State.Lost
}

@Composable
private fun Words(field: TextFieldState, label: Int, tag: String) {
    val words = stringResource(label); val shape = RoundedCornerShape(12.dp)
    BasicTextField(
        field, Modifier.padding(top = 12.dp).fillMaxWidth().testTag(tag).semantics { contentDescription = words }, textStyle = Type.row.copy(color = tm.fg), cursorBrush = SolidColor(tm.fg),
        inputTransformation = InputTransformation.maxLength(2000), // the PC takes no more
        lineLimits = TextFieldLineLimits.MultiLine(maxHeightInLines = 5), keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        decorator = { inner -> Box(Modifier.heightIn(min = 48.dp).clip(shape).border(1.dp, tm.line2, shape).padding(horizontal = 14.dp, vertical = 12.dp)) { if (field.text.isEmpty()) Text(words, color = tm.fg3, style = Type.row); inner() } },
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Questions(questions: List<Question>, state: Answers.State?, ready: Boolean, say: (Boolean, JsonObject?, String) -> Unit) {
    var picked by rememberSaveable { mutableStateOf(List(questions.size) { emptyList<String>() }) }
    val own = questions.map { rememberTextFieldState() }
    val open = state == null || state == Answers.State.Lost
    questions.forEachIndexed { i, q ->
        val mine = picked.getOrNull(i).orEmpty()
        fun put(l: List<String>) { picked = List(questions.size) { n -> if (n == i) l else picked.getOrNull(n).orEmpty() } }
        Column(Modifier.padding(bottom = 14.dp)) {
            if (q.header.isNotEmpty()) Text(q.header, color = tm.fg3, style = Type.meta)
            Text(q.question, color = tm.fg, style = Type.row.copy(fontWeight = FontWeight.W600))
            if (q.options.isNotEmpty()) Text(stringResource(if (q.multi) R.string.pick_many else R.string.pick_one), Modifier.padding(top = 2.dp, bottom = 4.dp), color = tm.fg3, style = Type.meta)
            q.options.forEach { o ->
                val on = o.label in mine
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(if (on) tm.sel else tm.raise).then(
                        if (q.multi) Modifier.toggleable(on, open, Role.Checkbox) { put(if (on) mine - o.label else mine + o.label) }
                        else Modifier.selectable(on, open, Role.RadioButton) { own[i].clearText(); put(listOf(o.label)) }, // one answer: a pick takes the place of own words
                    ).heightIn(min = 48.dp).padding(horizontal = 8.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (q.multi) Checkbox(on, null, enabled = open) else RadioButton(on, null, enabled = open)
                    Column(Modifier.weight(1f)) { Text(o.label, color = tm.fg, style = Type.row); if (o.description.isNotEmpty()) Text(o.description, color = tm.fg2, style = Type.meta) }
                }
            }
            if (open) Words(own[i], R.string.own_words, "own:$i")
            if (!q.multi) LaunchedEffect(own[i]) { snapshotFlow { own[i].text.isNotBlank() }.collect { if (it) put(emptyList()) } }
        }
    }
    if (outcome(state)) return
    val answers = answersOf(questions, picked.map { it.toSet() }.let { p -> List(questions.size) { p.getOrElse(it) { emptySet() } } }, own.map { it.text.toString() })
    FlowRow(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        MainButton(stringResource(R.string.question_send), Modifier.testTag("allow"), enabled = answers != null && ready) { say(true, answers, "") }
        QuietButton(stringResource(R.string.question_skip), Modifier.testTag("deny"), enabled = ready) { say(false, null, "") }
    }
}

/** What is said in place of a card that closed by itself. */
@Composable
fun ClosedEntry(c: Closed, why: Closed.Why) {
    val what = when (c.ask.kind) { "plan" -> stringResource(R.string.plan); "question" -> c.ask.questions.firstOrNull()?.question.orEmpty().ifEmpty { stringResource(R.string.question) }; else -> c.ask.tool.ifEmpty { visible(c.ask.detail) } }
    Event("closed", stringResource(if (why == Closed.Why.Elsewhere) R.string.closed_elsewhere else R.string.closed_over, what))
}

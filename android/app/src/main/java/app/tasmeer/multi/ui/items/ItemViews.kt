package app.tasmeer.multi.ui.items

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import app.tasmeer.multi.R
import app.tasmeer.multi.core.*
import app.tasmeer.multi.ui.*
import app.tasmeer.multi.ui.activity.PlanEntry
import app.tasmeer.multi.ui.activity.QuestionEntry
import app.tasmeer.multi.ui.activity.StepsEntry
import app.tasmeer.multi.ui.visual.FileRefs
import app.tasmeer.multi.ui.visual.FilesEntry
import app.tasmeer.multi.ui.visual.VisualEntry
import java.io.File
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.JsonObject

/** What an entry may do. The entries get only this: none of them knows the network or the storage. */
interface ItemActions {
    /** The answer to an [Ask]. [answers] is what the person picked, for a question. */
    fun answer(askId: String, allow: Boolean, answers: JsonObject? = null, message: String? = null)
    /** Loads one file of this chat into the app's cache. Throws CallError or NoAnswer. */
    suspend fun file(ref: FileRef): File
    /** The files on their way: a file's id -> how many bytes are here. */
    val loading: StateFlow<Map<String, Long>> get() = NOTHING_LOADS
    fun cancel(ref: FileRef) {}
    /** The person tapped a file. */
    fun open(ref: FileRef)
    /** Puts words into the message box. Nothing is ever sent by an entry. */
    fun suggest(text: String)
    fun stop()
}
private val NOTHING_LOADS = MutableStateFlow(emptyMap<String, Long>())

/**
 * The one place that says how each kind of entry looks. `when` is the registry: a new [Item] type does not compile until it has
 * its line here. Steps that follow each other come together, see [StepsEntry]; an answer's Markdown is drawn block by block by the chat.
 */
@Composable
fun ItemView(item: Item, actions: ItemActions) {
    when (item) {
        is UserItem -> UserBubble(item.text, item.at, from = item.from) { if (item.files.isNotEmpty()) FileRefs(item.files, actions) }
        is AssistantItem -> MarkdownText(item.text)
        is StepItem -> StepsEntry(listOf(item), actions)
        is PlanItem -> PlanEntry(item, actions)
        is QuestionItem -> QuestionEntry(item, actions)
        is FilesItem -> FilesEntry(item, actions)
        is VisualItem -> VisualEntry(item, actions)
        is SwitchItem -> Line(
            stringResource(R.string.switch_line, item.from, item.to) +
                when (item.why) { "limit" -> ": " + stringResource(R.string.switch_limit); "low" -> ": " + stringResource(R.string.switch_low); "preferred" -> ": " + stringResource(R.string.switch_preferred); else -> "" },
        )
        is NoteItem -> Line(item.text)
        is ErrorItem -> Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Icon(Icons.alert, null, Modifier.size(18.dp), tint = tm.err)
            SelectionContainer { Text(item.text, color = tm.err, style = Type.control) }
        }
        is UnknownItem -> Line(stringResource(R.string.unknown_item) + if (item.text.isEmpty()) "" else ": " + item.text)
    }
}

/** An event of the chat: one quiet line in the middle. */
@Composable
private fun Line(text: String) = Text(text, Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp), color = tm.fg3, style = Type.meta, textAlign = TextAlign.Center)

/** What the person wrote, at the right. [from]: another chat wrote it, and that is said. */
@Composable
fun UserBubble(text: String, at: Long, from: String? = null, under: (@Composable () -> Unit)? = null, files: @Composable () -> Unit = {}) = Column(Modifier.fillMaxWidth().padding(top = 10.dp, bottom = 6.dp), horizontalAlignment = Alignment.End) {
    val you = if (from.isNullOrEmpty()) stringResource(R.string.you) else stringResource(R.string.from_chat, from)
    Column(Modifier.padding(start = 44.dp).widthIn(max = 560.dp).clip(RoundedCornerShape(16.dp)).background(tm.bubble).padding(horizontal = 14.dp, vertical = 11.dp)) {
        if (!from.isNullOrEmpty()) Text(you, Modifier.padding(bottom = 4.dp), color = tm.fg3, style = Type.meta)
        files()
        if (text.isNotEmpty()) SelectionContainer { Text(text, Modifier.semantics { contentDescription = "$you: $text" }, color = tm.fg, style = Type.body) }
    }
    Box(Modifier.padding(top = 5.dp, end = 4.dp)) { if (under != null) under() else if (at > 0) Text(moment(LocalContext.current, at, System.currentTimeMillis()), color = tm.fg3, style = Type.meta) }
}

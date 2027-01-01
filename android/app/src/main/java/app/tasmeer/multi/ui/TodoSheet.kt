package app.tasmeer.multi.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.R
import app.tasmeer.multi.core.CallError
import app.tasmeer.multi.core.LinkState
import app.tasmeer.multi.core.MyTodo
import app.tasmeer.multi.core.MyTodoItem
import app.tasmeer.multi.core.NoAnswer
import app.tasmeer.multi.data.Repo
import kotlinx.serialization.json.put

/** The person's own to-do list of one chat, the same one as in the window's side panel (Jan 1, 2027). What ran and finished leaves it on the PC. */
@Composable
fun TodoSheet(repo: Repo, key: String, running: Boolean, onClose: () -> Unit) {
    val link by repo.link.collectAsStateWithLifecycle(); val online = link is LinkState.Online
    val tick by repo.myTodoTick.collectAsStateWithLifecycle()
    var list by remember(key) { mutableStateOf<MyTodo?>(null) }
    var why by remember(key) { mutableStateOf<Int?>(null) }
    var writing by remember(key) { mutableStateOf(setOf<String>()) }
    // what the box is for (new, text, prompt), the item's id, and the words in it
    var box by rememberSaveable(key) { mutableStateOf<List<String>?>(null) }
    var drop by remember(key) { mutableStateOf<MyTodoItem?>(null) }
    LaunchedEffect(key, tick, online) {
        try { list = repo.myTodo(key); why = null }
        catch (_: NoAnswer) { why = R.string.mytodo_offline }
        catch (e: CallError) { why = if (e.code == "not-allowed") R.string.mytodo_old else R.string.mytodo_failed } // a PC from before has no such call
        catch (_: IllegalArgumentException) { why = R.string.mytodo_failed }
    }

    Sheet(onClose) {
        Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.mytodo), Modifier.weight(1f).semantics { heading() }, color = tm.fg, style = Type.title)
            if (list != null) QuietButton(stringResource(R.string.mytodo_add), Modifier.testTag("my-todo-add"), enabled = online) { box = arrayListOf("new", "", "") }
        }
        val l = list
        if (l == null) { why?.let { Text(stringResource(it), Modifier.padding(20.dp), color = tm.fg2, style = Type.body) }; return@Sheet }
        if (l.items.isEmpty()) { Text(stringResource(R.string.mytodo_help), Modifier.padding(20.dp), color = tm.fg2, style = Type.body); return@Sheet }
        l.items.forEach { x ->
            val busy = x.id in writing
            Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 8.dp, top = 8.dp)) {
                Checkbox(x.on, { on -> repo.myTodoSet(key, "on", args = { put("id", x.id); put("on", on) }) { list = it } }, Modifier.testTag("my-todo-on").semantics { contentDescription = x.text }, enabled = online)
                Column(Modifier.weight(1f)) {
                    Column(Modifier.fillMaxWidth().clickable(enabled = online, role = Role.Button) { box = arrayListOf("text", x.id, x.text) }.heightIn(min = 48.dp).padding(vertical = 12.dp)) {
                        Text(x.text, color = tm.fg, style = Type.row)
                        x.by?.let { Text(it, color = tm.fg3, style = Type.meta) }
                        Text(if (busy) stringResource(R.string.mytodo_writing) else x.prompt.ifBlank { stringResource(R.string.mytodo_draft) }, color = tm.fg3, style = Type.meta, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        QuietButton(stringResource(R.string.mytodo_prompt), Modifier.testTag("my-todo-prompt"), enabled = online && !busy) { box = arrayListOf("prompt", x.id, x.prompt) }
                        QuietButton(stringResource(if (x.prompt.isBlank()) R.string.mytodo_write else R.string.mytodo_write_again), Modifier.testTag("my-todo-write"), enabled = online && !busy) {
                            writing = writing + x.id; repo.myTodoPrompt(key, x.id) { r -> writing = writing - x.id; if (r != null) list = r }
                        }
                    }
                }
                IconAction(Icons.trash, R.string.mytodo_delete, Modifier.testTag("my-todo-delete"), enabled = online) { drop = x }
            }
        }
        SectionTitle(stringResource(R.string.mytodo_how))
        listOf(Triple("one", R.string.mytodo_one, R.string.mytodo_one_help), Triple("agents", R.string.mytodo_agents, R.string.mytodo_agents_help)).forEach { (mode, name, under) ->
            ChoiceRow(stringResource(name), l.mode == mode, online, stringResource(under)) { repo.myTodoSet(key, "mode", args = { put("mode", mode) }) { list = it } }
        }
        val ready = l.items.count { it.on && it.prompt.isNotBlank() }
        Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            MainButton(if (ready > 0) stringResource(R.string.mytodo_run, ready) else stringResource(R.string.mytodo_run_none), Modifier.fillMaxWidth().testTag("my-todo-run"), enabled = online && !running && ready > 0) { repo.myTodoRun(key, onClose) }
            (if (running) R.string.mytodo_busy else if (ready == 0) R.string.mytodo_choose else null)?.let { Text(stringResource(it), color = tm.fg3, style = Type.meta) }
        }
    }

    box?.let { (what, id, start) ->
        val prompt = what == "prompt"
        TextDialog(
            stringResource(if (prompt) R.string.mytodo_prompt else if (what == "new") R.string.mytodo_new else R.string.mytodo_text), start, lines = 10,
            fits = { online && it.length <= (if (prompt) 8000 else 2000) && (prompt || it.isNotBlank()) },
            onSave = { t ->
                repo.myTodoSet(key, if (what == "new") "add" else "edit", failed = { box = arrayListOf(what, id, t) }, args = { if (what != "new") put("id", id); put(if (prompt) "prompt" else "text", t) }) { list = it }
            },
            onClose = { box = null },
        )
    }
    drop?.let { x -> Confirm(stringResource(R.string.mytodo_delete_ask), x.text, stringResource(R.string.mytodo_delete), { drop = null; repo.myTodoSet(key, "remove", args = { put("id", x.id) }) { list = it } }) { drop = null } }
}

package app.tasmeer.multi.ui.artifacts

import android.app.Activity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.R
import app.tasmeer.multi.core.Artifact
import app.tasmeer.multi.core.CallError
import app.tasmeer.multi.core.LinkState
import app.tasmeer.multi.core.NoAnswer
import app.tasmeer.multi.data.Notice
import app.tasmeer.multi.data.Repo
import app.tasmeer.multi.preview.Preview
import app.tasmeer.multi.ui.IconAction
import app.tasmeer.multi.ui.Icons
import app.tasmeer.multi.ui.LinkStrip
import app.tasmeer.multi.ui.QuietButton
import app.tasmeer.multi.ui.TopBar
import app.tasmeer.multi.ui.Type
import app.tasmeer.multi.ui.ago
import app.tasmeer.multi.ui.barInsets
import app.tasmeer.multi.ui.tm
import app.tasmeer.multi.ui.visual.FileRow
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * What the chats showed, newest first: of one chat ([chat] is its key), or of all of them. The PC makes the list from the chats' own history each time, so
 * the way back to a chat is right after any restart; the phone keeps nothing of it.
 */
@Composable
fun ArtifactsScreen(repo: Repo, chat: String?, openChat: (key: String) -> Unit, onBack: () -> Unit) = Column(Modifier.fillMaxSize()) {
    val link by repo.link.collectAsStateWithLifecycle(); val online = link is LinkState.Online
    var list by remember { mutableStateOf<List<Artifact>?>(null) }; var failed by remember { mutableStateOf(false) }; var turn by remember { mutableIntStateOf(0) }
    LaunchedEffect(online, turn) {
        if (!online) return@LaunchedEffect
        try { list = repo.artifacts(chat); failed = false } catch (_: NoAnswer) { /* the next connection asks again */ } catch (_: CallError) { failed = true } catch (_: IllegalArgumentException) { failed = true }
    }
    val context = LocalContext.current; val scope = rememberCoroutineScope()
    // "Ask about this" was tapped in there: to the chat whose message box has the question now
    var shown by rememberSaveable { mutableStateOf("") }
    val show = rememberLauncherForActivityResult(StartActivityForResult()) { if (it.resultCode == Activity.RESULT_OK && shown.isNotEmpty()) openChat(shown) }
    fun open(a: Artifact) {
        scope.launch {
            try { val f = repo.file(a.key, a.file); shown = a.key; show.launch(Preview.intent(context, a.file, f, a.key, a.summary)) }
            catch (e: CancellationException) { throw e } catch (_: NoAnswer) { repo.say(Notice.Offline) } catch (e: CallError) { repo.say(if (e.code == "too-big") Notice.FileTooBig else Notice.Failed) } catch (_: Exception) { repo.say(Notice.Failed) }
        }
    }

    TopBar {
        IconAction(Icons.back, R.string.back, Modifier.testTag("back"), onClick = onBack)
        Text(stringResource(if (chat == null) R.string.artifacts else R.string.artifacts_chat), Modifier.weight(1f).semantics { heading() }, color = tm.fg, style = Type.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
        IconAction(Icons.refresh, R.string.artifacts_refresh, enabled = online) { turn++ }
    }
    LinkStrip(link, repo::retry)
    val loading by repo.downloads.now.collectAsStateWithLifecycle()
    LazyColumn(Modifier.fillMaxSize().testTag("artifacts"), contentPadding = barInsets.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom).asPaddingValues()) {
        val all = list
        if (all == null || all.isEmpty()) item {
            Column(Modifier.fillMaxWidth().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(if (failed) R.string.notice_failed else if (all != null) R.string.artifacts_none else if (online) R.string.artifacts_loading else R.string.link_off), color = tm.fg3, style = Type.control, textAlign = TextAlign.Center)
                if (failed) QuietButton(stringResource(R.string.try_again)) { failed = false; turn++ }
            }
        } else items(all, key = { it.key + "\n" + it.id }) { a -> Row(a, loading[a.file.id], chat == null, { open(a) }, { repo.cancelFile(a.file) }, { openChat(a.key) }) }
    }
}

@Composable
private fun Row(a: Artifact, here: Long?, chatToo: Boolean, onOpen: () -> Unit, onCancel: () -> Unit, onChat: () -> Unit) = Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 10.dp).testTag("artifact")) {
    val title = a.title.ifEmpty { a.file.name }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(title, Modifier.weight(1f), color = tm.fg, style = Type.row.copy(fontWeight = FontWeight.W500), maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text(ago(a.at), Modifier.padding(start = 10.dp), color = tm.fg3, style = Type.meta)
    }
    if (a.summary.isNotEmpty()) Text(a.summary, Modifier.padding(top = 2.dp), color = tm.fg2, style = Type.control, maxLines = 4, overflow = TextOverflow.Ellipsis)
    Box(Modifier.padding(top = 8.dp)) { FileRow(a.file, here, onOpen, onCancel) }
    if (chatToo) {
        val name = a.chatTitle.ifEmpty { stringResource(R.string.untitled) }; val words = stringResource(R.string.artifact_chat, name)
        Row(Modifier.fillMaxWidth().clickable(onClick = onChat).semantics(mergeDescendants = true) { contentDescription = words }.heightIn(min = 48.dp).testTag("to-chat"), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(Icons.undo, null, Modifier.size(14.dp), tint = tm.fg3); Text(name, color = tm.fg2, style = Type.meta, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

package app.tasmeer.multi.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.R
import app.tasmeer.multi.core.NewChat
import app.tasmeer.multi.data.Repo

/** A new chat on the PC: where it works, who answers, and the first message. */
@Composable
fun NewChatScreen(repo: Repo, onBack: () -> Unit, onSent: (String) -> Unit) = Column(Modifier.fillMaxSize().imePadding()) {
    val folders by repo.folders.collectAsStateWithLifecycle()
    val accounts by repo.accounts.collectAsStateWithLifecycle()
    val chats by repo.chats.collectAsStateWithLifecycle()
    val link by repo.link.collectAsStateWithLifecycle()
    var pickedFolder by rememberSaveable { mutableStateOf<String?>(null) }
    var pickedAccount by rememberSaveable { mutableStateOf<String?>(null) }
    var pickedModel by rememberSaveable { mutableStateOf<String?>(null) }
    var pickedEffort by rememberSaveable { mutableStateOf<String?>(null) }
    var mode by rememberSaveable { mutableStateOf("edit") }

    // as in the newest chat, until the person picks something else
    val last = chats?.firstOrNull()
    val folder = folders.find { it.id == pickedFolder } ?: folders.find { it.name == last?.folder } ?: folders.firstOrNull()
    val account = accounts.find { it.id == pickedAccount && !it.off } ?: accounts.find { it.id == last?.accountId && it.signedIn && !it.off } ?: accounts.find { it.signedIn && !it.off }
    val model = listOf(pickedModel, last?.model).firstOrNull { m -> account?.models?.any { it.id == m } == true } ?: account?.models?.firstOrNull()?.id.orEmpty()
    val effort = listOf(pickedEffort, last?.effort).firstOrNull { it in account?.efforts.orEmpty() }.orEmpty()

    TopBar {
        IconAction(Icons.back, R.string.back, onClick = onBack)
        Text(stringResource(R.string.new_chat), Modifier.padding(start = 4.dp).semantics { heading() }, color = tm.fg, style = Type.title)
    }
    LinkStrip(link, repo::retry)
    LazyColumn(Modifier.weight(1f).windowInsetsPadding(barInsets.only(WindowInsetsSides.Horizontal)).testTag("folders")) {
        item { SectionTitle(stringResource(R.string.folder_pick)) }
        items(folders, key = { it.id }) { f -> ChoiceRow(f.name, f.id == folder?.id, lead = { ProjectBadge(f.name) }) { pickedFolder = f.id } }
        item { Spacer(Modifier.padding(8.dp)) }
    }
    Composer(
        repo, Repo.NEW, accounts, account?.id.orEmpty(), model, effort, mode, working = false, hint = R.string.message_hint_first, ready = folder != null && account != null,
        onAccount = { pickedAccount = it }, onModel = { pickedModel = it }, onEffort = { pickedEffort = it }, onMode = { mode = it },
        onSend = { text, files -> if (folder != null && account != null) onSent(repo.sendNew(NewChat(folder.id, account.id, model, effort, mode), text, files)) },
    )
}

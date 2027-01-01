package app.tasmeer.multi.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.R
import androidx.compose.ui.graphics.Color
import app.tasmeer.multi.core.Account
import app.tasmeer.multi.core.Chat
import app.tasmeer.multi.core.LinkState
import app.tasmeer.multi.core.Outgoing
import app.tasmeer.multi.data.Repo

@Composable
fun ChatListScreen(repo: Repo, onOpen: (String) -> Unit, onNew: () -> Unit, onSettings: () -> Unit, onArtifacts: () -> Unit, onProjects: () -> Unit) = Column(Modifier.fillMaxSize()) {
    val link by repo.link.collectAsStateWithLifecycle()
    val chats by repo.chats.collectAsStateWithLifecycle()
    val found by repo.found.collectAsStateWithLifecycle()
    val more by repo.moreChats.collectAsStateWithLifecycle()
    val accounts by repo.accounts.collectAsStateWithLifecycle()
    val outbox by repo.outbox.collectAsStateWithLifecycle()
    var query by rememberSaveable { mutableStateOf("") }
    var sheet by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(query, link is LinkState.Online) { if (link is LinkState.Online || query.isBlank()) repo.search(query) }

    TopBar {
        Spacer(Modifier.width(16.dp))
        Image(painterResource(R.drawable.brand), null, Modifier.size(26.dp))
        Text(stringResource(R.string.app_name), Modifier.weight(1f).padding(start = 12.dp).semantics { heading() }, color = tm.fg, style = Type.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
        IconAction(Icons.list, R.string.projects, Modifier.testTag("projects"), onClick = onProjects)
        IconAction(Icons.file, R.string.artifacts, Modifier.testTag("artifacts-all"), onClick = onArtifacts)
        if (accounts.isNotEmpty()) {
            val words = stringResource(R.string.accounts)
            // the account that answered last: most likely the one that answers next
            val last = chats?.firstOrNull()?.accountId
            Box(Modifier.size(48.dp).clip(RoundedCornerShape(24.dp)).clickable { sheet = true }.testTag("accounts").semantics { contentDescription = words }, contentAlignment = Alignment.Center) {
                SeatToken(accounts.find { it.id == last } ?: accounts.first(), 24.dp)
            }
        }
        IconAction(Icons.settings, R.string.settings, Modifier.testTag("settings"), onClick = onSettings)
    }
    LinkStrip(link, repo::retry)
    UpdateStrip()
    Row(Modifier.windowInsetsPadding(barInsets.only(WindowInsetsSides.Horizontal)).padding(start = 12.dp, end = 4.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        SearchBox(query, { query = it }, Modifier.weight(1f))
        IconAction(Icons.compose, R.string.new_chat, Modifier.testTag("new-chat"), tint = tm.fg, onClick = onNew)
    }

    val state = rememberLazyListState()
    LaunchedEffect(state, more) {
        if (more) snapshotFlow { state.layoutInfo.run { (visibleItemsInfo.lastOrNull()?.index ?: 0) >= totalItemsCount - 6 } to state.layoutInfo.totalItemsCount }.collect { (end, _) -> if (end) repo.moreChats() }
    }
    val unsent = outbox.groupBy { it.key }
    val pad = barInsets.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom).union(WindowInsets.ime.only(WindowInsetsSides.Bottom)).asPaddingValues()
    LazyColumn(Modifier.fillMaxSize().testTag("chats"), state, contentPadding = pad) {
        val all = chats
        when {
            query.isNotBlank() -> {
                val l = found
                if (l == null) word(if (link is LinkState.Online) R.string.chats_loading else R.string.link_off) else if (l.isEmpty()) word(R.string.search_none)
                else rows("f", l, unsent, accounts, onOpen)
            }
            else -> {
                items(unsent[""].orEmpty(), key = { it.shownIn }) { o -> UnsentRow(o) { onOpen(o.shownIn) } }
                if (all == null) word(if (link is LinkState.Online || link is LinkState.Connecting) R.string.chats_loading else R.string.link_off)
                else if (all.isEmpty()) word(R.string.chats_none)
                else {
                    val waiting = all.filter { it.state == "waiting" }
                    val pinned = all.filter { it.pinned && it.state != "waiting" }
                    if (waiting.isNotEmpty()) {
                        // only what waits for the person stands on clay (Dec 27, 2026)
                        item("t-w") { Box(Modifier.needs(RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp))) { SectionTitle(stringResource(R.string.needs_you)) } }
                        items(waiting, key = { "w" + it.key }) { c ->
                            val end = if (c === waiting.last()) 16.dp else 0.dp
                            Box(Modifier.needs(RoundedCornerShape(bottomStart = end, bottomEnd = end))) { ChatRow(c, unsent.containsKey(c.key), accounts.find { it.id == c.accountId }) { onOpen(c.key) } }
                        }
                    }
                    if (pinned.isNotEmpty()) { item("t-p") { SectionTitle(stringResource(R.string.pinned)) }; rows("p", pinned, unsent, accounts, onOpen) }
                    item("t-c") { SectionTitle(stringResource(R.string.chats)) }
                    rows("c", all.filter { !it.pinned && it.state != "waiting" }, unsent, accounts, onOpen)
                }
            }
        }
    }
    if (sheet) AccountsSheet(repo) { sheet = false }
}

private fun LazyListScope.word(text: Int) = item { Text(stringResource(text), Modifier.fillMaxWidth().padding(32.dp), color = tm.fg3, style = Type.control, textAlign = TextAlign.Center) }
private fun LazyListScope.rows(part: String, l: List<Chat>, unsent: Map<String, List<Outgoing>>, accounts: List<Account>, onOpen: (String) -> Unit) =
    items(l, key = { part + it.key }) { c -> ChatRow(c, unsent.containsKey(c.key), accounts.find { it.id == c.accountId }) { onOpen(c.key) } }

private fun Modifier.needs(shape: RoundedCornerShape) = fillMaxWidth().padding(horizontal = 6.dp).clip(shape).background(Color(0x29d97757))

@Composable
private fun SearchBox(value: String, onChange: (String) -> Unit, modifier: Modifier) {
    val label = stringResource(R.string.search)
    BasicTextField(
        value, onChange, modifier.testTag("search").semantics { contentDescription = label }, singleLine = true, textStyle = Type.row.copy(color = tm.fg), cursorBrush = SolidColor(tm.fg),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        decorationBox = { inner ->
            Row(Modifier.clip(RoundedCornerShape(12.dp)).background(tm.bubble).heightIn(min = 48.dp).padding(start = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.search, null, Modifier.size(18.dp), tint = tm.fg3)
                Box(Modifier.weight(1f).padding(horizontal = 10.dp)) { if (value.isEmpty()) Text(label, color = tm.fg3, style = Type.row); inner() }
                if (value.isNotEmpty()) IconAction(Icons.close, R.string.search_clear) { onChange("") }
            }
        },
    )
}

@Composable
private fun ChatRow(c: Chat, unsent: Boolean, account: Account?, onClick: () -> Unit) {
    val news = c.unread || c.state != "idle"
    val state = when (c.state) { "working" -> R.string.state_working; "waiting" -> R.string.state_waiting; "queued" -> R.string.state_queued; "background" -> R.string.state_background; else -> null }
    // one line, as in the window on the PC: the name, what it is doing, who answers (Dec 27, 2026); the helper agents that work in it are lines under it (Dec 29, 2026)
    Column(Modifier.fillMaxWidth().padding(horizontal = 8.dp).clip(RoundedCornerShape(12.dp)).clickable(onClick = onClick).heightIn(min = 48.dp).padding(horizontal = 12.dp, vertical = 9.dp), verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                c.title.ifEmpty { stringResource(R.string.untitled) }, Modifier.weight(1f), color = if (news) tm.fg else tm.fg.copy(alpha = 0.82f),
                style = Type.row.copy(fontWeight = if (news) FontWeight.W500 else FontWeight.W400), maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
            if (unsent) Text(stringResource(R.string.not_sent), color = tm.warn, style = Type.meta)
            if (c.state == "working" || c.state == "background") WorkingBars()
            if (state != null) Text(stringResource(state), color = if (c.state == "waiting") tm.warn else tm.fg2, style = Type.meta)
            else {
                val unread = stringResource(R.string.unread)
                if (c.unread) Box(Modifier.semantics { contentDescription = unread }) { Dot(tm.done) }
                Text(ago(c.updatedAt), color = tm.fg3, style = Type.meta)
            }
            if (account != null) SeatToken(account, 18.dp)
        }
        c.helpers.take(5).forEach { HelperLine(it, Modifier.padding(start = 8.dp)) }
        if (c.helpers.size > 5) Text(stringResource(R.string.helpers_more, c.helpers.size - 5), Modifier.padding(start = 30.dp), color = tm.fg3, style = Type.meta)
    }
}

/** A new chat that is still only on this phone. */
@Composable
private fun UnsentRow(o: Outgoing, onClick: () -> Unit) = Column(Modifier.fillMaxWidth().padding(horizontal = 8.dp).clip(RoundedCornerShape(12.dp)).clickable(onClick = onClick).heightIn(min = 60.dp).padding(horizontal = 12.dp, vertical = 9.dp)) {
    Text(stringResource(if (o.state == Outgoing.State.Waiting) R.string.sending_later else R.string.not_sent), color = tm.warn, style = Type.meta)
    Text(o.text, Modifier.padding(top = 4.dp), color = tm.fg, style = Type.row, maxLines = 1, overflow = TextOverflow.Ellipsis)
}

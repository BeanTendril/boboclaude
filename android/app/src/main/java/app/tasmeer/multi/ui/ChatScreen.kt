package app.tasmeer.multi.ui

import app.tasmeer.multi.core.Around
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.R
import app.tasmeer.multi.core.*
import app.tasmeer.multi.data.Echo
import app.tasmeer.multi.data.Notice
import app.tasmeer.multi.data.Repo
import app.tasmeer.multi.preview.Preview
import app.tasmeer.multi.ui.activity.AskEntry
import app.tasmeer.multi.ui.activity.BackgroundEntry
import app.tasmeer.multi.ui.activity.MemoryEntry
import app.tasmeer.multi.ui.activity.TodoEntry
import app.tasmeer.multi.ui.activity.LiveEntry
import app.tasmeer.multi.ui.activity.ClosedEntry
import app.tasmeer.multi.ui.activity.Folds
import app.tasmeer.multi.ui.activity.Place
import app.tasmeer.multi.ui.activity.StepRowView
import app.tasmeer.multi.ui.activity.Trail
import app.tasmeer.multi.ui.activity.stepRows
import app.tasmeer.multi.ui.items.ItemActions
import app.tasmeer.multi.ui.items.ItemView
import app.tasmeer.multi.ui.items.UserBubble
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import org.commonmark.node.Node

/** One line of the list. An answer takes a line for each of its blocks, so a long one that still grows never moves what is being read. */
private class Line(val key: String, val kind: String, val content: @Composable () -> Unit)

private class MarkdownCache {
    private var had = HashMap<String, List<Node>>()
    private var now = HashMap<String, List<Node>>()
    fun get(text: String): List<Node> = now.getOrPut(text) { had[text] ?: Markdown.blocks(text) }
    /** What the last picture did not use is let go. */
    fun turn() { had = now; now = HashMap() }
}

@Composable
fun ChatScreen(repo: Repo, onArtifacts: (key: String) -> Unit, onProject: (key: String, project: String) -> Unit, onBack: () -> Unit) {
    val opened by repo.open.collectAsStateWithLifecycle()
    val chats by repo.chats.collectAsStateWithLifecycle()
    val outbox by repo.outbox.collectAsStateWithLifecycle()
    val echoes by repo.echoes.collectAsStateWithLifecycle()
    val accounts by repo.accounts.collectAsStateWithLifecycle()
    val link by repo.link.collectAsStateWithLifecycle()
    // while the screen slides away the chat is closed already
    var kept by remember { mutableStateOf(opened) }
    LaunchedEffect(opened) { if (opened != null) kept = opened }
    val open = opened ?: kept
    val key = open?.key.orEmpty()
    val chat = open?.chat ?: chats?.find { it.key == key }
    val mine = outbox.filter { it.shownIn == key }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var myTodo by rememberSaveable { mutableStateOf(false) }
    if (myTodo && chat != null) TodoSheet(repo, key, running = open?.live != null) { myTodo = false }

    val actions = remember(repo, key) {
        object : ItemActions {
            override fun answer(askId: String, allow: Boolean, answers: JsonObject?, message: String?) { repo.answers.give(Answer(key, askId, allow, answers, message)) }
            override val sent = repo.answers.all
            override suspend fun file(ref: FileRef) = repo.file(key, ref)
            override val loading = repo.downloads.now
            override fun cancel(ref: FileRef) { repo.cancelFile(ref) }
            override fun open(ref: FileRef) {
                scope.launch {
                    try { if (!Preview.show(context, ref, repo.file(key, ref), key)) repo.say(Notice.NoPreview) }
                    catch (e: CancellationException) { throw e } catch (_: NoAnswer) { repo.say(Notice.Offline) } catch (e: CallError) { repo.say(if (e.code == "too-big") Notice.FileTooBig else Notice.Failed) } catch (_: Exception) { repo.say(Notice.Failed) }
                }
            }
            override fun suggest(text: String) { repo.giveBack(key, text) }
            override fun stop() { repo.stop(key) }
        }
    }

    Column(Modifier.fillMaxSize().imePadding()) {
        TopBar {
            IconAction(Icons.back, R.string.back, Modifier.testTag("back"), onClick = onBack)
            if (chat != null) { ProjectBadge(chat.folder); Spacer(Modifier.width(10.dp)) }
            val title = chat?.title?.ifEmpty { null } ?: mine.firstOrNull { it.new != null }?.text ?: stringResource(R.string.untitled)
            Text(title, Modifier.weight(1f).semantics { heading() }, color = tm.fg, style = Type.row.copy(fontWeight = FontWeight.W600), maxLines = 1, overflow = TextOverflow.Ellipsis)
            IconAction(Icons.list, R.string.mytodo, Modifier.testTag("my-todo"), enabled = chat != null) { myTodo = true }
            IconAction(Icons.file, R.string.artifacts_chat, Modifier.testTag("artifacts-chat"), enabled = chat != null) { onArtifacts(key) }
        }
        LinkStrip(link, repo::retry)

        val cache = remember { MarkdownCache() }
        val trail = remember(key) { Trail() }
        val place = remember(key) { Place() }
        val folds = rememberSaveable(key, saver = Folds.Saver) { Folds() }
        val answered by repo.answers.all.collectAsStateWithLifecycle()
        val lines = remember(open, mine, echoes, accounts, actions, folds.groups, folds.steps, answered) { if (open == null) emptyList() else lines(open, mine, echoes.filter { it.key == key }, accounts, actions, repo, cache, trail, folds, place, answered) }
        val state = rememberLazyListState()
        val shownLines = remember(lines) { lines.map { it.key } }
        SideEffect { place.hold(state, shownLines, first = 1) } // the "end" line stands before them
        val atEnd by remember { derivedStateOf { state.firstVisibleItemIndex == 0 } }

        LaunchedEffect(state, open?.more, open?.loadingMore, open?.before) { // `before` too: a page that comes within one frame leaves loadingMore as it was
            if (open?.more == true && !open.loadingMore) snapshotFlow { state.layoutInfo.run { (visibleItemsInfo.lastOrNull()?.index ?: 0) >= totalItemsCount - 8 } }.collect { if (it) repo.older() }
        }
        // what the person just sent is always in sight
        val sent = mine.lastOrNull()?.clientId
        LaunchedEffect(sent) { if (sent != null) state.scrollToItem(0) }

        Box(Modifier.weight(1f).fillMaxWidth().windowInsetsPadding(barInsets.only(WindowInsetsSides.Horizontal)), contentAlignment = Alignment.BottomCenter) {
            when {
                open == null || (!open.loaded && lines.isEmpty()) -> Empty(if (link is LinkState.Online) R.string.chat_loading else R.string.link_off)
                open.gone -> Column(Modifier.align(Alignment.Center).padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(stringResource(R.string.chat_gone), color = tm.fg2, style = Type.body, textAlign = TextAlign.Center)
                    QuietButton(stringResource(R.string.chat_gone_back), Modifier.padding(top = 16.dp), onClick = onBack)
                }
                lines.isEmpty() -> Empty(R.string.chat_empty)
                else -> LazyColumn(Modifier.fillMaxSize().testTag("messages"), state, reverseLayout = true, horizontalAlignment = Alignment.CenterHorizontally) {
                    // a line that is always there: while it is in sight, new words push the old ones up instead of coming in below the edge
                    item("end") { Spacer(Modifier.height(8.dp)) }
                    items(lines, key = { it.key }, contentType = { it.kind }) { l -> Box(Modifier.widthIn(max = 736.dp).fillMaxWidth().padding(horizontal = 18.dp)) { l.content() } }
                    if (open.more) item("more") { Text(stringResource(R.string.older_loading), Modifier.padding(20.dp), color = tm.fg3, style = Type.meta) }
                }
            }
            if (!atEnd) IconAction(Icons.arrowDown, R.string.to_end, Modifier.align(Alignment.BottomEnd).padding(end = 12.dp, bottom = 8.dp).background(tm.raise, CircleShape).border(1.dp, tm.line2, CircleShape), tint = tm.fg) { scope.launch { state.scrollToItem(0) } }
        }

        if (open?.gone != true && key.isNotEmpty() && !key.startsWith("out:")) {
            val fit = accounts.filter { chat?.engine != "claude" || it.engine == "claude" } // a Claude Code chat only goes on with Claude
            val working = open?.live != null || chat?.state == "working"
            val projects by repo.projects.collectAsStateWithLifecycle()
            val leads = projects?.find { it.leadKey == key && !it.archived }
            var around by remember(key) { mutableStateOf(Around()) }
            LaunchedEffect(key, working, chat?.accountId) { around = repo.around(key) } // again when a reply ends: it may have changed the branch
            Composer(
                repo, key, fit, chat?.accountId.orEmpty(), chat?.model.orEmpty(), chat?.effort.orEmpty(), mode = chat?.mode.orEmpty(),
                working = working, hint = R.string.message_hint, folder = chat?.folder.orEmpty(), around = around, lead = leads != null, above = { leads?.let { p -> ProjectBar(repo, p, accounts) { onProject(key, p.id) } } },
                onAccount = { repo.setChat(key, accountId = it) }, onModel = { repo.setChat(key, model = it) }, onEffort = { repo.setChat(key, effort = it) }, onMode = { repo.setChat(key, mode = it) },
                onSend = { text, files -> repo.send(key, text, files) },
            )
        } else Spacer(Modifier.windowInsetsPadding(barInsets.only(WindowInsetsSides.Bottom)))
    }
}

@Composable
private fun Empty(text: Int) = Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(stringResource(text), color = tm.fg3, style = Type.control) }

/** The whole chat from the newest line up: what waits to go out, the running answer, then the entries. */
private fun lines(open: OpenChat, mine: List<Outgoing>, echoes: List<Echo>, accounts: List<Account>, actions: ItemActions, repo: Repo, cache: MarkdownCache, trail: Trail, folds: Folds, place: Place, sent: Map<String, Answers.State>): List<Line> {
    val out = ArrayList<Line>()
    fun answer(id: String, text: String) = cache.get(text).forEachIndexed { i, n -> out += Line("$id:$i", "md") { MarkdownBlock(n) } }

    val now = trail.next(open)
    val shown = now.items
    val closed = now.closed.mapNotNull { c -> c.why(sent)?.let { c to it } }.toMutableList()
    // the line about a card that closed by itself stands after what was the last entry then, or after the steps that one belongs to
    fun told(which: (String?) -> Boolean) = closed.removeAll { (c, why) -> which(c.after).also { if (it) out += Line("c:" + c.ask.id, "closed") { ClosedEntry(c, why) } } }
    told { it == null }
    var i = 0
    while (i < shown.size) {
        val item = shown[i]
        if (item is StepItem) { // steps that follow each other are one group, and each of its lines is one of the list's
            val from = i
            while (i < shown.size && shown[i] is StepItem) i++
            val steps = shown.subList(from, i).map { it as StepItem }
            for (row in stepRows(steps, folds)) out += Line(row.key, row::class.java.name) { StepRowView(row, folds) { place.tapped = it } }
            told { id -> steps.any { it.id == id } }
            continue
        }
        if (item is AssistantItem) { answer(now.textKey(item), item.text); out += Line("m:" + item.id, "foot") { Foot(item) } }
        else out += Line("i:" + item.id, item::class.java.name) { ItemView(item, actions) }
        told { it == item.id }
        i++
    }
    told { true } // that entry is not there any more
    for (e in echoes) if (open.queue.none { it.text.trim() == e.message.text.trim() }) out += Line("e:" + e.message.clientId, "user") { UserBubble(e.message.text, e.at) { Names(e.message.files) } }
    answer(now.liveKey, Merge.liveText(open))
    // a list that is all done goes at once, also while the answer still runs (Jan 1, 2027)
    open.todo?.takeIf { t -> t.more > 0 || t.items.any { it.state != "done" } }?.let { out += Line("todo", "todo") { TodoEntry(it, open.live != null) } }
    open.live?.let { l ->
        out += Line("live", "live") { LiveEntry(l, accounts.find { it.id == l.accountId }, actions) }
        l.ask?.let { ask -> out += Line("ask:" + ask.id, "ask") { AskEntry(ask, actions) } }
    }
    if (open.background.isNotEmpty()) out += Line("background", "background") { BackgroundEntry(open.background, actions) }
    open.memory?.takeIf { it.usedPct >= 80 }?.let { out += Line("memory", "memory") { MemoryEntry(it) } }
    for (q in open.queue) out += Line("q:" + q.id, "user") {
        UserBubble(q.text, q.at, under = { Under(stringResource(R.string.queue_title), R.string.take_back) { repo.unqueue(q) } })
    }
    for (o in mine) out += Line("o:" + o.clientId, "user") { UserBubble(o.text, o.at, under = { Unsent(o, repo) }) { Names(o.files) } }
    cache.turn()
    return out.asReversed()
}

/** Time and copy under an answer. */
@Composable
private fun Foot(item: AssistantItem) {
    val copy = rememberCopy()
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (item.at > 0) Text(moment(LocalContext.current, item.at, System.currentTimeMillis()), color = tm.fg3, style = Type.meta)
        IconAction(Icons.copy, R.string.copy, tint = tm.fg3) { copy(item.text) }
    }
}

@Composable
private fun Names(files: List<OutFile>) = files.forEach { Text(it.name, Modifier.padding(bottom = 4.dp), color = tm.fg2, style = Type.meta, maxLines = 1, overflow = TextOverflow.MiddleEllipsis) }

@Composable
private fun Under(text: String, action: Int, tag: String = "take-back", onClick: () -> Unit) = Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
    Text(text, Modifier.weight(1f, fill = false), color = tm.fg3, style = Type.meta)
    QuietButton(stringResource(action), Modifier.testTag(tag), onClick = onClick)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Unsent(o: Outgoing, repo: Repo) {
    val link by repo.link.collectAsStateWithLifecycle()
    when (o.state) {
        Outgoing.State.Waiting -> {
            val text = stringResource(if (link is LinkState.Online) R.string.sending else R.string.sending_later)
            // once it left the phone, only the PC knows whether it arrived
            if (o.tried) Text(text, color = tm.fg3, style = Type.meta) else Under(text, R.string.take_back) { repo.takeBack(o.clientId) }
        }
        Outgoing.State.Uncertain -> Column(Modifier.widthIn(max = 420.dp).testTag("uncertain"), horizontalAlignment = Alignment.End) {
            Text(stringResource(R.string.uncertain_title), color = tm.warn, style = Type.control.copy(fontWeight = FontWeight.W600))
            Text(stringResource(R.string.uncertain_help), color = tm.fg2, style = Type.meta, textAlign = TextAlign.End)
            Choices(R.string.uncertain_there, { repo.drop(o.clientId) }, R.string.uncertain_again) { repo.again(o.clientId) }
        }
        Outgoing.State.Refused -> Column(Modifier.widthIn(max = 420.dp).testTag("refused"), horizontalAlignment = Alignment.End) {
            Text(stringResource(R.string.refused, o.reason.ifEmpty { stringResource(R.string.refused_plain) }), color = tm.err, style = Type.meta, textAlign = TextAlign.End)
            Choices(R.string.take_back, { repo.takeBack(o.clientId) }, R.string.try_again) { repo.again(o.clientId) }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Choices(a: Int, onA: () -> Unit, b: Int, onB: () -> Unit) = FlowRow(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End), verticalArrangement = Arrangement.spacedBy(6.dp)) {
    QuietButton(stringResource(a), onClick = onA)
    QuietButton(stringResource(b), Modifier.testTag("again"), onClick = onB)
}

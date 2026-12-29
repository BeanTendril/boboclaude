package app.tasmeer.multi.ui

import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.R
import app.tasmeer.multi.core.Account
import app.tasmeer.multi.core.Project
import app.tasmeer.multi.core.WorkOut
import app.tasmeer.multi.core.WorkTask
import app.tasmeer.multi.data.Repo
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject

/** The settings of new workers in a few words. */
@Composable
private fun workerWords(p: Project, accounts: List<Account>): String {
    val w = p.worker
    val a = accounts.find { it.id == w.accountId }
    return listOf(
        a?.label.orEmpty(), if (w.model.isEmpty()) "" else modelName(a ?: accounts.find { it.id == p.leadAccount }, w.model),
        if (w.effort.isEmpty()) "" else effortName(w.effort), if (w.mode.isEmpty()) "" else modeName(w.mode).substringBefore(':'),
    ).filter { it.isNotEmpty() }.joinToString(" · ").ifEmpty { stringResource(R.string.as_lead) }
}

@Composable
private fun WorkersSheet(repo: Repo, p: Project, accounts: List<Account>, onClose: () -> Unit) {
    // one change at a time: the PC keeps the others
    fun set(k: String, v: String) { repo.project("update", p.id) { putJsonObject("worker") { put(k, v) } } }
    PickerSheet(
        accounts, p.worker.accountId, p.worker.model, p.worker.effort, p.worker.mode,
        onAccount = { set("accountId", it) }, onModel = { set("model", it) }, onEffort = { set("effort", it) }, onMode = { set("mode", it) },
        workers = true, lead = accounts.find { it.id == p.leadAccount }, onClose = onClose,
    )
}

/** Over the message box of a chat that leads a project: its tasks, and what its workers run with. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ProjectBar(repo: Repo, p: Project, accounts: List<Account>, onTasks: () -> Unit) {
    var sheet by rememberSaveable { mutableStateOf(false) }
    FlowRow(Modifier.widthIn(max = 736.dp).fillMaxWidth().padding(bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        QuietButton(stringResource(R.string.tasks) + " " + p.tasks.size, Modifier.testTag("tasks"), onClick = onTasks)
        QuietButton(stringResource(R.string.workers) + ": " + workerWords(p, accounts), Modifier.testTag("workers")) { sheet = true }
    }
    if (sheet) WorkersSheet(repo, p, accounts) { sheet = false }
}

/** Every project, or one: its tasks, its workers' settings, its rules. [first]: opened from its lead chat. */
@Composable
fun ProjectsScreen(repo: Repo, first: String?, onChat: (String) -> Unit, onBack: () -> Unit) = Column(Modifier.fillMaxSize()) {
    val projects by repo.projects.collectAsStateWithLifecycle()
    val accounts by repo.accounts.collectAsStateWithLifecycle()
    val link by repo.link.collectAsStateWithLifecycle()
    var id by rememberSaveable { mutableStateOf(first) }
    var task by rememberSaveable { mutableStateOf<String?>(null) }
    var making by rememberSaveable { mutableStateOf(false) }
    val p = projects?.find { it.id == id }
    BackHandler(p != null && first == null) { id = null }
    TopBar {
        IconAction(Icons.back, R.string.back) { if (p != null && first == null) id = null else onBack() }
        Column(Modifier.weight(1f).padding(start = 4.dp)) {
            Text(p?.name ?: stringResource(R.string.projects), Modifier.semantics { heading() }, color = tm.fg, style = Type.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (!p?.words.isNullOrEmpty()) Text(p.words, color = tm.fg3, style = Type.meta, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (p == null && projects != null) IconAction(Icons.plus, R.string.project_new, Modifier.testTag("project-new")) { making = true }
    }
    LinkStrip(link, repo::retry)
    LazyColumn(Modifier.fillMaxSize().testTag("project"), contentPadding = barInsets.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom).asPaddingValues()) {
        if (p != null) one(repo, p, accounts, onChat) { task = it }
        else {
            val all = projects.orEmpty().filter { !it.archived }
            if (all.isEmpty()) item { Text(stringResource(if (projects == null) R.string.projects_old else R.string.projects_none), Modifier.padding(20.dp), color = tm.fg3, style = Type.control) }
            items(all, key = { it.id }) { x -> ChoiceRow(x.name, false, under = listOf(x.folder, x.words).filter { it.isNotEmpty() }.joinToString(" · "), lead = { ProjectBadge(x.folder) }) { id = x.id } }
        }
    }
    p?.tasks?.find { it.id == task }?.let { t -> TaskSheet(repo, p, t, onChat) { task = null } }
    if (making) NewProject(repo) { making = false }
}

private val STATES = listOf("waiting" to R.string.task_waiting, "review" to R.string.task_review, "working" to R.string.task_working, "queued" to R.string.task_queued, "done" to R.string.task_done)

private fun LazyListScope.one(repo: Repo, p: Project, accounts: List<Account>, onChat: (String) -> Unit, onTask: (String) -> Unit) {
    if (p.leadKey.isNotEmpty()) item("lead") { QuietButton(stringResource(R.string.project_open), Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) { onChat(p.leadKey) } }
    if (p.helpers.isNotEmpty()) {
        item("helpers") { SectionTitle(stringResource(R.string.helpers_here), p.helpers.size) }
        items(p.helpers) { HelperLine(it, Modifier.padding(horizontal = 20.dp, vertical = 10.dp)) }
    }
    if (p.tasks.isEmpty()) item("none") { Text(stringResource(R.string.tasks_none), Modifier.padding(20.dp), color = tm.fg3, style = Type.control) }
    for ((state, name) in STATES) {
        val l = p.tasks.filter { it.state == state }
        if (l.isEmpty()) continue
        item("s-$state") { SectionTitle(stringResource(name), l.size) }
        items(l, key = { "t-" + it.id }) { t -> TaskRow(t) { onTask(t.id) } }
    }
    item("settings") {
        var workers by rememberSaveable { mutableStateOf(false) }
        var edit by rememberSaveable { mutableStateOf("") }
        var drop by remember { mutableStateOf<String?>(null) }
        var remove by remember { mutableStateOf(false) }
        Column {
            SectionTitle(stringResource(R.string.settings))
            ChoiceRow(stringResource(R.string.workers), false, under = workerWords(p, accounts)) { workers = true }
            ChoiceRow(stringResource(R.string.project_name), false, under = p.name) { edit = "name" }
            ChoiceRow(stringResource(R.string.project_goal), false, under = p.goal.ifEmpty { null }) { edit = "goal" }
            if (p.repo) { // a folder that is not in git cannot go to the cloud
                SectionTitle(stringResource(R.string.project_where))
                ChoiceRow(stringResource(R.string.where_pc), p.where != "cloud") { repo.project("update", p.id) { put("where", "pc") } }
                ChoiceRow(stringResource(R.string.where_cloud), p.where == "cloud") { repo.project("update", p.id) { put("where", "cloud") } }
            }
            SectionTitle(stringResource(R.string.project_rules))
            p.memory.forEach { m -> ChoiceRow(m.text, false) { drop = m.id } }
            QuietButton(stringResource(R.string.rule_add), Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) { edit = "rule" }
            QuietButton(stringResource(R.string.project_remove), Modifier.padding(horizontal = 20.dp, vertical = 20.dp).fillMaxWidth(), danger = true) { remove = true }
        }
        if (workers) WorkersSheet(repo, p, accounts) { workers = false }
        when (edit) {
            "name" -> TextDialog(stringResource(R.string.project_name), p.name, fits = { it.isNotBlank() }, onSave = { v -> repo.project("update", p.id) { put("name", v.trim()) } }) { edit = "" }
            "goal" -> TextDialog(stringResource(R.string.project_goal), p.goal, lines = 8, onSave = { v -> repo.project("update", p.id) { put("goal", v.trim()) } }) { edit = "" }
            "rule" -> TextDialog(stringResource(R.string.rule_add), "", fits = { it.isNotBlank() }, onSave = { v -> repo.project("remember", p.id) { put("line", v.trim()) } }) { edit = "" }
        }
        drop?.let { m -> Confirm(stringResource(R.string.rule_remove), p.memory.find { it.id == m }?.text.orEmpty(), stringResource(R.string.device_remove), { drop = null; repo.project("forget", p.id) { put("line", m) } }, { drop = null }) }
        if (remove) Confirm(stringResource(R.string.project_remove), stringResource(R.string.project_remove_help), stringResource(R.string.device_remove), { remove = false; repo.project("remove", p.id) }, { remove = false })
    }
}

/** As in the window's Tasks panel: the name, where and when, one line of what happened, and its pull requests. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TaskRow(t: WorkTask, onClick: () -> Unit) = Column(Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).testTag("task-${t.id}").padding(horizontal = 20.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
    val now by rememberNow()
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(t.title, Modifier.weight(1f), color = tm.fg, style = Type.row.copy(fontWeight = FontWeight.W500), maxLines = 1, overflow = TextOverflow.Ellipsis)
        Icon(if (t.where == "cloud") Icons.outside else Icons.pc, stringResource(if (t.where == "cloud") R.string.where_cloud else R.string.where_pc), Modifier.size(14.dp), tint = tm.fg3)
        if (t.stateAt > 0) Text(moment(LocalContext.current, t.stateAt, now), color = tm.fg3, style = Type.meta)
    }
    val words = line(t)
    if (words.isNotEmpty()) Text(words, color = tm.fg2, style = Type.control, maxLines = 1, overflow = TextOverflow.Ellipsis)
    val prs = t.outputs.filter { it.kind == "pr" }
    if (prs.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) { prs.forEach { Text(it.label, color = prColor(it), style = Type.meta) } }
}

@Composable
private fun prColor(o: WorkOut) = if (o.checks == "fail") tm.err else if (o.draft || o.state == "closed") tm.fg3 else tm.done

/** The one thing worth knowing about a task now. */
private fun line(t: WorkTask): String = when { t.state == "waiting" && t.question.isNotEmpty() -> t.question; t.state == "queued" && t.why.isNotEmpty() -> t.why; t.state == "working" && t.step.isNotEmpty() -> t.step; else -> t.note }.replace(Regex("[*_`#]+"), "").replace(Regex("\\s+"), " ")

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TaskSheet(repo: Repo, p: Project, t: WorkTask, onChat: (String) -> Unit, onClose: () -> Unit) {
    var write by rememberSaveable { mutableStateOf(false) }
    var remove by remember { mutableStateOf(false) }
    val context = LocalContext.current
    fun web(url: String) { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri())) } }
    Sheet(onClose) {
        Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(t.title, Modifier.semantics { heading() }, color = tm.fg, style = Type.title)
            Text(listOf(stringResource(STATES.find { it.first == t.state }?.second ?: R.string.tasks), stringResource(if (t.where == "cloud") R.string.where_cloud else R.string.where_pc), t.who, t.model, if (t.effort.isEmpty()) "" else effortName(t.effort)).filter { it.isNotEmpty() }.joinToString(" · "), color = tm.fg3, style = Type.meta)
            if (t.question.isNotEmpty()) Text(t.question, color = tm.warn, style = Type.body)
            val text = t.note.ifEmpty { t.last }.ifEmpty { t.brief }
            if (text.isNotEmpty()) Text(text, color = tm.fg2, style = Type.body)
            t.steps.forEach { s -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Icon(if (s.done) Icons.check else Icons.minus, null, Modifier.size(16.dp), tint = tm.fg3); Text(s.text, color = if (s.done) tm.fg3 else tm.fg, style = Type.control) } }
            t.outputs.filter { it.url.startsWith("https://") }.forEach { o -> QuietButton(o.label.ifEmpty { o.url }) { web(o.url) } }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                val works = t.state == "working"
                QuietButton(stringResource(R.string.task_write), Modifier.testTag("task-write")) { write = true }
                if (t.state == "waiting" && t.question.isEmpty()) QuietButton(stringResource(R.string.task_go_on)) { repo.task(p, t, "go-on") }
                if (works || (t.state == "waiting" && t.asking)) QuietButton(stringResource(R.string.stop), Modifier.testTag("task-stop")) { repo.task(p, t, "stop") }
                if (t.state == "review") QuietButton(stringResource(R.string.task_verify)) { repo.task(p, t, "verify") }
                if (t.state == "done") QuietButton(stringResource(R.string.task_reopen)) { repo.task(p, t, "reopen") } else if (!works || t.where == "cloud") QuietButton(stringResource(R.string.task_finish)) { repo.task(p, t, "done") }
                if (!works && (t.where == "cloud" || p.repo)) QuietButton(stringResource(if (t.where == "cloud") R.string.task_to_pc else R.string.task_to_cloud)) { repo.task(p, t, "move", if (t.where == "cloud") "pc" else "cloud") }
                if (t.key.isNotEmpty()) QuietButton(stringResource(R.string.task_chat)) { onClose(); onChat(t.key) }
                if (t.where == "cloud" && t.url.startsWith("https://")) QuietButton(stringResource(R.string.task_web)) { web(t.url) }
                if (!works) QuietButton(stringResource(R.string.task_remove), danger = true) { remove = true }
            }
        }
    }
    if (write) TextDialog(stringResource(R.string.task_write), "", lines = 8, help = t.question, fits = { it.isNotBlank() }, onSave = { repo.task(p, t, "reply", it.trim()) }) { write = false }
    if (remove) Confirm(stringResource(R.string.task_remove), stringResource(R.string.task_remove_help), stringResource(R.string.device_remove), { remove = false; onClose(); repo.task(p, t, "remove") }, { remove = false })
}

/** A chat that is there already leads it: its folder is the project's. */
@Composable
private fun NewProject(repo: Repo, onClose: () -> Unit) {
    val chats by repo.chats.collectAsStateWithLifecycle()
    var lead by rememberSaveable { mutableStateOf<String?>(null) }
    val l = lead
    if (l == null) Sheet(onClose) {
        SectionTitle(stringResource(R.string.project_lead))
        chats.orEmpty().take(30).forEach { c -> ChoiceRow(c.title.ifEmpty { stringResource(R.string.untitled) }, false, under = c.folder) { lead = c.key } }
    }
    else TextDialog(stringResource(R.string.project_name), "", fits = { it.isNotBlank() }, onSave = { v -> repo.project("create") { put("name", v.trim()); put("leadKey", l) } }, onClose = onClose)
}

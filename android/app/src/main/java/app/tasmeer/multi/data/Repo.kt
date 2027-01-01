package app.tasmeer.multi.data

import app.tasmeer.multi.Notify
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.provider.OpenableColumns
import app.tasmeer.multi.BuildConfig
import app.tasmeer.multi.core.*
import app.tasmeer.multi.preview.Downloads
import app.tasmeer.multi.preview.FileCache
import java.io.File
import java.io.IOException
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

/** Said once at the bottom of the screen. */
enum class Notice { NoPreview, Offline, Failed, TooBig, TooMany, Unreadable, KeptOnPc, FileTooBig }

/** Sent, and not yet in the chat the PC shows: keeps the bubble on the screen until then. A message sent into a running reply is read only after its step. */
data class Echo(val key: String, val message: Outgoing, val known: Set<String>, val at: Long)

/** What stands in a message box. [rev] grows only when the text comes from somewhere else than the keyboard. */
data class Draft(val text: String = "", val rev: Int = 0, val files: List<OutFile> = emptyList())

/** Why the pairing screen is there although the phone was paired before. */
enum class Unpaired { Key, Removed, Expired, Version }

/**
 * Everything the screens show and do. One thread ([scope]) owns all of it, so nothing here needs a lock; the screens only read
 * the flows and call the functions, which return at once.
 */
class Repo(private val context: Context) {
    private val thread = Dispatchers.Default.limitedParallelism(1)
    private val scope = CoroutineScope(SupervisorJob() + thread)
    private val disk = Disk(context)
    private val vault by lazy { Vault() }
    private val net = Net()

    private val _pc = MutableStateFlow(disk.pc)
    val pc: StateFlow<Pc?> = _pc
    private val _unpaired = MutableStateFlow<Unpaired?>(null)
    val unpaired: StateFlow<Unpaired?> = _unpaired
    private val _link = MutableStateFlow<LinkState>(LinkState.Off)
    val link: StateFlow<LinkState> = _link

    private val _chats = MutableStateFlow<List<Chat>?>(null)
    /** null: nothing came from the PC yet */
    val chats: StateFlow<List<Chat>?> = _chats
    private val _moreChats = MutableStateFlow(false)
    val moreChats: StateFlow<Boolean> = _moreChats
    private val _found = MutableStateFlow<List<Chat>?>(null)
    /** what the search found; null while there is no search or no answer yet */
    val found: StateFlow<List<Chat>?> = _found
    private val _accounts = MutableStateFlow<List<Account>>(emptyList())
    val accounts: StateFlow<List<Account>> = _accounts
    private val _folders = MutableStateFlow<List<Folder>>(emptyList())
    val folders: StateFlow<List<Folder>> = _folders
    private val _projects = MutableStateFlow<List<Project>?>(null)
    /** null: nothing came yet, or the PC is too old to know them */
    val projects: StateFlow<List<Project>?> = _projects
    private val _open = MutableStateFlow<OpenChat?>(null)
    val open: StateFlow<OpenChat?> = _open
    private val _echoes = MutableStateFlow<List<Echo>>(emptyList())
    val echoes: StateFlow<List<Echo>> = _echoes
    private val _notices = MutableSharedFlow<Notice>(extraBufferCapacity = 4)
    val notices: SharedFlow<Notice> = _notices
    private val _myTodoTick = MutableStateFlow(0)
    /** Grows when the open chat's to-do list changed on the PC: read it again. */
    val myTodoTick: StateFlow<Int> = _myTodoTick
    private val _said = MutableSharedFlow<String>(extraBufferCapacity = 4)
    /** what the PC itself said to the person, in its own words */
    val said: SharedFlow<String> = _said

    private val box = Outbox({ disk.outbox = it }, disk.outbox)
    val outbox: StateFlow<List<Outgoing>> = box.all
    private val _drafts = MutableStateFlow(disk.drafts.mapValues { Draft(it.value) })
    val drafts: StateFlow<Map<String, Draft>> = _drafts

    private var conn: Link? = null
    private var connJob: Job? = null
    private var leaving: Job? = null
    private val sendNow = Channel<Unit>(Channel.CONFLATED)
    /** while a whole picture is under way, what comes in the meantime is written down and applied after it once more */
    private val recorders = ArrayList<MutableList<Pair<String, JsonElement>>>()
    private var searching: Job? = null
    private var loadingChats = false
    /** how far back the list was read page by page; null: not yet. The list of a sync holds old pinned chats too, so its end says nothing. */
    private var chatsFrom: Long? = null

    init {
        disk.sweep(box.all.value.flatMapTo(HashSet()) { o -> o.files.map { it.path } })
        context.getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) { scope.launch { conn?.networkReturned() } }
        })
    }

    // ---- connection ----

    fun foreground() {
        scope.launch {
            leaving?.cancel(); connect()
            conn?.networkReturned() // the phone may have slept: try now, or see whether the line still lives
        }
    }

    /** A minute of grace: a look at another app, a picked photo or a turned phone must not break the connection. */
    fun background() {
        scope.launch {
            disk.drafts = _drafts.value.filterValues { it.text.isNotEmpty() }.mapValues { it.value.text }
            leaving?.cancel()
            leaving = scope.launch { delay(60_000); connJob?.cancel(); connJob = null }
        }
    }

    /** Google changed the phone's address: tell the PC now, connecting for a minute if the app is not running. */
    fun tokenChanged(token: String) {
        scope.launch {
            if (connJob?.isActive == true) runCatching { ask("push-token") { put("token", token) } }
            else { connect(); leaving?.cancel(); leaving = scope.launch { delay(60_000); connJob?.cancel(); connJob = null } } // sync sends it
        }
    }

    private fun connect() {
        val pc = _pc.value ?: return
        if (pc.device.isEmpty() || connJob?.isActive == true) return
        val key = vault.open(pc.box) ?: return lost(Unpaired.Key)
        val l = Link(net.dialer(pc.address), pc.device, { Proof.sign(key, it, pc.device) }, BuildConfig.VERSION_NAME, onReady = { ready() }, onEvent = ::event)
        conn = l
        connJob = scope.launch {
            launch { l.state.collect { seen(it) } }
            l.run()
            seen(l.state.value)
        }.also { j -> j.invokeOnCompletion { scope.launch { if (conn === l && _link.value !is LinkState.Refused) _link.value = LinkState.Off } } }
    }

    private fun seen(s: LinkState) {
        _link.value = s
        val pc = _pc.value ?: return
        when (s) {
            is LinkState.Online -> if (pc.digits != null || pc.host != s.host) keep(pc.copy(digits = null, host = s.host))
            is LinkState.Refused -> lost(
                when {
                    s.why == LinkState.Why.Version -> Unpaired.Version
                    pc.digits != null -> Unpaired.Expired // nobody confirmed it in time, and the PC forgot this phone
                    s.why == LinkState.Why.Removed -> Unpaired.Removed
                    else -> Unpaired.Key
                },
            )
            else -> {}
        }
    }

    private fun keep(pc: Pc?) { disk.pc = pc; _pc.value = pc }

    /** The PC does not take this phone any more: nothing of its chats stays on the screen. What was not sent stays, for a new pairing. */
    private fun lost(why: Unpaired) {
        _unpaired.value = why
        if (why == Unpaired.Version) return // the pairing is good; one of the two needs an update
        val pc = _pc.value ?: return
        keep(Pc(pc.address, host = pc.host))
        clear()
        connJob?.cancel(); connJob = null
    }

    private fun clear() {
        _chats.value = null; _found.value = null; _accounts.value = emptyList(); _folders.value = emptyList(); _projects.value = null; _open.value = null
        _echoes.value = emptyList(); _moreChats.value = false
        downloads.stop(); cache.clear()
    }

    /** null when it worked; else the word of the contract (wrong, expired, locked, busy, bad) or a [Problem]'s name. */
    suspend fun pair(address: String, code: String, name: String): String? = withContext(thread) {
        net.problem(address)?.let { return@withContext it.name }
        val p = try { net.pair(address, code, name) } catch (e: IOException) { return@withContext Net.kindOf(e).name }
        if (p.reply.error.isNotEmpty()) return@withContext p.reply.error
        connJob?.cancel(); connJob = null
        _unpaired.value = null
        keep(Pc(address, p.reply.deviceId, vault.close(p.reply.key), p.digits, _pc.value?.host.orEmpty()))
        connect()
        null
    }

    /** The digits differ, or the person thinks again: this phone lets go of the key, the PC forgets it by itself. */
    fun cancelPairing() { scope.launch { connJob?.cancel(); connJob = null; _unpaired.value = null; _pc.value?.let { keep(Pc(it.address)) } } }

    fun retry() { scope.launch { _unpaired.value = null; connJob?.cancel(); connJob = null; connect() } }

    private fun tellToken() = Notify.token(context) { t -> scope.launch { runCatching { ask("push-token") { put("token", t) } } } }

    /** The password opens the built-in Firebase project; the PC then learns where to send. */
    suspend fun unlockPush(password: String): Boolean =
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) { Notify.unlock(context, password) }.also { if (it) tellToken() }

    /** Off this phone: the key, the unsent messages and everything shown. The PC is told when it can be reached. */
    fun forget() {
        scope.launch {
            val device = _pc.value?.device
            if (!device.isNullOrEmpty() && _link.value is LinkState.Online) runCatching { conn?.call("device-remove", buildJsonObject { put("id", device) }, 3_000) }
            Notify.forget(context)
            connJob?.cancel(); connJob = null; conn = null
            for (o in box.all.value) box.remove(o.clientId)
            _drafts.value = emptyMap()
            clear(); disk.wipe(); vault.forget()
            _unpaired.value = null; _pc.value = null; _link.value = LinkState.Off
        }
    }

    // ---- what comes from the PC ----

    private suspend fun CoroutineScope.ready() {
        while (!sync()) delay(2_000)
        launch { sendLoop() }
    }

    /** The whole picture after every (re)connection. false: no answer, though the line stands. */
    private suspend fun sync(): Boolean {
        val key = _open.value?.takeUnless { it.gone }?.key?.takeUnless { it.startsWith("out:") }
        return try {
            whole({ Wire.decodeFromJsonElement<SyncReply>(ask("sync") { if (key != null) put("open", key) }) }) { r ->
                _chats.value = Merge.sorted(r.chats); _accounts.value = r.accounts; _folders.value = r.folders
                _moreChats.value = r.chats.isNotEmpty(); chatsFrom = null
                val now = _open.value
                if (key != null && now?.key == key) { if (r.open != null) show(key, r.open) else _open.value = now.copy(gone = true, loaded = true, live = null) }
            }
            // where the PC can reach this phone when the app is not running; an older PC does not know the call
            scope.launch {
                runCatching { Wire.decodeFromJsonElement<PushReply>(ask("push-app")).app?.let { Notify.use(context, it) } }
                tellToken()
            }
            // an older PC does not know projects; from here on it tells every change by itself
            scope.launch { _projects.value = runCatching { Wire.decodeFromJsonElement<ProjectsEvent>(ask("projects")).projects }.getOrNull() }
            // the person opened another chat while the answer was under way
            _open.value?.takeIf { it.key != key && !it.loaded }?.let { load(it.key) }
            true
        } catch (e: CallError) {
            if (key == null || e.code == "busy" || e.code == "rate") return false
            // most likely the open chat is not there any more; the list must come all the same
            _open.update { if (it?.key == key) it.copy(gone = true, loaded = true, live = null) else it }
            false
        } catch (_: NoAnswer) { false } catch (_: IllegalArgumentException) { false }
    }

    private suspend fun <T> whole(get: suspend () -> T, apply: (T) -> Unit) {
        val rec = ArrayList<Pair<String, JsonElement>>(); recorders += rec
        try { apply(get()) } finally { recorders.removeAll { it === rec } }
        rec.forEach { (ch, d) -> handle(ch, d) }
    }

    private fun show(asked: String, page: ChatPage) {
        // the PC may answer an old "new:" key with the chat's real one: the event that told it can be lost with a connection
        if (page.chat.key != asked) renamed(KeyEvent(asked, page.chat.key))
        _open.value = Merge.page(page.chat.key, page, _open.value)
        settle()
    }

    private fun event(ch: String, d: JsonElement) { recorders.forEach { it += ch to d }; handle(ch, d) }

    private fun handle(ch: String, d: JsonElement) {
        try {
            when (ch) {
                "chats" -> {
                    val e = Wire.decodeFromJsonElement<ChatsEvent>(d)
                    _chats.update { Merge.chats(it.orEmpty(), e) }
                    _found.update { l -> l?.filter { it.key !in e.removed }?.map { c -> e.upsert.find { it.key == c.key } ?: c } }
                    _open.update { o ->
                        when {
                            o == null -> null
                            o.key in e.removed && !o.key.startsWith("new:") -> o.copy(gone = true, live = null)
                            else -> e.upsert.find { it.key == o.key }?.let { o.copy(chat = it) } ?: o
                        }
                    }
                }
                "accounts" -> _accounts.value = Wire.decodeFromJsonElement<AccountsEvent>(d).accounts
                "projects" -> _projects.value = Wire.decodeFromJsonElement<ProjectsEvent>(d).projects
                "chat-key" -> renamed(Wire.decodeFromJsonElement<KeyEvent>(d))
                "items" -> { val e = Wire.decodeFromJsonElement<ItemsEvent>(d); mine(e.key) { it.copy(items = Merge.items(it.items, e.upsert, it.more)) }; settle() }
                "reset" -> { val e = Wire.decodeFromJsonElement<ResetEvent>(d); if (_open.value?.key == e.key) scope.launch { load(e.key) } }
                "live" -> { val e = Wire.decodeFromJsonElement<LiveEvent>(d); mine(e.key) { it.copy(live = e.live, background = e.background ?: it.background, memory = e.memory, todo = e.todo) } } // the PC sends both each time; null: there is none
                "my-todo" -> _myTodoTick.update { it + 1 }
                "queue" -> { val e = Wire.decodeFromJsonElement<QueueEvent>(d); mine(e.key) { it.copy(queue = e.queue) } }
            }
        } catch (_: IllegalArgumentException) { /* one event this version cannot read; the next whole picture has it */ }
    }

    private fun mine(key: String, f: (OpenChat) -> OpenChat) = _open.update { if (it != null && it.key == key && it.loaded) f(it) else it }

    private fun renamed(e: KeyEvent) {
        _chats.update { it?.let { l -> Merge.rename(l, e) } }
        _open.update { if (it?.key == e.from) it.copy(key = e.to, chat = it.chat?.copy(key = e.to)) else it }
        _echoes.update { l -> l.map { if (it.key == e.from) it.copy(key = e.to) else it } }
        _drafts.update { d -> d[e.from]?.let { d - e.from + (e.to to it) } ?: d }
        box.rename(e.from, e.to)
    }

    /** Bubbles whose message is now in the chat itself. */
    private fun settle() {
        val o = _open.value ?: return
        val users = o.items.filterIsInstance<UserItem>()
        val old = System.currentTimeMillis() - 60_000
        _echoes.update { l ->
            l.filterNot { e -> (e.at < old && !(e.key == o.key && o.live != null)) || (e.key == o.key && users.any { it.clientId == e.message.clientId || (it.clientId == null && it.id !in e.known && it.text.trim() == e.message.text.trim()) }) }
        }
    }

    // ---- calls ----

    private suspend fun ask(m: String, timeoutMs: Long = Link.CALL_MS, args: JsonObjectBuilder.() -> Unit = {}): JsonElement = (conn ?: throw NoAnswer()).call(m, buildJsonObject(args), timeoutMs)

    /** Something the person asked for; when it does not work, they are told. */
    private fun act(words: Boolean = false, f: suspend () -> Unit) = scope.launch {
        try { f() } catch (_: NoAnswer) { _notices.emit(Notice.Offline) }
        // the PC's sentence says what to do instead, such as which account is the locked one
        catch (e: CallError) { val why = e.message.orEmpty(); if ((e.code == "not-allowed" || e.code == "failed" && words) && why.isNotBlank()) _said.emit(why) else _notices.emit(Notice.Failed) }
        catch (_: IllegalArgumentException) { _notices.emit(Notice.Failed) }
    }

    fun openChat(key: String) {
        scope.launch {
            if (_open.value?.key == key && _open.value?.gone == false) return@launch
            _open.value = OpenChat(key, _chats.value?.find { it.key == key } ?: _found.value?.find { it.key == key }, loaded = key.startsWith("out:"))
            load(key)
        }
    }

    private suspend fun load(key: String) {
        if (key.startsWith("out:") || _link.value !is LinkState.Online) return // sync brings it after the next connection
        try {
            whole({ Wire.decodeFromJsonElement<ChatPage>(ask("chat-open") { put("key", key) }) }) { if (_open.value?.key == key) show(key, it) }
        } catch (e: CallError) {
            _open.update { if (it?.key == key) it.copy(gone = e.code == "not-found", loaded = true) else it }
            if (e.code != "not-found") _notices.emit(Notice.Failed)
        } catch (_: NoAnswer) { /* the next connection syncs it */ } catch (_: IllegalArgumentException) { _notices.emit(Notice.Failed) }
    }

    fun closeChat() {
        scope.launch {
            val was = _open.value ?: return@launch
            _open.value = null
            if (!was.key.startsWith("out:")) runCatching { ask("chat-close") }
        }
    }

    fun older() {
        scope.launch {
            val o = _open.value ?: return@launch
            if (!o.more || o.loadingMore || !o.loaded || _link.value !is LinkState.Online) return@launch
            _open.value = o.copy(loadingMore = true)
            try {
                val page = Wire.decodeFromJsonElement<MoreItems>(ask("chat-more") { put("key", o.key); o.before?.let { put("before", it) } })
                // only onto the page it was asked for: a sync in between starts anew
                _open.update { if (it?.key == o.key && it.loadingMore && it.before == o.before) Merge.older(it, page) else it }
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                delay(1_000) // the list is still at its top and asks again
                _open.update { if (it?.key == o.key) it.copy(loadingMore = false) else it }
            }
        }
    }

    fun search(query: String) {
        scope.launch {
            searching?.cancel()
            if (query.isBlank()) { _found.value = null; return@launch }
            searching = act { delay(250); _found.value = Wire.decodeFromJsonElement<ChatsReply>(ask("chats") { put("query", query.trim()); put("limit", 100) }).chats }
        }
    }

    fun moreChats() {
        scope.launch {
            if (loadingChats || !_moreChats.value || _link.value !is LinkState.Online) return@launch
            loadingChats = true
            try {
                do {
                    val known = _chats.value.orEmpty().mapTo(HashSet()) { it.key }
                    val r = Wire.decodeFromJsonElement<ChatsReply>(ask("chats") { chatsFrom?.let { put("before", it) }; put("limit", 100) })
                    _chats.update { Merge.sorted(it.orEmpty().filter { c -> r.chats.none { n -> n.key == c.key } } + r.chats) }
                    val end = r.chats.minOfOrNull { it.updatedAt }
                    _moreChats.value = r.more && end != null && end != chatsFrom
                    chatsFrom = end ?: chatsFrom
                } while (_moreChats.value && r.chats.all { it.key in known })
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                _moreChats.value = false
            } finally { loadingChats = false }
        }
    }

    // ---- sending ----

    fun send(key: String, text: String, files: List<OutFile>) = put(Outgoing(UUID.randomUUID().toString(), key, text, System.currentTimeMillis(), files))

    /** The new chat is on the screen at once, under a key of the phone's own until the PC gives one. */
    fun sendNew(new: NewChat, text: String, files: List<OutFile>): String {
        val o = Outgoing(UUID.randomUUID().toString(), "", text, System.currentTimeMillis(), files, new)
        put(o)
        return o.shownIn
    }

    private fun put(o: Outgoing) {
        _drafts.update { it - o.key.ifEmpty { NEW } }
        scope.launch {
            box.add(o) // on the disk first
            sendNow.trySend(Unit)
        }
    }

    fun again(clientId: String) {
        scope.launch {
            val was = box.all.value.find { it.clientId == clientId } ?: return@launch
            var id = clientId
            box.again(clientId) { UUID.randomUUID().toString().also { id = it } }
            if (_open.value?.key == was.shownIn && was.key.isEmpty()) _open.update { it?.copy(key = "out:$id") }
            sendNow.trySend(Unit)
        }
    }

    /** Off the phone, its text back in the message box so nothing typed is lost. */
    fun takeBack(clientId: String) {
        scope.launch {
            val o = box.takeBack(clientId) ?: run { _notices.emit(Notice.Offline); return@launch }
            giveBack(o.key.ifEmpty { NEW }, o.text, o.files.map { it.copy(uploadId = null) })
            leave(o, NEW)
        }
    }

    /** The person says it did arrive. */
    fun drop(clientId: String) { scope.launch { box.remove(clientId)?.let { leave(it, "") } } }
    /** A new chat that was never made is an empty screen without its message: [to] is [NEW], where its text went, or "", the list. */
    private fun leave(o: Outgoing, to: String) { if (o.key.isEmpty() && _open.value?.key == o.shownIn) _open.value = OpenChat(to) }

    fun unqueue(q: Queued) {
        val key = _open.value?.key ?: return
        act {
            val v = ask("unqueue") { put("key", key); put("id", q.id) } as? JsonObject
            if ((v?.get("removed") as? JsonPrimitive)?.contentOrNull == "true") {
                mine(key) { it.copy(queue = it.queue.filter { x -> x.id != q.id }) }
                _echoes.update { l -> l.filterNot { it.key == key && it.message.text.trim() == q.text.trim() } }
                giveBack(key, q.text)
            } else _notices.emit(Notice.KeptOnPc)
        }
    }

    fun typed(key: String, text: String) = _drafts.update { it + (key to (it[key] ?: Draft()).copy(text = text)) }
    private fun attached(key: String, change: (List<OutFile>) -> List<OutFile>) = _drafts.update { val d = it[key] ?: Draft(); it + (key to d.copy(files = change(d.files))) }
    /** Puts words into the message box, after what is there. It never sends. */
    fun giveBack(key: String, text: String, files: List<OutFile> = emptyList()) = _drafts.update {
        val d = it[key] ?: Draft()
        it + (key to Draft(listOf(d.text, text).filter(String::isNotBlank).joinToString("\n\n"), d.rev + 1, (d.files + files).take(MAX_FILES)))
    }

    private suspend fun sendLoop() {
        while (true) {
            val later = try {
                box.flush({ f -> upload(f) }, { o -> deliver(o) }, ::arrived)
            } catch (_: NoAnswer) { true } catch (_: IllegalArgumentException) { true }
            withTimeoutOrNull(if (later) 3_000 else Long.MAX_VALUE) { sendNow.receive() }
        }
    }

    private suspend fun upload(f: OutFile): String {
        val t = Wire.decodeFromJsonElement<FileTicket>(ask("upload-ticket") { put("name", f.name); put("size", f.size); put("mime", f.mime) })
        return net.upload(_pc.value?.address ?: throw NoAnswer(), t.path, f)
    }

    private suspend fun deliver(o: Outgoing): SendResult {
        val v = ask(if (o.new != null) "chat-new" else "send") {
            put("clientId", o.clientId); put("text", o.text)
            if (o.new != null) {
                put("folderId", o.new.folderId); put("accountId", o.new.accountId); put("mode", o.new.mode)
                if (o.new.model.isNotEmpty()) put("model", o.new.model)
                if (o.new.effort.isNotEmpty()) put("effort", o.new.effort)
            } else put("key", o.key)
            if (o.files.isNotEmpty()) putJsonArray("attachments") { o.files.forEach { add(JsonPrimitive(it.uploadId)) } }
        }
        return Wire.decodeFromJsonElement(v)
    }

    private fun arrived(o: Outgoing, r: SendResult) {
        val key = r.key ?: o.key
        val known = _open.value?.items.orEmpty().filterIsInstance<UserItem>().mapTo(HashSet()) { it.id }
        if (r.status != "queued") _echoes.update { it + Echo(key, o, if (o.new != null) emptySet() else known, System.currentTimeMillis()) }
        o.files.forEach { File(it.path).delete() }
        if (_open.value?.key == o.shownIn && o.new != null) { _open.value = OpenChat(key, loaded = false); scope.launch { load(key) } }
        settle()
    }

    private val _copying = MutableStateFlow(false)
    val copying: StateFlow<Boolean> = _copying

    fun attach(key: String, uris: List<Uri>) {
        if (uris.isEmpty()) return
        scope.launch {
            _copying.value = true
            try { val got = copy(uris, _drafts.value[key]?.files.orEmpty().size); attached(key) { it + got } } finally { _copying.value = false }
        }
    }
    fun detach(key: String, f: OutFile) { attached(key) { it - f }; scope.launch { File(f.path).delete() } }

    /** Copies what was picked into the app: the picker's address is good only as long as this process. */
    private suspend fun copy(uris: List<Uri>, have: Int): List<OutFile> = runInterruptible(Dispatchers.IO) {
        if (uris.size + have > MAX_FILES) _notices.tryEmit(Notice.TooMany)
        disk.out.mkdirs()
        uris.take(MAX_FILES - have).mapNotNull { uri ->
            val to = File(disk.out, UUID.randomUUID().toString())
            try {
                var name = "file"
                context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0)?.let { name = it } }
                val size = context.contentResolver.openInputStream(uri)!!.use { from ->
                    to.outputStream().use { out ->
                        val buf = ByteArray(64 * 1024); var n = 0L
                        while (true) { val k = from.read(buf); if (k < 0) break; n += k; if (n > MAX_UPLOAD) break; out.write(buf, 0, k) }
                        n
                    }
                }
                if (size > MAX_UPLOAD) { to.delete(); _notices.tryEmit(Notice.TooBig); null }
                else OutFile(to.path, name, context.contentResolver.getType(uri) ?: "application/octet-stream", size)
            } catch (e: Exception) {
                to.delete()
                if (e is InterruptedException) throw e
                _notices.tryEmit(Notice.Unreadable); null
            }
        }
    }

    // ---- the rest of the contract ----

    fun say(n: Notice) { _notices.tryEmit(n) }

    fun stop(key: String) = act { ask("stop") { put("key", key) } }
    fun setChat(key: String, accountId: String? = null, model: String? = null, effort: String? = null, mode: String? = null) = act {
        val v = ask("set-chat") { put("key", key); accountId?.let { put("accountId", it) }; model?.let { put("model", it) }; effort?.let { put("effort", it) }; mode?.let { put("mode", it) } } as? JsonObject
        val c = Wire.decodeFromJsonElement<Chat>(v?.get("chat") ?: return@act)
        handle("chats", Wire.encodeToJsonElement(ChatsEvent.serializer(), ChatsEvent(listOf(c))))
    }
    /** The answers to what Claude asks. The card itself says what became of one. */
    val answers = Answers(scope) { a ->
        val v = ask("answer") { put("key", a.key); put("askId", a.askId); put("decision", if (a.allow) "allow" else "deny"); a.answers?.let { put("answers", it) }; a.message?.let { put("message", it) } } as? JsonObject
        (v?.get("ok") as? JsonPrimitive)?.contentOrNull == "true"
    }
    /** A change to a project; the PC then sends all of them anew, or says why not. */
    fun project(op: String, id: String = "", args: JsonObjectBuilder.() -> Unit = {}) = act(words = true) { ask("project") { put("op", op); put("id", id); put("args", buildJsonObject(args)) } }
    fun task(p: Project, t: WorkTask, what: String, arg: String? = null) = project("task", p.id) { put("task", t.id); put("what", what); arg?.let { put("arg", it) } }
    /** null: not connected, or the PC is too old. */
    suspend fun settings(): List<SettingRow>? = withContext(thread) { runCatching { Wire.decodeFromJsonElement<SettingsReply>(ask("settings")).rows }.getOrNull() }
    /** [was] goes along, so that a text changed on the PC meanwhile is not written over. */
    fun setting(row: SettingRow, value: JsonPrimitive, done: (List<SettingRow>) -> Unit) = act(words = true) { done(Wire.decodeFromJsonElement<SettingsReply>(ask("setting") { put("id", row.id); put("value", value); put("was", row.value) }).rows) }
    fun refreshUsage() = act { ask("usage-refresh") }
    fun accountOff(id: String, off: Boolean) = act { _accounts.value = Wire.decodeFromJsonElement<AccountsEvent>(ask("account-off") { put("id", id); put("off", off) }).accounts }
    /** Empty also from a PC that does not know the call yet. */
    suspend fun around(key: String): Around = withContext(thread) { runCatching { Wire.decodeFromJsonElement<Around>(ask("chat-around") { put("key", key) }) }.getOrDefault(Around()) }
    suspend fun devices(): List<Device>? = withContext(thread) { runCatching { Wire.decodeFromJsonElement<DevicesReply>(ask("devices")).devices }.getOrNull() }
    suspend fun removeDevice(id: String): Boolean = withContext(thread) { runCatching { ask("device-remove") { put("id", id) } }.isSuccess }
    /** Throws [CallError] or [NoAnswer]. */
    suspend fun myTodo(key: String): MyTodo = withContext(thread) { Wire.decodeFromJsonElement<MyTodo>(ask("my-todo") { put("key", key) }) }
    /** One change, never the whole list: the window may have added to it meanwhile. [failed]: what was typed must not be lost. */
    fun myTodoSet(key: String, op: String, failed: () -> Unit = {}, args: JsonObjectBuilder.() -> Unit, done: (MyTodo) -> Unit) = act(words = true) {
        try { done(Wire.decodeFromJsonElement<MyTodo>(ask("my-todo-set") { put("key", key); put("op", op); args() })) } catch (e: Exception) { failed(); throw e }
    }
    /** The PC gives Claude three minutes for it, and keeps the prompt also when this answer is lost. */
    fun myTodoPrompt(key: String, id: String, end: (MyTodo?) -> Unit) = act(words = true) {
        var l: MyTodo? = null
        try { l = Wire.decodeFromJsonElement<MyTodo>(ask("my-todo-prompt", 200_000) { put("key", key); put("id", id) }) } finally { end(l) }
    }
    fun myTodoRun(key: String, done: () -> Unit) = act(words = true) { ask("my-todo-run") { put("key", key) }; done() }
    /** Throws [CallError] or [NoAnswer]. */
    suspend fun artifacts(key: String?): List<Artifact> = withContext(thread) { Wire.decodeFromJsonElement<ArtifactsReply>(ask("artifacts") { key?.let { put("key", it) } }).artifacts }

    private val cache = FileCache(File(context.cacheDir, "files"))
    val downloads = Downloads(scope) { key, ref, progress ->
        val pc = _pc.value ?: throw NoAnswer(); val to = cache.at(key, ref)
        try {
            if (ref.size > Net.MAX_FILE) throw CallError("too-big", "")
            val t = Wire.decodeFromJsonElement<FileTicket>(ask("file-ticket") { put("key", key); put("fileId", ref.id) })
            net.download(pc.address, t.path, to, progress)
            cache.trim(to)
        } catch (e: NoAnswer) { if (!to.isFile) throw e } // the copy from before, while the PC is away
        finally { if (_pc.value?.device != pc.device) cache.clear() } // forgotten or removed meanwhile: what came last goes too
        to
    }

    /** One file of a chat, in the app's cache. Throws [CallError] or [NoAnswer]. */
    suspend fun file(key: String, ref: FileRef): File = withContext(thread) { cache.at(key, ref).takeIf { cache.fresh(it) } ?: downloads.get(key, ref) }

    fun cancelFile(ref: FileRef) { scope.launch { downloads.cancel(ref.id) } }

    companion object {
        /** the draft of the chat that does not exist yet */
        const val NEW = "new"
        const val MAX_FILES = 10
        const val MAX_UPLOAD = 25L * 1024 * 1024
    }
}

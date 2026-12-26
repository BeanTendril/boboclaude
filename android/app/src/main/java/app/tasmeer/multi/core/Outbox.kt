package app.tasmeer.multi.core

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.Serializable

@Serializable
data class OutFile(
    /** the copy inside the app: the picker's own address dies with the process */
    val path: String,
    val name: String,
    val mime: String,
    val size: Long,
    val uploadId: String? = null,
)

@Serializable
data class NewChat(val folderId: String, val accountId: String, val model: String = "", val effort: String = "", val mode: String = "edit")

@Serializable
data class Outgoing(
    val clientId: String,
    /** the chat it goes to; "" for a new chat, which has no key yet */
    val key: String,
    val text: String,
    val at: Long,
    val files: List<OutFile> = emptyList(),
    val new: NewChat? = null,
    /** it has left the phone and no answer came yet: only the PC knows whether it arrived */
    val tried: Boolean = false,
    val state: State = State.Waiting,
    val reason: String = "",
) {
    @Serializable
    enum class State {
        /** goes out as soon as there is a connection, and again with the same id until an answer comes */
        Waiting,
        /** the PC cannot tell whether it arrived: the person decides */
        Uncertain,
        /** the PC said no; the text is kept */
        Refused,
    }
    /** where the phone shows it until the chat has a key */
    val shownIn: String get() = key.ifEmpty { "out:$clientId" }
}

/**
 * Sending once (docs/mobile-protocol.md, section 3): every message is on the phone's storage, with its clientId, before it is
 * sent, and stays there until a SendResult comes. The same clientId again starts nothing twice on the PC.
 */
class Outbox(
    private val save: (List<Outgoing>) -> Unit,
    start: List<Outgoing>,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val _all = MutableStateFlow(start)
    val all: StateFlow<List<Outgoing>> = _all

    /** Written first, shown second: what the person sees as sent is on the disk. */
    private fun set(next: List<Outgoing>) { save(next); _all.value = next }
    private fun change(clientId: String, f: (Outgoing) -> Outgoing) = set(_all.value.map { if (it.clientId == clientId) f(it) else it })

    fun add(o: Outgoing) = set(_all.value + o)
    fun remove(clientId: String): Outgoing? {
        val o = _all.value.find { it.clientId == clientId } ?: return null
        set(_all.value - o)
        return o
    }
    /** Take back what has not left the phone, or what the PC refused. */
    fun takeBack(clientId: String): Outgoing? =
        _all.value.find { it.clientId == clientId && (!it.tried || it.state != Outgoing.State.Waiting) }?.let { remove(clientId) }

    /**
     * The person asks again. The PC gives an id the same answer for ever, so after "cannot tell" and after a refusal it is a new
     * message with a new id, and its files go up again, for an upload is taken once. After an error the id stays: the PC noted no answer, and may have the message after all.
     */
    fun again(clientId: String, newId: () -> String) = change(clientId) {
        if (it.state == Outgoing.State.Uncertain || !it.tried) it.copy(clientId = newId(), at = now(), tried = false, state = Outgoing.State.Waiting, reason = "", files = it.files.map { f -> f.copy(uploadId = null) })
        else it.copy(state = Outgoing.State.Waiting, reason = "")
    }

    fun rename(from: String, to: String) { if (_all.value.any { it.key == from }) set(_all.value.map { if (it.key == from) it.copy(key = to) else it }) }

    /**
     * Sends everything that waits, oldest first. [upload] gives a file's id, [send] does the call. Returns true when something
     * still waits and is worth another try soon; throws [NoAnswer] when the line broke.
     */
    suspend fun flush(
        upload: suspend (OutFile) -> String,
        send: suspend (Outgoing) -> SendResult,
        done: (Outgoing, SendResult) -> Unit,
    ): Boolean {
        var later = false
        for (id in _all.value.map { it.clientId }) {
            var o = _all.value.find { it.clientId == id && it.state == Outgoing.State.Waiting } ?: continue
            // the PC forgets an id after 7 days; an older one could start the same message a second time
            if (o.tried && now() - o.at > KEPT_MS) { change(id) { it.copy(state = Outgoing.State.Uncertain) }; continue }
            try {
                for ((i, f) in o.files.withIndex()) if (f.uploadId == null) {
                    val upId = upload(f)
                    change(id) { it.copy(files = it.files.mapIndexed { j, x -> if (j == i) x.copy(uploadId = upId) else x }) }
                }
                // taken back while its files went up
                o = _all.value.find { it.clientId == id } ?: continue
                if (!o.tried) { change(id) { it.copy(tried = true, at = now()) }; o = o.copy(tried = true) }
                val r = send(o)
                when (r.status) {
                    "sent", "sent-in", "queued" -> { val was = remove(id) ?: o; done(was, r) }
                    "uncertain" -> change(id) { it.copy(state = Outgoing.State.Uncertain, reason = r.reason.orEmpty()) }
                    else -> change(id) { it.copy(state = Outgoing.State.Refused, reason = r.reason.orEmpty(), tried = false) }
                }
            } catch (e: CallError) {
                // an error is not a SendResult: the text and the id stay. "busy" and "rate" pass by themselves, and an upload the
                // PC has thrown away is made again when the person asks again.
                if (e.code == "busy" || e.code == "rate") later = true
                else change(id) {
                    it.copy(state = Outgoing.State.Refused, reason = e.message?.ifBlank { null } ?: e.code, files = it.files.map { f -> f.copy(uploadId = null) })
                }
            }
        }
        return later
    }

    companion object { const val KEPT_MS = 6 * 24 * 3600_000L }
}

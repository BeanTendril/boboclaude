package app.tasmeer.multi.core

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/** One open socket. What happens on it comes through the channel given to [Dialer.dial], so an old socket can never speak for a new one. */
interface Socket {
    fun send(text: String): Boolean
    fun close()
}

sealed interface Signal {
    data class Text(val text: String) : Signal
    /** code 0: no close code, the line broke or never stood */
    data class Closed(val code: Int, val problem: Problem = Problem.Line) : Signal
}

/** Why there was no connection, in kinds a person can act on. */
enum class Problem { Line, Certificate, NotTasmeer }

fun interface Dialer {
    fun dial(signals: Channel<Signal>): Socket
}

sealed interface LinkState {
    data object Off : LinkState
    data object Connecting : LinkState
    /** paired, but nobody has confirmed the digits on the PC yet */
    data object Unconfirmed : LinkState
    data class Online(val epoch: String, val host: String) : LinkState
    /** trying again by itself */
    data class Waiting(val problem: Problem, val tooManyTries: Boolean = false) : LinkState
    /** trying again is of no use */
    data class Refused(val why: Why) : LinkState
    enum class Why { Key, Removed, Version }
}

/** The PC answered a call with an error of section 2. */
class CallError(val code: String, message: String) : Exception(message)

/** No answer came: the call may or may not have reached the PC. */
class NoAnswer : Exception("no answer")

/**
 * The connection to the PC: proof, ping, and trying again (docs/mobile-protocol.md, section 2). [run] goes on until the PC
 * says the key is no good. No Android in here; all of it runs on the one thread of its scope.
 */
class Link(
    private val dialer: Dialer,
    private val device: String,
    private val sign: (nonce: String) -> String,
    private val app: String,
    private val now: () -> Long = System::currentTimeMillis,
    private val jitter: () -> Double = { Math.random() },
    /** started anew after every ready; ended with the connection */
    private val onReady: suspend CoroutineScope.() -> Unit,
    private val onEvent: (channel: String, data: JsonElement) -> Unit,
) {
    private val _state = MutableStateFlow<LinkState>(LinkState.Off)
    val state: StateFlow<LinkState> = _state

    private var socket: Socket? = null
    private var signals: Channel<Signal>? = null
    private val calls = HashMap<Int, CompletableDeferred<JsonElement>>()
    private var nextId = 1
    private val wake = Channel<Unit>(Channel.CONFLATED)
    private var probe: CompletableDeferred<Unit>? = null

    suspend fun run() {
        var tries = 0
        try {
            while (true) {
                if (_state.value !is LinkState.Unconfirmed) _state.value = LinkState.Connecting
                val end = connection()
                if (end.ready) tries = 0
                when (end.code) {
                    4401 -> return refuse(LinkState.Why.Key)
                    4403 -> return refuse(LinkState.Why.Removed)
                    WRONG_VERSION -> return refuse(LinkState.Why.Version)
                    4425 -> { _state.value = LinkState.Unconfirmed; tries = 0; delay(CONFIRM_POLL_MS) }
                    // the PC shut the door for a while; a network that comes back does not open it
                    4429 -> { _state.value = LinkState.Waiting(Problem.Line, tooManyTries = true); delay(TOO_MANY_MS) }
                    else -> {
                        // while the digits are waiting, a lost line must not take them off the screen
                        if (_state.value !is LinkState.Unconfirmed) _state.value = LinkState.Waiting(end.problem)
                        while (wake.tryReceive().isSuccess) { /* only a network that comes back from now on counts */ }
                        withTimeoutOrNull(backoff(tries++)) { wake.receive() }
                    }
                }
            }
        } finally {
            if (_state.value !is LinkState.Refused) _state.value = LinkState.Off
        }
    }

    private fun refuse(why: LinkState.Why) { _state.value = LinkState.Refused(why) }

    /** 1, 2, 4 ... 30 s, each up to a quarter shorter, so that not every phone knocks at the same moment. */
    private fun backoff(tries: Int): Long =
        ((1000L shl tries.coerceAtMost(5)).coerceAtMost(30_000) * (1 - jitter() / 4)).toLong()

    /** The phone has a (new) network: try at once, or make sure the socket of the old network still lives. */
    fun networkReturned() {
        wake.trySend(Unit)
        val on = signals ?: return
        if (_state.value is LinkState.Online && ping()) { probeDeadline?.invoke(on) }
    }
    private var probeDeadline: ((Channel<Signal>) -> Unit)? = null

    private class End(val code: Int, val ready: Boolean, val problem: Problem)

    private suspend fun connection(): End = coroutineScope {
        val inbox = Channel<Signal>(Channel.UNLIMITED)
        signals = inbox
        var missed = 0
        var ready = false
        val jobs = ArrayList<Job>()
        val live = dialer.dial(inbox)
        socket = live
        fun end(code: Int, problem: Problem = Problem.Line) = End(code, ready, problem)
        try {
            jobs += launch { delay(READY_MS); inbox.trySend(Signal.Closed(0)) }
            for (signal in inbox) {
                if (signal is Signal.Closed) return@coroutineScope end(signal.code, signal.problem)
                val m = runCatching { Wire.parseToJsonElement((signal as Signal.Text).text).jsonObject }.getOrNull() ?: continue
                missed = 0
                probe?.complete(Unit)
                when (m.text("t")) {
                    "hello" -> {
                        if (m["api"]?.jsonPrimitive?.intOrNull != API) return@coroutineScope end(WRONG_VERSION)
                        live.send(buildJsonObject {
                            put("t", "auth"); put("device", device); put("sig", sign(m.text("nonce").orEmpty())); put("app", app)
                        }.toString())
                    }
                    "ready" -> if (!ready) {
                        ready = true
                        jobs.forEach { it.cancel() }; jobs.clear()
                        _state.value = LinkState.Online(m.text("epoch").orEmpty(), m.text("host").orEmpty())
                        jobs += launch {
                            while (true) {
                                delay(PING_MS)
                                if (missed >= 2) { inbox.trySend(Signal.Closed(0)); break }
                                missed++
                                ping()
                            }
                        }
                        probeDeadline = { on ->
                            jobs += launch {
                                val p = CompletableDeferred<Unit>().also { probe = it }
                                if (withTimeoutOrNull(PROBE_MS) { p.await() } == null) on.trySend(Signal.Closed(0))
                            }
                        }
                        jobs += launch { onReady() }
                    }
                    "ret" -> {
                        val wait = calls.remove(m["id"]?.jsonPrimitive?.intOrNull ?: continue) ?: continue
                        if (m["ok"]?.jsonPrimitive?.booleanOrNull == true) wait.complete(m["v"] ?: JsonNull)
                        else {
                            val e = m["e"] as? JsonObject
                            wait.completeExceptionally(CallError(e?.text("code") ?: "failed", e?.text("message").orEmpty()))
                        }
                    }
                    "ev" -> onEvent(m.text("ch") ?: continue, m["d"] ?: continue)
                }
            }
            end(0)
        } finally {
            jobs.forEach { it.cancel() }
            live.close()
            socket = null
            signals = null
            probeDeadline = null
            val open = calls.values.toList(); calls.clear()
            open.forEach { it.completeExceptionally(NoAnswer()) }
        }
    }

    private fun ping() = socket?.send(buildJsonObject { put("t", "ping"); put("at", now()) }.toString()) == true

    /** Throws [CallError] when the PC says no, [NoAnswer] when nobody can tell. */
    suspend fun call(method: String, args: JsonObject = JsonObject(emptyMap()), timeoutMs: Long = CALL_MS): JsonElement {
        val on = socket.takeIf { _state.value is LinkState.Online } ?: throw NoAnswer()
        val id = nextId++
        val answer = CompletableDeferred<JsonElement>()
        calls[id] = answer
        try {
            if (!on.send(buildJsonObject { put("t", "call"); put("id", id); put("m", method); put("a", args) }.toString())) throw NoAnswer()
            return withTimeoutOrNull(timeoutMs) { answer.await() } ?: throw NoAnswer()
        } finally {
            calls.remove(id)
        }
    }

    private fun JsonObject.text(name: String) = (this[name] as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull

    companion object {
        const val API = 1
        const val PING_MS = 25_000L
        const val READY_MS = 15_000L
        const val PROBE_MS = 5_000L
        const val CALL_MS = 30_000L
        const val CONFIRM_POLL_MS = 3_000L
        const val TOO_MANY_MS = 60_000L
        private const val WRONG_VERSION = -1
    }
}

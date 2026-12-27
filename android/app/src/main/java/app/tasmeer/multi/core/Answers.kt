package app.tasmeer.multi.core

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject

/** What the person said to an [Ask]. */
data class Answer(val key: String, val askId: String, val allow: Boolean, val answers: JsonObject? = null, val message: String? = null)

/** The answers given on this phone, each once, and what became of them. [call] tells the PC; false: it had an answer already. */
class Answers(private val scope: CoroutineScope, private val call: suspend (Answer) -> Boolean) {
    /** Going: under way. Done: the PC took it. Already: the PC had another one. Lost: nobody knows, so it can be given again (the PC takes one only). */
    enum class State { Going, Done, Already, Lost }

    private val _all = MutableStateFlow<Map<String, State>>(emptyMap())
    val all: StateFlow<Map<String, State>> = _all

    /** false: it was answered here before, and nothing is sent. The guard falls in the tap itself, so a second tap is too late. */
    fun give(a: Answer): Boolean {
        while (true) {
            val was = _all.value
            if ((was[a.askId] ?: State.Lost) != State.Lost) return false
            if (_all.compareAndSet(was, was + (a.askId to State.Going))) break
        }
        scope.launch {
            var end = State.Lost
            try { end = if (call(a)) State.Done else State.Already } catch (_: NoAnswer) {} catch (_: CallError) {} finally { _all.update { it + (a.askId to end) } }
        }
        return true
    }
}

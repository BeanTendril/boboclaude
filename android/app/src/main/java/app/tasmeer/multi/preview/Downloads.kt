package app.tasmeer.multi.preview

import app.tasmeer.multi.core.FileRef
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update

/**
 * The files on their way (Dec 27, 2026). Two who want the same one share it, and it goes on when the entry that asked scrolls away; only [cancel] ends it.
 * [get], [cancel] and [stop] are to be called on the one thread of [scope].
 */
class Downloads(private val scope: CoroutineScope, private val load: suspend (key: String, ref: FileRef, progress: (Long) -> Unit) -> File) {
    private val jobs = HashMap<String, Deferred<File>>()
    private val _now = MutableStateFlow<Map<String, Long>>(emptyMap())
    /** the file's id -> how many bytes are here */
    val now: StateFlow<Map<String, Long>> = _now

    suspend fun get(key: String, ref: FileRef): File = jobs.getOrPut(ref.id) {
        // lazy: one that ends at once must not end before it is written down
        scope.async(start = CoroutineStart.LAZY) { load(key, ref) { n -> _now.update { if (ref.id in it) it + (ref.id to n) else it } } }.also { j ->
            _now.update { it + (ref.id to 0L) }
            j.invokeOnCompletion { _now.update { m -> m - ref.id } }
        }
    }.let { j -> try { j.await() } finally { if (j.isCompleted && jobs[ref.id] === j) jobs -= ref.id } }

    fun cancel(id: String) { jobs.remove(id)?.cancel() }
    fun stop() { jobs.values.toList().forEach { it.cancel() }; jobs.clear() }
}

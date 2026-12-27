package app.tasmeer.multi.preview

import app.tasmeer.multi.core.FileRef
import java.io.File
import java.util.UUID

/** The files opened from chats (Dec 27, 2026): each in a folder of its own under its real name, so another app is lent exactly one. Never more than [max] bytes in all. */
class FileCache(private val dir: File, private val max: Long = MAX) {
    /** Both ids come from the PC, so neither becomes part of a path as it is; the name is cleaned. */
    fun at(key: String, ref: FileRef) = File(File(dir, UUID.nameUUIDFromBytes("$key\n${ref.id}\n${ref.size}".toByteArray()).toString()), clean(ref.name))

    /** Loaded a moment ago. An older copy is loaded once more: the PC does not say when a file was changed. */
    fun fresh(f: File, now: Long = System.currentTimeMillis()) = f.isFile && now - f.lastModified() in 0..FRESH

    /** What was loaded longest ago goes first; [keep] stays. */
    fun trim(keep: File) {
        val all = dir.listFiles().orEmpty().map { d -> Triple(d, d.walk().filter { it.isFile }.sumOf { it.length() }, d.walk().maxOf { it.lastModified() }) }.sortedBy { it.third }
        var over = all.sumOf { it.second } - max
        for ((d, size, _) in all) { if (over <= 0) return; if (d != keep.parentFile && d.deleteRecursively()) over -= size }
    }

    fun clear() { dir.deleteRecursively() }

    companion object {
        const val MAX = 200L * 1024 * 1024
        private const val FRESH = 10 * 60_000L

        fun clean(name: String): String {
            val s = name.replace(Regex("[^\\p{L}\\p{N} ._()\\-]"), "_").trimStart('.', ' ').trimEnd('.', ' ')
            return if (s.isEmpty()) "file" else if (s.length <= 60) s else { val end = s.substringAfterLast('.', "").take(10); s.take(48) + if (end.isEmpty()) "" else ".$end" } // 255 bytes is the most a name may have
        }
    }
}

package app.tasmeer.multi.data

import android.content.Context
import android.util.AtomicFile
import app.tasmeer.multi.core.Outgoing
import app.tasmeer.multi.core.Wire
import java.io.File
import java.io.FileNotFoundException
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer

/** The paired PC. The key is in [box], closed by the [Vault]; it is nowhere in clear text. */
@Serializable
data class Pc(
    val address: String,
    /** "": not paired (any more), only the address is remembered */
    val device: String = "",
    val box: String = "",
    /** the six digits, while nobody has confirmed them on the PC */
    val digits: String? = null,
    val host: String = "",
) {
    override fun toString() = "Pc($address)"
}

/** The app's few files, all in the folder Android never backs up. Each is written whole or not at all. */
class Disk(context: Context) {
    private val dir = context.noBackupFilesDir
    /** copies of what the person attached, until the PC has them */
    val out = File(dir, "out")

    private fun <T> read(name: String, how: KSerializer<T>): T? = try {
        Wire.decodeFromString(how, String(AtomicFile(File(dir, name)).readFully()))
    } catch (_: FileNotFoundException) { null } catch (_: IllegalArgumentException) { null }

    private fun <T> write(name: String, how: KSerializer<T>, value: T) {
        val f = AtomicFile(File(dir, name))
        val s = f.startWrite()
        try { s.write(Wire.encodeToString(how, value).toByteArray()); f.finishWrite(s) } catch (e: Exception) { f.failWrite(s); throw e }
    }

    var pc: Pc?
        get() = read("pc.json", Pc.serializer())
        set(v) { if (v == null) AtomicFile(File(dir, "pc.json")).delete() else write("pc.json", Pc.serializer(), v) }
    var outbox: List<Outgoing>
        get() = read("outbox.json", ListSerializer(Outgoing.serializer())).orEmpty()
        set(v) = write("outbox.json", ListSerializer(Outgoing.serializer()), v)
    var drafts: Map<String, String>
        get() = read("drafts.json", MapSerializer(String.serializer(), String.serializer())).orEmpty()
        set(v) = write("drafts.json", MapSerializer(String.serializer(), String.serializer()), v)

    /** Attached files no message holds any more: a picked one that was never sent, or one of a message that arrived. */
    fun sweep(keep: Set<String>) { out.listFiles()?.forEach { if (it.path !in keep) it.delete() } }

    fun wipe() { for (n in listOf("pc.json", "outbox.json", "drafts.json")) AtomicFile(File(dir, n)).delete(); out.deleteRecursively() }
}

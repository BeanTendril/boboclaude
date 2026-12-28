package app.tasmeer.multi.preview

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import app.tasmeer.multi.core.FileRef
import app.tasmeer.multi.core.Wire
import java.io.File
import java.io.IOException
import java.util.zip.ZipFile

object Preview {
    /** Shows a file that is in the app's cache now. [key]: its chat. What cannot be shown is offered to other apps there. */
    fun show(context: Context, ref: FileRef, file: File, key: String = "", summary: String = ""): Boolean =
        try { context.startActivity(intent(context, ref, file, key, summary)); true } catch (_: ActivityNotFoundException) { false }

    /** The screen answers RESULT_OK when it put a question into the message box of [key]. */
    fun intent(context: Context, ref: FileRef, file: File, key: String, summary: String): Intent =
        Intent(context, if (ref.kind == "html") PageActivity::class.java else FileActivity::class.java)
            .putExtra("ref", Wire.encodeToString(FileRef.serializer(), ref)).putExtra("path", file.path).putExtra("key", key).putExtra("summary", summary)

    private val PLAIN_TYPE = Regex("[A-Za-z0-9][A-Za-z0-9.+-]{0,60}/[A-Za-z0-9][A-Za-z0-9.+-]{0,100}")
    fun type(ref: FileRef) = ref.mime.takeIf { PLAIN_TYPE.matches(it) } ?: "application/octet-stream"

    /** Lends this one file, to read, to the app the person picks. false: there is none. */
    fun openWith(context: Context, ref: FileRef, file: File): Boolean {
        if (isInstaller(ref, file)) return false
        val uri = FileProvider.getUriForFile(context, "app.tasmeer.multi.files", file, ref.name.ifEmpty { file.name })
        val view = Intent(Intent.ACTION_VIEW).setDataAndType(uri, type(ref)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        return try { context.startActivity(Intent.createChooser(view, null)); true } catch (_: ActivityNotFoundException) { false }
    }

    /** An app, by its name, its type or what is in it. It is never opened from here: a chat must not lead to an installation by one tap. Saving it is fine. */
    fun isInstaller(ref: FileRef, file: File): Boolean {
        val end = ref.name.trimEnd('.', ' ').substringAfterLast('.', "").lowercase()
        if (end in setOf("apk", "apks", "apkm", "xapk", "aab", "apex") || ref.mime.contains("android.package", true) || ref.mime.contains("xapk", true)) return true
        val head = ByteArray(2); if (file.inputStream().use { it.read(head) } < 2 || head[0] != 'P'.code.toByte() || head[1] != 'K'.code.toByte()) return false
        return try { ZipFile(file).use { z -> z.entries().asSequence().any { e -> e.name == "AndroidManifest.xml" || e.name == "base/manifest/AndroidManifest.xml" || e.name.endsWith(".apk", true) } } }
        catch (_: IOException) { true } catch (_: IllegalArgumentException) { true } // it says it is an archive and cannot be read as one: nobody knows
    }
}

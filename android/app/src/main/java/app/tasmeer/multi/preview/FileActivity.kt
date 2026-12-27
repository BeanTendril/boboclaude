package app.tasmeer.multi.preview

import android.content.Context
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts.CreateDocument
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toSize
import app.tasmeer.multi.App
import app.tasmeer.multi.R
import app.tasmeer.multi.core.FileRef
import app.tasmeer.multi.core.Wire
import app.tasmeer.multi.ui.IconAction
import app.tasmeer.multi.ui.Icons
import app.tasmeer.multi.ui.MainButton
import app.tasmeer.multi.ui.QuietButton
import app.tasmeer.multi.ui.TasmeerTheme
import app.tasmeer.multi.ui.TopBar
import app.tasmeer.multi.ui.Type
import app.tasmeer.multi.ui.barInsets
import app.tasmeer.multi.ui.tm
import app.tasmeer.multi.ui.visual.Choice
import app.tasmeer.multi.ui.visual.ChoiceSaver
import app.tasmeer.multi.ui.visual.Tmviz
import app.tasmeer.multi.ui.visual.Visual
import app.tasmeer.multi.ui.visual.VisualScreen
import app.tasmeer.multi.ui.visual.Zoom
import app.tasmeer.multi.ui.visual.ZoomButtons
import app.tasmeer.multi.ui.visual.zooming
import java.io.File
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** One file of a chat with the screen to itself: a picture, a visual, words, or what can be done with it instead. */
open class FileActivity : ComponentActivity() {
    protected lateinit var ref: FileRef; protected lateinit var file: File; protected var summary = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        ref = Wire.decodeFromString(FileRef.serializer(), intent.getStringExtra("ref") ?: return finish()); file = File(intent.getStringExtra("path") ?: return finish()); summary = intent.getStringExtra("summary").orEmpty()
        if (!file.isFile) return finish() // the cache was emptied meanwhile
        setContent { TasmeerTheme { Whole() } }
    }

    @Composable
    protected open fun Whole() {
        if (ref.kind == "visual") {
            // undefined while it is read, then a visual or nothing
            val read by produceState<Pair<Visual?, String>?>(null) { value = withContext(Dispatchers.IO) { if (file.length() > Tmviz.MAX_BYTES) null to "" else Tmviz.read(file.readText()).let { it.visual to it.summary } } }
            val r = read ?: return Box(Modifier.fillMaxSize().background(tm.bg)); val v = r.first
            if (v == null) return Framed { NotShown(r.second.ifEmpty { summary }) }
            val state = rememberSaveable(stateSaver = ChoiceSaver) { mutableStateOf(Choice()) }; val chat = intent.getStringExtra("key").orEmpty()
            return VisualScreen(v, state, if (chat.isEmpty()) null else { q -> (application as App).repo.giveBack(chat, q); setResult(RESULT_OK); finish() }, ::finish) { Ways(false) }
        }
        Framed { when (ref.kind) { "image", "svg" -> Picture(); "text" -> Words(); else -> NotShown(summary) } }
    }

    /** The bar with what can be done with the file, and the file below it. */
    @Composable
    protected fun Framed(content: @Composable () -> Unit) = Column(Modifier.fillMaxSize().background(tm.bg)) {
        TopBar {
            IconAction(Icons.back, R.string.back, Modifier.testTag("back"), onClick = ::finish)
            Text(ref.name, Modifier.weight(1f).semantics { heading() }, color = tm.fg, style = Type.row.copy(fontWeight = FontWeight.W600), maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
            Ways(false)
        }
        Box(Modifier.weight(1f).fillMaxWidth().windowInsetsPadding(barInsets.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom))) { content() }
    }

    /** Hand the file to another app, or save it: as icons in the bar, or as buttons with words. */
    @Composable
    private fun Ways(large: Boolean) {
        val scope = rememberCoroutineScope(); val installer = remember { Preview.isInstaller(ref, file) }
        val save = rememberLauncherForActivityResult(CreateDocument(Preview.type(ref))) { to ->
            if (to != null) scope.launch {
                val ok = withContext(Dispatchers.IO) { try { contentResolver.openOutputStream(to, "wt")!!.use { out -> file.inputStream().use { it.copyTo(out) } }; true } catch (_: IOException) { false } catch (_: SecurityException) { false } }
                say(if (ok) R.string.file_saved else R.string.notice_failed)
            }
        }
        fun open() { if (!Preview.openWith(this, ref, file)) say(R.string.file_no_app) }
        fun save() = try { save.launch(FileCache.clean(ref.name)) } catch (_: android.content.ActivityNotFoundException) { say(R.string.file_no_app) }
        if (large) {
            if (installer) Text(stringResource(R.string.file_installer), color = tm.fg2, style = Type.control) else MainButton(stringResource(R.string.file_open_with), Modifier.testTag("open-with"), onClick = ::open)
            QuietButton(stringResource(R.string.file_save), Modifier.testTag("save"), onClick = ::save)
        } else { if (!installer) IconAction(Icons.outside, R.string.file_open_with, onClick = ::open); IconAction(Icons.save, R.string.file_save, onClick = ::save) }
    }
    private fun Context.say(text: Int) = Toast.makeText(this, text, Toast.LENGTH_LONG).show()

    @Composable
    protected fun NotShown(summary: String, why: Int = R.string.file_not_shown) = Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp).testTag("not-shown"), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (summary.isNotEmpty()) Text(summary, color = tm.fg, style = Type.body)
        Text(stringResource(why), color = tm.fg2, style = Type.control)
        Ways(true)
    }

    @Composable
    private fun Picture() {
        var done by remember { mutableStateOf(false) }
        val b by produceState<ImageBitmap?>(null) { value = Pictures.load(this@FileActivity, ref, file, 3072); done = true }
        val picture = b ?: return if (done) NotShown(summary) else Text(stringResource(R.string.file_loading), Modifier.padding(24.dp), color = tm.fg3, style = Type.control)
        val zoom = remember { Zoom(20f) }
        Box(Modifier.fillMaxSize().clipToBounds().onSizeChanged { zoom.frame = it.toSize() }.then(remember { Modifier.zooming(zoom) }), contentAlignment = Alignment.Center) {
            Image(
                picture, listOf(ref.name, summary).filter { it.isNotEmpty() }.joinToString(". "),
                Modifier.fillMaxSize().testTag("picture").graphicsLayer { transformOrigin = TransformOrigin(0f, 0f); scaleX = zoom.scale; scaleY = zoom.scale; translationX = zoom.shift.x; translationY = zoom.shift.y }.background(if (picture.hasAlpha) Color.White else Color.Transparent),
                contentScale = ContentScale.Fit,
            )
        }
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopEnd) { ZoomButtons(zoom) }
    }

    @Composable
    private fun Words() {
        // shortcut: the first 512 KB and 2000 characters of a line, until somebody reads whole logs on the phone; "open with" has the rest
        val lines by produceState<List<String>?>(null) { value = withContext(Dispatchers.IO) { file.inputStream().use { i -> val b = ByteArray(512 * 1024); var n = 0; while (n < b.size) { val k = i.read(b, n, b.size - n); if (k < 0) break; n += k }; String(b, 0, n) }.lines().map { it.take(2000) } } }
        val cut = file.length() > 512 * 1024; val context = LocalContext.current
        LazyColumn(Modifier.fillMaxSize().testTag("words"), contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp)) {
            items(lines.orEmpty()) { SelectionContainer { Text(it, color = tm.fg, style = Type.code) } }
            if (cut) item { Text(context.getString(R.string.file_cut), Modifier.padding(top = 12.dp), color = tm.fg2, style = Type.control) }
        }
    }
}

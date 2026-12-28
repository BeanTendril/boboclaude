package app.tasmeer.multi.ui.visual

import android.content.Intent
import android.text.format.Formatter
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.R
import app.tasmeer.multi.core.FileRef
import app.tasmeer.multi.core.FilesItem
import app.tasmeer.multi.core.VisualItem
import app.tasmeer.multi.preview.Pictures
import app.tasmeer.multi.ui.IconAction
import app.tasmeer.multi.ui.Icons
import app.tasmeer.multi.ui.Type
import app.tasmeer.multi.ui.items.ItemActions
import app.tasmeer.multi.ui.tm
import kotlinx.coroutines.CancellationException

/** A chart or flow chart in the chat. What cannot be drawn keeps its words and its file. */
@Composable
fun VisualEntry(item: VisualItem, actions: ItemActions) {
    val v = remember(item.visual) { item.visual?.let { Tmviz.read(it).visual } }
    if (v == null) return Column(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        Text(stringResource(R.string.visual_not_drawn), color = tm.fg3, style = Type.meta)
        if (item.summary.isNotEmpty()) Text(item.summary, Modifier.padding(vertical = 4.dp), color = tm.fg, style = Type.control)
        item.file?.let { FileRefs(listOf(it), actions) }
    }
    val state = rememberSaveable(item.id, stateSaver = ChoiceSaver) { mutableStateOf(Choice()) }
    val context = LocalContext.current; val shape = RoundedCornerShape(16.dp)
    fun whole() = context.startActivity(Intent(context, VisualActivity::class.java).putExtra("item", item.id).putExtra("choice", pack(state.value)))
    Column(Modifier.fillMaxWidth().padding(vertical = 8.dp).clip(shape).border(1.dp, tm.line2, shape).padding(start = 14.dp, end = 14.dp, bottom = 14.dp).testTag("visual")) {
        Row {
            Column(Modifier.weight(1f).padding(top = 13.dp, bottom = 8.dp)) {
                if (v.title.isNotEmpty()) Text(v.title, color = tm.fg, style = Type.row.copy(fontWeight = FontWeight.W600))
                Text(v.summary, Modifier.padding(top = 2.dp), color = tm.fg2, style = Type.control)
            }
            IconAction(Icons.expand, R.string.full_screen, Modifier.testTag("full-screen"), onClick = ::whole)
        }
        if (v.flow != null) {
            val words = described(v, null)
            FlowView(v.flow, 420.dp, Modifier.clickable(onClickLabel = stringResource(R.string.full_screen), onClick = ::whole).semantics { contentDescription = words; role = Role.Image })
        } else ChartBody(v, state, Modifier.fillMaxWidth().height(230.dp), null, actions::suggest)
    }
}

@Composable
fun FilesEntry(item: FilesItem, actions: ItemActions) = Column(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
    if (item.caption.isNotEmpty()) Text(item.caption, Modifier.padding(bottom = 4.dp), color = tm.fg, style = Type.control)
    FileRefs(item.files, actions)
}

/** Pictures are loaded by themselves up to this size; larger ones on a tap. */
private const val BY_ITSELF = 5L * 1024 * 1024

@Composable
fun FileRefs(files: List<FileRef>, actions: ItemActions) = Column(Modifier.padding(bottom = 6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
    val loading by actions.loading.collectAsStateWithLifecycle()
    files.forEach { f ->
        if ((f.kind == "image" || f.kind == "svg") && !f.missing && f.size <= BY_ITSELF) PictureRef(f, actions) { FileRow(f, loading[f.id], { actions.open(f) }) { actions.cancel(f) } }
        else FileRow(f, loading[f.id], { actions.open(f) }) { actions.cancel(f) }
    }
}

/** The picture itself; [instead] while it comes and when it cannot be shown. */
@Composable
private fun PictureRef(f: FileRef, actions: ItemActions, instead: @Composable () -> Unit) {
    val context = LocalContext.current; val side = with(LocalDensity.current) { 720.dp.toPx() }.toInt().coerceAtMost(1600)
    var picture by remember(f.id) { mutableStateOf<ImageBitmap?>(null) }
    var ratio by rememberSaveable(f.id) { mutableFloatStateOf(0f) } // known from before: the list does not jump when it comes back
    LaunchedEffect(f.id, f.size) {
        picture = try { Pictures.load(context, f, actions.file(f), side) } catch (e: CancellationException) { kotlinx.coroutines.currentCoroutineContext().let { if (!it[kotlinx.coroutines.Job]!!.isActive) throw e }; null } catch (_: Exception) { null }
        picture?.let { ratio = it.width.toFloat() / it.height }
    }
    val shape = RoundedCornerShape(12.dp); val b = picture
    if (b == null && ratio == 0f) return instead()
    val words = stringResource(R.string.picture_named, f.name)
    val box = Modifier.heightIn(max = 340.dp).aspectRatio(ratio.coerceIn(0.4f, 4f), matchHeightConstraintsFirst = ratio < 1).clip(shape).border(1.dp, tm.line2, shape)
    if (b == null) Box(box.background(tm.bubble))
    // what has holes was made for a white page, as a browser shows it
    else Image(b, words, box.background(if (b.hasAlpha) Color.White else tm.bubble).clickable(onClickLabel = stringResource(R.string.full_screen)) { actions.open(f) }, contentScale = ContentScale.Fit)
}

/** A file by its name. [here]: how many bytes have come, while it is on its way. */
@Composable
fun FileRow(f: FileRef, here: Long?, onOpen: () -> Unit, onCancel: () -> Unit) {
    val shape = RoundedCornerShape(12.dp); val context = LocalContext.current; fun size(n: Long) = Formatter.formatShortFileSize(context, n)
    Column(Modifier.clip(shape).border(1.dp, tm.line2, shape).clickable(enabled = !f.missing && here == null, onClick = onOpen)) {
        Row(Modifier.heightIn(min = 48.dp).padding(start = 12.dp, end = if (here == null) 12.dp else 0.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Icon(when (f.kind) { "image", "svg" -> Icons.picture; "visual" -> Icons.chart; else -> Icons.file }, null, Modifier.size(18.dp), tint = tm.fg3)
            Text(f.name, Modifier.weight(1f, fill = false).padding(vertical = 8.dp), color = if (f.missing) tm.fg3 else tm.fg, style = Type.control, maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
            Text(if (f.missing) stringResource(R.string.file_missing) else if (here != null) stringResource(R.string.file_coming, size(here), size(f.size)) else size(f.size), color = tm.fg3, style = Type.meta)
            if (here != null) IconAction(Icons.close, R.string.file_cancel, Modifier.testTag("cancel-file"), onClick = onCancel)
        }
        if (here != null) LinearProgressIndicator({ if (f.size > 0) (here.toFloat() / f.size).coerceIn(0f, 1f) else 0f }, Modifier.fillMaxWidth().height(3.dp), color = tm.fg, trackColor = tm.line2, drawStopIndicator = {})
    }
}

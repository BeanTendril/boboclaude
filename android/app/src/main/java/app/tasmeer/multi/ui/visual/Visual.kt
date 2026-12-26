package app.tasmeer.multi.ui.visual

import android.text.format.Formatter
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.tasmeer.multi.R
import app.tasmeer.multi.core.FileRef
import app.tasmeer.multi.core.FilesItem
import app.tasmeer.multi.core.VisualItem
import app.tasmeer.multi.ui.Icons
import app.tasmeer.multi.ui.Type
import app.tasmeer.multi.ui.items.ItemActions
import app.tasmeer.multi.ui.tm
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

// Plain stand-ins (Dec 26, 2026). The visuals part of the project replaces the bodies in this package; see android/README.md.

@Composable
fun VisualEntry(item: VisualItem, actions: ItemActions) = Column(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
    Text((item.visual?.get("title") as? JsonPrimitive)?.contentOrNull ?: stringResource(R.string.visual_plain), color = tm.fg, style = Type.row)
    if (item.summary.isNotEmpty()) Text(item.summary, Modifier.padding(vertical = 4.dp), color = tm.fg2, style = Type.control)
    item.file?.let { FileRefs(listOf(it), actions) }
}

@Composable
fun FilesEntry(item: FilesItem, actions: ItemActions) = Column(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
    if (item.caption.isNotEmpty()) Text(item.caption, Modifier.padding(bottom = 4.dp), color = tm.fg, style = Type.control)
    FileRefs(item.files, actions)
}

@Composable
fun FileRefs(files: List<FileRef>, actions: ItemActions) = Column(Modifier.padding(bottom = 6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
    files.forEach { f ->
        val shape = RoundedCornerShape(12.dp)
        Row(
            Modifier.clip(shape).border(1.dp, tm.line2, shape).clickable(enabled = !f.missing) { actions.open(f) }.heightIn(min = 48.dp).padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(if (f.kind == "image" || f.kind == "svg") Icons.picture else Icons.file, null, Modifier.size(18.dp), tint = tm.fg3)
            Text(f.name, Modifier.weight(1f, fill = false), color = if (f.missing) tm.fg3 else tm.fg, style = Type.control, maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
            Text(if (f.missing) stringResource(R.string.file_missing) else Formatter.formatShortFileSize(LocalContext.current, f.size), color = tm.fg3, style = Type.meta)
        }
    }
}

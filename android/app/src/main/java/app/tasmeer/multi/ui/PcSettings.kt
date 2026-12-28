package app.tasmeer.multi.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import app.tasmeer.multi.R
import app.tasmeer.multi.core.SettingRow
import app.tasmeer.multi.data.Repo
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

/** The settings of the app on the PC. Which there are, and their words, the PC says: a new one needs no new phone app. */
@Composable
fun PcSettings(repo: Repo, online: Boolean) {
    var rows by remember { mutableStateOf<List<SettingRow>?>(null) }
    var shown by rememberSaveable { mutableStateOf("") } // one section at a time: a PC with many accounts and guests has a long list
    var editing by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(online) { if (online) rows = repo.settings() }
    Text(stringResource(R.string.pc_settings), Modifier.padding(top = 20.dp, bottom = 4.dp).semantics { heading() }, color = tm.fg2, style = Type.control)
    val all = rows ?: return Text(stringResource(R.string.pc_settings_none), color = tm.fg3, style = Type.control)
    fun set(r: SettingRow, v: JsonPrimitive) { repo.setting(r, v) { rows = it } }
    all.groupBy { it.section }.forEach { (name, list) ->
        val open = shown == name
        Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { shown = if (open) "" else name }.heightIn(min = 48.dp).testTag("section-$name"), verticalAlignment = Alignment.CenterVertically) {
            Text(name, Modifier.weight(1f), color = tm.fg, style = Type.row)
            Icon(if (open) Icons.down else Icons.right, null, Modifier.size(16.dp), tint = tm.fg3)
        }
        if (open) list.forEach { r ->
            if (r.type == "switch") {
                val on = r.value.booleanOrNull == true
                Row(Modifier.fillMaxWidth().toggleable(on, enabled = online, role = Role.Switch) { set(r, JsonPrimitive(it)) }.heightIn(min = 52.dp).padding(start = 12.dp).testTag(r.id), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(Modifier.weight(1f)) { Text(r.label, color = tm.fg, style = Type.control); if (r.under.isNotEmpty()) Text(r.under, color = tm.fg3, style = Type.meta) }
                    Switch(on, null, enabled = online)
                }
            } else {
                val now = if (r.type == "choice") r.options.find { it.id == r.value.content }?.label.orEmpty() else r.value.content.lineSequence().firstOrNull().orEmpty() + r.unit
                Column(Modifier.fillMaxWidth().clickable(enabled = online, role = Role.Button) { editing = r.id }.heightIn(min = 52.dp).padding(start = 12.dp, top = 6.dp, bottom = 6.dp).testTag(r.id)) {
                    Text(r.label, color = tm.fg, style = Type.control)
                    if (now.isNotEmpty()) Text(now, color = tm.fg3, style = Type.meta, maxLines = 1)
                }
            }
        }
    }
    val r = all.find { it.id == editing } ?: return
    val close = { editing = null }
    when (r.type) {
        "choice" -> Sheet(close) { SectionTitle(r.label); r.options.forEach { o -> ChoiceRow(o.label, o.id == r.value.content) { set(r, JsonPrimitive(o.id)); close() } } }
        "number" -> TextDialog(r.label, r.value.content, number = true, help = stringResource(R.string.number_range, r.min, r.max), fits = { it.trim().toIntOrNull()?.let { n -> n in r.min..r.max } == true }, onSave = { set(r, JsonPrimitive(it.trim().toInt())) }, onClose = close)
        "text" -> TextDialog(r.label, r.value.content, lines = 12, onSave = { set(r, JsonPrimitive(it)) }, onClose = close)
    }
}

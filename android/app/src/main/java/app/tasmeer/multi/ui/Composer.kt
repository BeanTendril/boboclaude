package app.tasmeer.multi.ui

import android.content.ActivityNotFoundException
import android.content.Intent
import android.speech.RecognizerIntent
import android.widget.Toast
import androidx.compose.ui.platform.LocalContext
import app.tasmeer.multi.core.Around
import java.util.Locale
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.R
import app.tasmeer.multi.core.Account
import app.tasmeer.multi.core.OutFile
import app.tasmeer.multi.data.Draft
import app.tasmeer.multi.data.Repo

/** The message box, laid out as in the window on the PC: one row to write in, under it the folder and who answers, then the limits. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Composer(
    repo: Repo, key: String, accounts: List<Account>, accountId: String, model: String, effort: String, mode: String?, working: Boolean, hint: Int,
    ready: Boolean = true, folder: String = "", around: Around = Around(), lead: Boolean = false, above: @Composable () -> Unit = {}, onAccount: (String) -> Unit, onModel: (String) -> Unit, onEffort: (String) -> Unit, onMode: (String) -> Unit = {}, onSend: (String, List<OutFile>) -> Unit,
) {
    val drafts by repo.drafts.collectAsStateWithLifecycle()
    val copying by repo.copying.collectAsStateWithLifecycle()
    val draft = drafts[key] ?: Draft()
    // the box is the person's; it is filled anew only when words come from somewhere else (taken back, suggested) or the chat changes
    val field = remember(key, draft.rev) { TextFieldState(draft.text) }
    LaunchedEffect(field) { snapshotFlow { field.text.toString() }.collect { if (it != (repo.drafts.value[key]?.text ?: "")) repo.typed(key, it) } }
    val account = accounts.find { it.id == accountId }
    var picking by rememberSaveable { mutableStateOf(false) }
    var attaching by rememberSaveable { mutableStateOf(false) }
    val photos = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(Repo.MAX_FILES)) { repo.attach(key, it) }
    val documents = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { repo.attach(key, it) }
    // dictation by the phone's own recogniser: the words are only put in the box, never sent (Dec 27, 2026)
    val context = LocalContext.current
    val noVoice = stringResource(R.string.voice_none)
    val voice = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r -> r.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.let { repo.giveBack(key, it) } }
    val speak = {
        try { voice.launch(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())) }
        catch (e: ActivityNotFoundException) { Toast.makeText(context, noVoice, Toast.LENGTH_LONG).show() }
    }
    val sendable = ready && !copying && (field.text.isNotBlank() || draft.files.isNotEmpty())

    Column(
        Modifier.fillMaxWidth().windowInsetsPadding(barInsets.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom)).padding(start = 10.dp, end = 10.dp, bottom = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        around.pony?.let { p ->
            val m = p.minutes.toInt()
            Row(Modifier.widthIn(max = 736.dp).fillMaxWidth().padding(bottom = 6.dp).clip(RoundedCornerShape(16.dp)).background(tm.raise).padding(start = 14.dp, end = 4.dp).testTag("pony"), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("ponytail " + p.level, color = tm.fg, style = Type.control.copy(fontWeight = FontWeight.W500), maxLines = 1)
                Text(String.format(Locale.US, "$%.2f", p.cost) + " · " + if (m >= 60) "${m / 60}h ${m % 60}m" else "${m}m", Modifier.weight(1f), color = tm.fg3, style = Type.meta, maxLines = 1)
                listOf("Review" to "/ponytail:ponytail-review", "Audit" to "/ponytail:ponytail-audit").forEach { (word, command) ->
                    Box(Modifier.clip(RoundedCornerShape(12.dp)).clickable(enabled = ready, role = Role.Button) { onSend(command, emptyList()) }.heightIn(min = 48.dp).padding(horizontal = 10.dp), contentAlignment = Alignment.Center) { Text(word, color = tm.fg2, style = Type.control) }
                }
            }
        }
        above()
        val shape = RoundedCornerShape(24.dp)
        Column(Modifier.widthIn(max = 736.dp).fillMaxWidth().clip(shape).background(tm.raise).border(1.dp, tm.line2, shape)) {
            if (draft.files.isNotEmpty() || copying) Row(Modifier.horizontalScroll(rememberScrollState()).padding(start = 12.dp, end = 12.dp, top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                draft.files.forEach { f ->
                    val remove = stringResource(R.string.attach_remove, f.name)
                    Row(Modifier.clip(RoundedCornerShape(10.dp)).background(tm.sel).clickable(role = Role.Button) { repo.detach(key, f) }.semantics(mergeDescendants = true) { contentDescription = remove }.heightIn(min = 44.dp).padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(if (f.mime.startsWith("image/")) Icons.picture else Icons.file, null, Modifier.size(16.dp), tint = tm.fg2)
                        Text(f.name, Modifier.widthIn(max = 160.dp), color = tm.fg, style = Type.meta, maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
                        Icon(Icons.close, null, Modifier.size(14.dp), tint = tm.fg3)
                    }
                }
                if (copying) Text(stringResource(R.string.attach_reading), color = tm.fg3, style = Type.meta)
            }
            val words = stringResource(hint)
            Row(Modifier.padding(horizontal = 2.dp, vertical = 2.dp), verticalAlignment = Alignment.Bottom) {
            IconAction(Icons.plus, R.string.attach) { attaching = true }
            BasicTextField(
                field, Modifier.weight(1f).testTag("message").semantics { contentDescription = words }, textStyle = Type.body.copy(color = tm.fg), cursorBrush = SolidColor(tm.fg),
                lineLimits = TextFieldLineLimits.MultiLine(maxHeightInLines = 6), keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                decorator = { inner -> Box(Modifier.heightIn(min = 48.dp).padding(horizontal = 6.dp, vertical = 12.dp), contentAlignment = Alignment.CenterStart) { if (field.text.isEmpty()) Text(words, color = tm.fg3, style = Type.body); inner() } },
            )
                IconAction(Icons.mic, R.string.voice, Modifier.testTag("voice"), onClick = speak)
                if (working) IconAction(Icons.stop, R.string.stop, Modifier.testTag("stop"), tint = tm.fg) { repo.stop(key) }
                val send = stringResource(R.string.send)
                Box(
                    Modifier.size(48.dp).clip(CircleShape).clickable(enabled = sendable, role = Role.Button) { val text = field.text.toString().trim(); field.clearText(); onSend(text, draft.files) }.testTag("send").semantics { contentDescription = send },
                    contentAlignment = Alignment.Center,
                ) { Box(Modifier.size(36.dp).background(if (sendable) tm.invert else tm.sel, CircleShape), contentAlignment = Alignment.Center) { Icon(Icons.send, null, Modifier.size(18.dp), tint = if (sendable) tm.onInvert else tm.fg3) } }
            }
        }
        Row(Modifier.widthIn(max = 736.dp).fillMaxWidth().padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(listOf(folder, around.branch).filter { it.isNotEmpty() }.joinToString(" · "), Modifier.weight(1f), color = tm.fg3, style = Type.meta, maxLines = 1, overflow = TextOverflow.Ellipsis)
            val name = listOf(modelName(account, model), if (effort.isEmpty()) "" else effortName(effort)).filter { it.isNotEmpty() }
            val who = stringResource(R.string.who_answers, (listOf(account?.label.orEmpty()) + name).joinToString(", "))
            Row(
                Modifier.clip(RoundedCornerShape(12.dp)).clickable(enabled = accounts.isNotEmpty(), role = Role.Button) { picking = true }.testTag("who").semantics(mergeDescendants = true) { contentDescription = who }.heightIn(min = 48.dp).padding(horizontal = 8.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (lead) Text(stringResource(R.string.lead), color = tm.fg3, style = Type.meta)
                SeatToken(account, 20.dp)
                Text(name.firstOrNull() ?: account?.label.orEmpty(), Modifier.widthIn(max = 160.dp), color = tm.fg, style = Type.control.copy(fontWeight = FontWeight.W500), maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (name.size > 1) Text(name[1], color = tm.fg3, style = Type.control, maxLines = 1)
                Icon(Icons.down, null, Modifier.size(14.dp), tint = tm.fg3)
            }
        }
        // on a low screen (a phone on its side, or the keyboard up) the words of the chat need the room more
        val low = with(LocalDensity.current) { LocalWindowInfo.current.containerSize.height.toDp() } < 480.dp
        if (!low && !WindowInsets.isImeVisible && account != null) FlowRow(Modifier.testTag("limits"), horizontalArrangement = Arrangement.spacedBy(18.dp, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            account.limits.filter { it.id == "5h" || it.id == "week" }.forEach { LimitLine(it) }
        }
    }
    if (picking) PickerSheet(accounts, accountId, model, effort, mode, onAccount, onModel, onEffort, onMode, onClose = { picking = false })
    if (attaching) Sheet({ attaching = false }) {
        ChoiceRow(stringResource(R.string.attach_photos), false, lead = { Icon(Icons.picture, null, Modifier.size(20.dp), tint = tm.fg2) }) { attaching = false; photos.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
        ChoiceRow(stringResource(R.string.attach_files), false, lead = { Icon(Icons.file, null, Modifier.size(20.dp), tint = tm.fg2) }) { attaching = false; documents.launch(arrayOf("*/*")) }
    }
}

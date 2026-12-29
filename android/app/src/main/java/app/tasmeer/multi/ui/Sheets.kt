package app.tasmeer.multi.ui

import androidx.compose.ui.semantics.contentDescription
import androidx.compose.material3.Switch
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.R
import app.tasmeer.multi.core.Account
import app.tasmeer.multi.data.Repo

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Sheet(onClose: () -> Unit, content: @Composable ColumnScope.() -> Unit) =
    ModalBottomSheet(onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = tm.raise, contentColor = tm.fg, dragHandle = {
        // a way out that is always there: a tall sheet leaves nothing beside it to tap, and a keyboard that has just gone may swallow Back (seen Dec 27, 2026, Android 16)
        Box(Modifier.fillMaxWidth()) { BottomSheetDefaults.DragHandle(Modifier.align(Alignment.Center)); IconAction(Icons.close, R.string.close, Modifier.align(Alignment.CenterEnd).padding(end = 8.dp), onClick = onClose) }
    }) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 16.dp), content = content)
    }

/** Every account with what is left of its limits. */
@Composable
fun AccountsSheet(repo: Repo, onClose: () -> Unit) {
    val accounts by repo.accounts.collectAsStateWithLifecycle()
    Sheet(onClose) {
        Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.accounts), Modifier.weight(1f).semantics { heading() }, color = tm.fg, style = Type.title)
            IconAction(Icons.refresh, R.string.accounts_refresh) { repo.refreshUsage() }
        }
        accounts.forEach { a ->
            Row(Modifier.padding(start = 20.dp, end = 12.dp, top = 12.dp, bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                AccountLines(a, Modifier.weight(1f))
                val name = a.label.ifEmpty { a.id }
                Switch(!a.off, { on -> repo.accountOff(a.id, !on) }, Modifier.testTag("account-on").semantics { contentDescription = name })
            }
        }
    }
}

@Composable
fun AccountLines(a: Account, modifier: Modifier = Modifier) = Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
    SeatToken(a, 26.dp)
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(a.label.ifEmpty { a.id }, color = if (a.signedIn) tm.fg else tm.fg3, style = Type.row, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (!a.signedIn) Text(stringResource(R.string.account_signed_out), color = tm.fg3, style = Type.meta)
        else {
            a.limits.forEach { LimitLine(it, Modifier.fillMaxWidth(), wide = true) }
            val now by rememberNow()
            if (a.checkedAt > 0) Text(stringResource(R.string.accounts_checked, moment(LocalContext.current, a.checkedAt, now)), color = tm.fg3, style = Type.meta)
        }
    }
}

/** Who answers, with which model, how thoroughly, and what it may do. With [workers], the same for a project's new workers: each may also be left as the lead chat has it. */
@Composable
fun PickerSheet(
    accounts: List<Account>, accountId: String, model: String, effort: String, mode: String?,
    onAccount: (String) -> Unit, onModel: (String) -> Unit, onEffort: (String) -> Unit, onMode: (String) -> Unit, workers: Boolean = false, lead: Account? = null, onClose: () -> Unit,
) = Sheet(onClose) {
    val a = accounts.find { it.id == accountId } ?: lead
    var sure by remember { mutableStateOf(false) }
    val same = stringResource(R.string.as_lead)
    if (workers) {
        Text(stringResource(R.string.workers), Modifier.padding(horizontal = 20.dp).semantics { heading() }, color = tm.fg, style = Type.title)
        Text(stringResource(R.string.workers_help), Modifier.padding(horizontal = 20.dp, vertical = 4.dp), color = tm.fg3, style = Type.meta)
    }
    SectionTitle(stringResource(R.string.account))
    if (workers) ChoiceRow(same, accountId.isEmpty()) { onAccount("") }
    accounts.filter { !it.off || it.id == accountId }.forEach { x ->
        val five = x.fiveHour()?.leftPct
        ChoiceRow(
            x.label.ifEmpty { x.id }, x.id == accountId, enabled = x.signedIn,
            under = if (!x.signedIn) stringResource(R.string.account_signed_out) else if (five != null) stringResource(R.string.limit_5h) + ": " + stringResource(R.string.limit_left, five) else null,
            lead = { SeatToken(x, 24.dp) },
        ) { onAccount(x.id) }
    }
    if (!a?.models.isNullOrEmpty()) {
        SectionTitle(stringResource(R.string.model))
        if (workers) ChoiceRow(same, model.isEmpty()) { onModel("") }
        a.models.filter { !workers || it.id.isNotEmpty() }.forEach { m -> ChoiceRow(m.label.ifEmpty { m.id }, m.id == model) { onModel(m.id) } }
    }
    if (!a?.efforts.isNullOrEmpty()) {
        SectionTitle(stringResource(R.string.effort))
        if (workers) ChoiceRow(same, effort.isEmpty()) { onEffort("") }
        a.efforts.forEach { e -> ChoiceRow(effortName(e), e == effort) { onEffort(e) } }
    }
    if (mode != null) {
        SectionTitle(stringResource(R.string.mode))
        if (workers) ChoiceRow(same, mode.isEmpty()) { onMode("") }
        ChoiceRow(modeName("ask"), mode == "ask") { onMode("ask") }
        if (!workers) ChoiceRow(modeName("plan"), mode == "plan") { onMode("plan") }
        ChoiceRow(modeName("edit"), mode == "edit") { onMode("edit") }
        ChoiceRow(modeName("full"), mode == "full") { if (mode != "full") sure = true }
    }
    if (sure) Confirm(stringResource(R.string.mode_full_ask), stringResource(R.string.mode_full_help), stringResource(R.string.mode_full_yes), { sure = false; onMode("full") }, { sure = false })
}

@Composable
fun modeName(id: String): String = when (id) {
    "ask" -> stringResource(R.string.mode_ask)
    "plan" -> stringResource(R.string.mode_plan)
    "edit" -> stringResource(R.string.mode_edit)
    "full" -> stringResource(R.string.mode_full)
    else -> id
}

/** One text or number to change. [fits] says whether it can be saved. */
@Composable
fun TextDialog(title: String, start: String, number: Boolean = false, lines: Int = 1, help: String = "", fits: (String) -> Boolean = { true }, onSave: (String) -> Unit, onClose: () -> Unit) {
    var text by rememberSaveable { mutableStateOf(start) }
    AlertDialog(
        onClose, containerColor = tm.raise,
        title = { Text(title, color = tm.fg, style = Type.row) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                BasicTextField(
                    text, { text = it }, Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(tm.bubble).padding(14.dp).testTag("text-dialog").semantics { contentDescription = title },
                    textStyle = Type.row.copy(color = tm.fg), cursorBrush = SolidColor(tm.fg), singleLine = lines == 1, minLines = if (lines == 1) 1 else 4, maxLines = lines,
                    keyboardOptions = KeyboardOptions(keyboardType = if (number) KeyboardType.Number else KeyboardType.Text, capitalization = if (number) KeyboardCapitalization.None else KeyboardCapitalization.Sentences),
                )
                if (help.isNotEmpty()) Text(help, color = tm.fg3, style = Type.meta)
            }
        },
        confirmButton = { QuietButton(stringResource(R.string.save), Modifier.testTag("save"), enabled = fits(text)) { onSave(text); onClose() } },
        dismissButton = { QuietButton(stringResource(R.string.cancel), onClick = onClose) },
    )
}

@Composable
fun Confirm(title: String, text: String, yes: String, onYes: () -> Unit, onNo: () -> Unit) = AlertDialog(
    onNo, containerColor = tm.raise,
    title = { Text(title, color = tm.fg, style = Type.title) },
    text = { Text(text, color = tm.fg2, style = Type.control) },
    confirmButton = { QuietButton(yes, Modifier.testTag("confirm"), danger = true, onClick = onYes) },
    dismissButton = { QuietButton(stringResource(R.string.cancel), onClick = onNo) },
)

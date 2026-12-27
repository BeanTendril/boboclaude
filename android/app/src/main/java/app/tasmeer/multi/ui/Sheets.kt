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
import androidx.compose.runtime.getValue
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

/** Who answers, with which model, how thoroughly; for a new chat also what it may do. */
@Composable
fun PickerSheet(
    accounts: List<Account>, accountId: String, model: String, effort: String, mode: String?,
    onAccount: (String) -> Unit, onModel: (String) -> Unit, onEffort: (String) -> Unit, onMode: (String) -> Unit, onClose: () -> Unit,
) = Sheet(onClose) {
    val a = accounts.find { it.id == accountId }
    SectionTitle(stringResource(R.string.account))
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
        a.models.forEach { m -> ChoiceRow(m.label.ifEmpty { m.id }, m.id == model) { onModel(m.id) } }
    }
    if (!a?.efforts.isNullOrEmpty()) {
        SectionTitle(stringResource(R.string.effort))
        a.efforts.forEach { e -> ChoiceRow(effortName(e), e == effort) { onEffort(e) } }
    }
    if (mode != null) {
        SectionTitle(stringResource(R.string.mode))
        ChoiceRow(stringResource(R.string.mode_edit), mode == "edit") { onMode("edit") }
        ChoiceRow(stringResource(R.string.mode_ask), mode == "ask") { onMode("ask") }
    }
}

@Composable
fun Confirm(title: String, text: String, yes: String, onYes: () -> Unit, onNo: () -> Unit) = AlertDialog(
    onNo, containerColor = tm.raise,
    title = { Text(title, color = tm.fg, style = Type.title) },
    text = { Text(text, color = tm.fg2, style = Type.control) },
    confirmButton = { QuietButton(yes, Modifier.testTag("confirm"), danger = true, onClick = onYes) },
    dismissButton = { QuietButton(stringResource(R.string.cancel), onClick = onNo) },
)

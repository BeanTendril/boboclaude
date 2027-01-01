package app.tasmeer.multi.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.BuildConfig
import app.tasmeer.multi.Notify
import app.tasmeer.multi.R
import app.tasmeer.multi.core.Device
import app.tasmeer.multi.core.LinkState
import app.tasmeer.multi.data.Repo
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(repo: Repo, onBack: () -> Unit) = Column(Modifier.fillMaxSize()) {
    val pc by repo.pc.collectAsStateWithLifecycle()
    val link by repo.link.collectAsStateWithLifecycle()
    val outbox by repo.outbox.collectAsStateWithLifecycle()
    val online = link is LinkState.Online
    val scope = rememberCoroutineScope()
    var devices by remember { mutableStateOf<List<Device>?>(null) }
    var forget by remember { mutableStateOf(false) }
    var remove by remember { mutableStateOf<Device?>(null) }
    LaunchedEffect(online) { if (online) devices = repo.devices() }

    TopBar {
        IconAction(Icons.back, R.string.back, onClick = onBack)
        Text(stringResource(R.string.settings), Modifier.padding(start = 4.dp).semantics { heading() }, color = tm.fg, style = Type.title)
    }
    Column(Modifier.verticalScroll(rememberScrollState()).windowInsetsPadding(barInsets.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom)).padding(horizontal = 20.dp)) {
        Row(Modifier.padding(vertical = 8.dp).semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Dot(if (online) tm.done else tm.warn)
            Column {
                Text(pc?.host.orEmpty().ifEmpty { pc?.address.orEmpty() }, color = tm.fg, style = Type.row)
                Text(pc?.address.orEmpty(), color = tm.fg3, style = Type.meta)
                Text(stringResource(if (online) R.string.link_connected else R.string.link_off), color = tm.fg2, style = Type.meta)
            }
        }
        PcSettings(repo, online)
        Text(stringResource(R.string.devices), Modifier.padding(top = 20.dp, bottom = 4.dp).semantics { heading() }, color = tm.fg2, style = Type.control)
        val now by rememberNow()
        devices?.forEach { d ->
            Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(d.name, color = tm.fg, style = Type.row)
                    Text(if (d.current) stringResource(R.string.device_this) else stringResource(R.string.device_seen, moment(LocalContext.current, d.lastSeen, now)), color = tm.fg3, style = Type.meta)
                }
                if (!d.current) QuietButton(stringResource(R.string.device_remove), enabled = online) { remove = d }
            }
        } ?: Text(stringResource(R.string.devices_offline), color = tm.fg3, style = Type.control)
        QuietButton(stringResource(R.string.forget), Modifier.padding(top = 28.dp).fillMaxWidth().testTag("forget"), danger = true) { forget = true }
        Text(stringResource(R.string.version, BuildConfig.VERSION_NAME), Modifier.padding(top = 20.dp, bottom = 8.dp), color = tm.fg3, style = Type.meta)
        UpdateCheck()
        PushUnlock(repo)
    }
    if (forget) Confirm(
        stringResource(R.string.forget_ask),
        stringResource(R.string.forget_help) + if (outbox.isEmpty()) "" else "\n\n" + pluralStringResource(R.plurals.forget_unsent, outbox.size, outbox.size),
        stringResource(R.string.forget), { forget = false; repo.forget() }, { forget = false },
    )
    remove?.let { d ->
        Confirm(stringResource(R.string.device_remove_ask, d.name), stringResource(R.string.device_remove_help), stringResource(R.string.device_remove), {
            remove = null
            scope.launch { if (repo.removeDevice(d.id)) devices = repo.devices() else repo.say(app.tasmeer.multi.data.Notice.Failed) }
        }, { remove = null })
    }
}

/** Only while this phone has no Firebase project, from the PC or from here. */
@Composable
private fun PushUnlock(repo: Repo) {
    val ready by Notify.ready.collectAsStateWithLifecycle()
    if (ready) return
    val scope = rememberCoroutineScope()
    var password by remember { mutableStateOf("") }
    var wrong by remember { mutableStateOf(false) }
    val go: () -> Unit = { scope.launch { wrong = !repo.unlockPush(password) } }
    Field(R.string.push_password, password, { password = it; wrong = false }, null, "push-password", KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Go), go)
    if (wrong) Text(stringResource(R.string.push_wrong), Modifier.padding(top = 6.dp), color = tm.warn, style = Type.meta)
    QuietButton(stringResource(R.string.push_unlock), Modifier.padding(vertical = 8.dp).fillMaxWidth(), enabled = password.isNotEmpty(), onClick = go)
}

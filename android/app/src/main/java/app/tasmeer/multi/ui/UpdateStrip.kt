package app.tasmeer.multi.ui

import android.content.Intent
import android.provider.Settings
import android.text.format.Formatter
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.App
import app.tasmeer.multi.R
import app.tasmeer.multi.data.UpdateStep

/** Above the chats, only while there is a new version to take. */
@Composable
fun UpdateStrip() {
    val context = LocalContext.current
    val updater = (context.applicationContext as App).updater
    val now by updater.state.collectAsStateWithLifecycle()
    val text = when (now.step) {
        UpdateStep.Found -> stringResource(R.string.update_found, now.version, Formatter.formatShortFileSize(context, now.size))
        UpdateStep.Ready -> stringResource(R.string.update_ready, now.version)
        UpdateStep.Loading -> stringResource(R.string.update_loading)
        UpdateStep.Allow -> stringResource(R.string.update_allow)
        UpdateStep.Installing -> stringResource(R.string.update_installing)
        UpdateStep.Failed -> stringResource(R.string.update_failed)
        else -> return
    }
    Row(
        Modifier.fillMaxWidth().background(tm.bubble).padding(horizontal = 20.dp, vertical = 7.dp).testTag("update"),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(text, Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite }, color = tm.fg2, style = Type.control)
        when (now.step) {
            UpdateStep.Loading, UpdateStep.Installing -> Unit
            UpdateStep.Allow -> MainButton(stringResource(R.string.update_settings)) {
                runCatching { context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, "package:${context.packageName}".toUri())) }
            }
            else -> MainButton(stringResource(R.string.update), onClick = updater::update)
        }
    }
}

/** Under the version in the settings. */
@Composable
fun UpdateCheck() {
    val updater = (LocalContext.current.applicationContext as App).updater
    if (!updater.on) return
    val now by updater.state.collectAsStateWithLifecycle()
    val said = when { now.missed -> R.string.update_no_answer; now.step == UpdateStep.Checking -> R.string.update_checking; now.step == UpdateStep.Current -> R.string.update_current; else -> null }
    if (said != null) Text(stringResource(said), Modifier.padding(bottom = 8.dp).semantics { liveRegion = LiveRegionMode.Polite }, color = tm.fg2, style = Type.meta)
    UpdateStrip()
    QuietButton(stringResource(R.string.update_check), Modifier.padding(top = 8.dp, bottom = 20.dp).fillMaxWidth(), enabled = now.step !in setOf(UpdateStep.Checking, UpdateStep.Loading, UpdateStep.Installing), onClick = updater::check)
}

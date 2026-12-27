package app.tasmeer.multi.preview

import android.graphics.Color
import android.os.Bundle
import android.os.Process
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import app.tasmeer.multi.R
import app.tasmeer.multi.ui.Type
import app.tasmeer.multi.ui.tm

/** An HTML file in [LockedWeb], in the process ":page", which has no network and ends with the screen. The app's own bar stays above it, so no page can pass for the app. */
class PageActivity : FileActivity() {
    private var web: LockedWeb? = null
    private val walled by lazy { LockedWeb.netless() }

    @Composable
    override fun Whole() = Framed {
        var broken by remember { mutableStateOf(!walled || file.length() > MAX_PAGE) }
        if (broken) NotShown(summary, if (walled) R.string.file_not_shown else R.string.page_no_wall)
        else Column(Modifier.fillMaxSize()) {
            Text(stringResource(R.string.page_note), Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp), color = tm.fg2, style = Type.meta)
            // Dec 27, 2026: the first WebView of this new process takes seconds on the main thread, so the bar and "Opening" are on the screen before it is made
            var make by remember { mutableStateOf(false) }; var done by remember { mutableStateOf(false) }
            LaunchedEffect(Unit) { repeat(2) { withFrameNanos {} }; make = true }
            Box(Modifier.weight(1f).fillMaxWidth()) {
                if (make) AndroidView({ c -> LockedWeb.nameFolder(); LockedWeb(c, file.readBytes(), script = true, onDone = { done = true }, onBroken = { broken = true }).also { web = it; it.setBackgroundColor(Color.WHITE) } }, Modifier.fillMaxSize().testTag("page"))
                if (!done) Text(stringResource(R.string.file_loading), Modifier.padding(16.dp), color = tm.fg3, style = Type.control)
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        web?.destroy()
        if (isFinishing) Process.killProcess(Process.myPid()) // nothing a page did outlives it
    }

    private companion object { const val MAX_PAGE = 10L * 1024 * 1024 }
}

package app.tasmeer.multi.preview

import android.graphics.Color
import android.os.Bundle
import android.os.Process
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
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
            AndroidView({ c -> LockedWeb.nameFolder(); LockedWeb(c, file.readBytes(), script = true, onDone = {}, onBroken = { broken = true }).also { web = it; it.setBackgroundColor(Color.WHITE) } }, Modifier.weight(1f).fillMaxWidth().testTag("page"))
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        web?.destroy()
        if (isFinishing) Process.killProcess(Process.myPid()) // nothing a page did outlives it
    }

    private companion object { const val MAX_PAGE = 10L * 1024 * 1024 }
}

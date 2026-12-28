package app.tasmeer.multi.ui.visual

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import app.tasmeer.multi.App
import app.tasmeer.multi.core.VisualItem
import app.tasmeer.multi.ui.TasmeerTheme

/** A visual of the open chat in full screen. A screen of its own, so that a chat that goes on below cannot scroll it away. */
class VisualActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        val repo = (application as App).repo; val chat = repo.open.value
        // after a killed app there is no open chat yet: back to where it comes again
        val v = chat?.items?.find { it.id == intent.getStringExtra("item") }?.let { it as? VisualItem }?.visual?.let { Tmviz.read(it).visual } ?: return finish()
        val first = unpack(intent.getStringExtra("choice"))
        setContent {
            TasmeerTheme { val state = rememberSaveable(stateSaver = ChoiceSaver) { mutableStateOf(first) }; VisualScreen(v, state, { repo.giveBack(chat.key, it); finish() }, ::finish) }
        }
    }
}

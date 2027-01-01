package app.tasmeer.multi

import android.content.Intent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import app.tasmeer.multi.ui.Root
import app.tasmeer.multi.ui.TasmeerTheme

class MainActivity : ComponentActivity() {
    private val repo get() = (application as App).repo
    private val updater get() = (application as App).updater
    private var tapped by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) tapped = intent.getStringExtra("chat") // a tapped notification names its chat
        setContent { TasmeerTheme { Root(repo, tapped) { tapped = null } } }
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); intent.getStringExtra("chat")?.let { tapped = it } }

    override fun onStart() { super.onStart(); Notify.clear(this); repo.foreground(); updater.opened() }
    override fun onStop() { super.onStop(); repo.background(); updater.left() }
}

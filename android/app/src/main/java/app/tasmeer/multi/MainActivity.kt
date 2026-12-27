package app.tasmeer.multi

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import app.tasmeer.multi.ui.Root
import app.tasmeer.multi.ui.TasmeerTheme

class MainActivity : ComponentActivity() {
    private val repo get() = (application as App).repo

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContent { TasmeerTheme { Root(repo) } }
    }

    override fun onStart() { super.onStart(); repo.foreground() }
    override fun onStop() { super.onStop(); repo.background() }
}

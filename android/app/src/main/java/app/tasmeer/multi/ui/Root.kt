package app.tasmeer.multi.ui

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import app.tasmeer.multi.Notify
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.R
import app.tasmeer.multi.data.Notice
import app.tasmeer.multi.data.Repo
import app.tasmeer.multi.ui.artifacts.ArtifactsScreen

enum class Screen { List, Chat, New, Settings, Artifacts, Projects }

private val ease = CubicBezierEasing(0.23f, 1f, 0.32f, 1f)

/** Which screen is shown. The chat's key is kept as well, so a killed app comes back to the same chat. */
@Composable
fun Root(repo: Repo, tapped: String? = null, onTapped: () -> Unit = {}) {
    val context = LocalContext.current
    LaunchedEffect(repo) {
        repo.notices.collect { n ->
            val text = when (n) {
                Notice.NoPreview -> R.string.notice_no_preview; Notice.Offline -> R.string.notice_offline; Notice.Failed -> R.string.notice_failed
                Notice.TooBig -> R.string.notice_too_big; Notice.TooMany -> R.string.notice_too_many
                Notice.Unreadable -> R.string.notice_unreadable; Notice.KeptOnPc -> R.string.notice_kept; Notice.FileTooBig -> R.string.notice_file_too_big
            }
            Toast.makeText(context, text, Toast.LENGTH_LONG).show()
        }
    }
    LaunchedEffect(repo) { repo.said.collect { Toast.makeText(context, it, Toast.LENGTH_LONG).show() } }
    val pc by repo.pc.collectAsStateWithLifecycle()
    Box(Modifier.fillMaxSize().background(tm.bg)) {
        val p = pc
        if (p == null || p.device.isEmpty() || p.digits != null) { PairScreen(repo, p); return@Box }

        var screen by rememberSaveable { mutableStateOf(Screen.List) }
        var key by rememberSaveable { mutableStateOf<String?>(null) }
        val open by repo.open.collectAsStateWithLifecycle()
        // the screens may be new while the process is not (the app was swiped away): a chat nobody sees must not count as read on the PC
        LaunchedEffect(Unit) { if (screen == Screen.Chat) key?.let(repo::openChat) else repo.closeChat() }
        fun show(k: String) { key = k; repo.openChat(k); screen = Screen.Chat }
        LaunchedEffect(tapped) { if (tapped != null) { show(tapped); onTapped() } }
        // asked once the phone is paired: before that nothing could send one
        val allow = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
        val push by Notify.ready.collectAsStateWithLifecycle()
        LaunchedEffect(push) { if (Build.VERSION.SDK_INT >= 33 && push) allow.launch(Manifest.permission.POST_NOTIFICATIONS) }
        var filesOf by rememberSaveable { mutableStateOf<String?>(null) } // the chat whose files are shown; it stays open below them
        var project by rememberSaveable { mutableStateOf<String?>(null) }
        fun back() { val of = filesOf; filesOf = null; if ((screen == Screen.Artifacts || screen == Screen.Projects) && of != null) return show(of); if (screen == Screen.Chat) repo.closeChat(); screen = Screen.List }
        LaunchedEffect(open?.key) {
            when (val k = open?.key) {
                null -> {}
                "" -> back()
                Repo.NEW -> { repo.closeChat(); screen = Screen.New }
                else -> key = k // a new chat gets its real key once it is sent
            }
        }
        BackHandler(screen != Screen.List) { back() }

        AnimatedContent(
            screen,
            transitionSpec = {
                if (targetState != Screen.List) (slideInHorizontally(tween(320, easing = ease)) { it }) togetherWith (slideOutHorizontally(tween(320, easing = ease)) { -it / 4 } + fadeOut(tween(320), 0.5f))
                else (slideInHorizontally(tween(320, easing = ease)) { -it / 4 } + fadeIn(tween(320), 0.5f)) togetherWith slideOutHorizontally(tween(320, easing = ease)) { it }
            },
            label = "screen",
        ) { s ->
            Box(Modifier.fillMaxSize().background(tm.bg)) {
                when (s) {
                    Screen.List -> ChatListScreen(repo, ::show, onNew = { screen = Screen.New }, onSettings = { screen = Screen.Settings }, onArtifacts = { filesOf = null; screen = Screen.Artifacts }, onProjects = { filesOf = null; project = null; screen = Screen.Projects })
                    Screen.Chat -> ChatScreen(repo, { filesOf = it; screen = Screen.Artifacts }, { k, p -> filesOf = k; project = p; screen = Screen.Projects }, ::back)
                    Screen.New -> NewChatScreen(repo, onBack = ::back, onSent = ::show)
                    Screen.Settings -> SettingsScreen(repo, ::back)
                    Screen.Projects -> ProjectsScreen(repo, remember { project }, { filesOf = null; show(it) }, ::back)
                    Screen.Artifacts -> ArtifactsScreen(repo, remember { filesOf }, { filesOf = null; show(it) }, ::back)
                }
            }
        }
    }
}

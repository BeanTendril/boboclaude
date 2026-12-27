package app.tasmeer.multi.ui.artifacts

import androidx.compose.runtime.Composable
import app.tasmeer.multi.core.Artifact

// A plain stand-in (Dec 26, 2026): the visuals part of the project puts its screen here and its way in; see android/README.md.

/** true: the chat list shows the button that leads here. */
const val ARTIFACTS_READY = false

/** Everything the chats showed. [load] asks the PC; [openChat] goes to the chat a thing came from. */
@Composable
fun ArtifactsScreen(load: suspend (chat: String?) -> List<Artifact>, openChat: (key: String) -> Unit, onBack: () -> Unit) {}

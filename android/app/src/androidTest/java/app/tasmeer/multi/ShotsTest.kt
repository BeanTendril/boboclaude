package app.tasmeer.multi

import android.graphics.Bitmap
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.tasmeer.multi.core.LinkState
import java.io.File
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Pictures of the main screens for a person to look at: `node e2e.cjs a2 --shots`. The runner sets the look, this only walks through. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class ShotsTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()
    private val repo get() = (ui.activity.application as App).repo
    private val look = InstrumentationRegistry.getArguments().getString("look", "x")

    private fun shot(name: String) {
        ui.waitForIdle(); Thread.sleep(700) // sheets and the keyboard move outside of Compose's clock
        val dir = File(ui.activity.getExternalFilesDir(null), "shots").apply { mkdirs() }
        InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot().let { b -> File(dir, "$look-$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) } }
    }
    private fun back() = InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
    private fun tap(tag: String) { ui.waitUntil(10_000) { ui.onAllNodes(hasTestTag(tag)).fetchSemanticsNodes().isNotEmpty() }; ui.onNodeWithTag(tag).performClick() }

    @Test fun walk() {
        if (look == "landscape") {
            ui.activity.requestedOrientation = android.content.pm.ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
            ui.waitUntil(10_000) { ui.activity.resources.configuration.run { screenWidthDp > screenHeightDp } }
        }
        ui.waitUntil(15_000) { repo.link.value is LinkState.Online && repo.chats.value != null }
        shot("1-list")
        tap("accounts"); shot("2-accounts")
        back()
        for (key in listOf("claude:md", "claude:all", "claude:ask")) {
            openByRow(key)
            shot("3-" + key.substringAfter(':'))
            if (key != "claude:ask") { ui.onNodeWithTag("messages").performTouchInput { swipeDown(durationMillis = 300) }; shot("3-" + key.substringAfter(':') + "-up") }
            if (key == "claude:md") { tap("who"); shot("4-picker"); back() }
            tap("back"); ui.waitUntil(10_000) { repo.open.value == null }
        }
        tap("new-chat"); shot("5-new"); back()
        tap("settings"); shot("6-settings")
    }

    private fun openByRow(key: String) {
        val title = repo.chats.value!!.first { it.key == key }.title
        ui.onNodeWithTag("chats").performScrollToNodeWith(title)
        ui.waitUntil(10_000) { repo.open.value?.loaded == true }
    }
    private fun androidx.compose.ui.test.SemanticsNodeInteraction.performScrollToNodeWith(title: String) {
        performScrollToNode(androidx.compose.ui.test.hasText(title)); ui.onNode(androidx.compose.ui.test.hasText(title)).performClick()
    }
}

package app.tasmeer.multi

import android.graphics.Bitmap
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.isEnabled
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
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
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
        // built is not drawn: a slow phone still showed the list when the first chat was open (Dec 27, 2026)
        val drawn = CountDownLatch(1); val from = System.nanoTime()
        ui.runOnUiThread { ui.activity.window.decorView.run { viewTreeObserver.registerFrameCommitCallback { drawn.countDown() }; invalidate() } }
        check(drawn.await(10, TimeUnit.SECONDS)) { "$name was never drawn" }; android.util.Log.i("shots", "$look-$name drawn after ${(System.nanoTime() - from) / 1_000_000} ms more")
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
            if (key == "claude:ask") ui.waitUntil(5_000) { ui.onAllNodes(hasTestTag("deny") and isEnabled()).fetchSemanticsNodes().isNotEmpty() } // the buttons rest at first
            shot("3-" + key.substringAfter(':'))
            if (key != "claude:ask") { ui.onNodeWithTag("messages").performTouchInput { swipeDown(durationMillis = 300) }; shot("3-" + key.substringAfter(':') + "-up") }
            if (key == "claude:md") { tap("who"); shot("4-picker"); back() }
            tap("back"); ui.waitUntil(10_000) { repo.open.value == null }
        }
        tap("new-chat"); shot("5-new"); ui.onNodeWithContentDescription(ui.activity.getString(R.string.back)).performClick() // not the key: the keyboard may take it (Dec 27, 2026)
        tap("settings"); shot("6-settings")
    }

    private fun openByRow(key: String) {
        val title = repo.chats.value!!.first { it.key == key }.title
        ui.onNodeWithTag("chats").performScrollToNodeWith(title)
        ui.waitUntil(10_000) { repo.open.value?.loaded == true }
        ui.waitUntil(10_000) { ui.onAllNodes(hasTestTag("messages")).fetchSemanticsNodes().isNotEmpty() } // loaded comes before drawn (Dec 27, 2026)
    }
    private fun androidx.compose.ui.test.SemanticsNodeInteraction.performScrollToNodeWith(title: String) {
        performScrollToNode(androidx.compose.ui.test.hasText(title)); ui.onNode(androidx.compose.ui.test.hasText(title)).performClick()
    }
}

package app.tasmeer.multi

import android.graphics.Bitmap
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.tasmeer.multi.core.LinkState
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Pictures of the steps, the cards and the background work: `node e2e.cjs a2 --shots`, as ShotsTest. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class ActivityShotsTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()
    private val repo get() = (ui.activity.application as App).repo
    private val look = InstrumentationRegistry.getArguments().getString("look", "x")

    private fun act(what: String) { (URL("http://127.0.0.1:7900/act?do=$what").openConnection() as HttpURLConnection).run { requestMethod = "POST"; inputStream.use { it.readBytes() } }; Thread.sleep(400) }
    private fun shot(name: String) {
        ui.waitForIdle(); Thread.sleep(500)
        val dir = File(ui.activity.getExternalFilesDir(null), "shots").apply { mkdirs() }
        InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot().let { b -> File(dir, "$look-7-$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) } }
    }
    private fun seeTag(tag: String) = ui.waitUntil(10_000) { ui.onAllNodes(hasTestTag(tag)).fetchSemanticsNodes().isNotEmpty() }
    private fun to(tag: String) = ui.onNodeWithTag("messages").performScrollToNode(hasTestTag(tag))
    private fun open(key: String) {
        val title = repo.chats.value!!.first { it.key == key }.title
        seeTag("chats"); ui.onNodeWithTag("chats").performScrollToNode(hasText(title)); ui.onNodeWithText(title).performClick(); ui.waitUntil(10_000) { repo.open.value?.loaded == true }
    }

    @Test fun walk() {
        if (look == "landscape") {
            ui.activity.requestedOrientation = android.content.pm.ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
            ui.waitUntil(10_000) { ui.activity.resources.configuration.run { screenWidthDp > screenHeightDp } }
        }
        ui.waitUntil(15_000) { repo.link.value is LinkState.Online && repo.chats.value != null }
        act("chats"); ui.waitUntil(10_000) { repo.chats.value!!.any { it.key == "claude:live" } }
        open("claude:steps"); shot("switches")
        to("step:t:l1"); ui.onNodeWithTag("step:t:l1").performClick(); shot("alone")
        to("group"); shot("folded"); ui.onNodeWithTag("group").performClick(); shot("group")
        to("step:t:e3"); ui.onNodeWithTag("step:t:e3").performClick(); shot("detail")
        ui.onNodeWithTag("back").performClick(); ui.waitUntil(10_000) { repo.open.value == null }
        open("claude:live")
        act("start&kind=test&detail=node+--test+test/upload.test.js&name=Bash"); act("task"); act("task&id=b2&title=npm+run+lint&state=error"); shot("live")
        act("todo&done=2"); act("memory&pct=84"); ui.waitUntil(10_000) { repo.open.value?.todo != null }; to("todo"); shot("todo"); ui.onNodeWithTag("messages").performScrollToIndex(0); act("memory&pct=93"); shot("memory"); act("todo&n=0"); act("memory&pct=5"); act("end")
        for (kind in listOf("short", "long", "cut", "edit", "write", "question", "plan")) { ui.onNodeWithTag("messages").performScrollToIndex(0); act("ask&kind=$kind"); seeTag("ask"); ui.waitUntil(10_000) { ui.onAllNodes(hasTestTag("deny") and androidx.compose.ui.test.isEnabled()).fetchSemanticsNodes().isNotEmpty() }; shot(kind); if (kind == "long") { ui.onNodeWithTag("big").performScrollTo().performClick(); seeTag("whole"); shot("long-full"); ui.onNodeWithContentDescription(ui.activity.getString(R.string.close)).performClick() }; if (kind == "question" || look == "large" || look == "landscape") { ui.onNodeWithTag("messages").performTouchInput { swipeDown(durationMillis = 300) }; shot("$kind-up") }; act("pc-answers") }
        ui.onNodeWithTag("messages").performScrollToIndex(0); shot("closed"); act("finish")
    }
}

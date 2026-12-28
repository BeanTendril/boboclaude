package app.tasmeer.multi

import android.graphics.Bitmap
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeUp
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.tasmeer.multi.core.LinkState
import java.io.File
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Pictures of every kind of drawing, of files and of the artifact lists, for a person to look at: `node e2e.cjs a2 --shots`. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class VisualShotsTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()
    private val ins = InstrumentationRegistry.getInstrumentation()
    private val repo get() = (ins.targetContext.applicationContext as App).repo
    private val look = InstrumentationRegistry.getArguments().getString("look", "x")

    private fun shot(name: String) {
        ui.waitForIdle(); Thread.sleep(500); val dir = File(ins.targetContext.getExternalFilesDir(null), "shots").apply { mkdirs() }
        ins.uiAutomation.takeScreenshot().let { b -> File(dir, "$look-$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) } }
    }
    private fun seeTag(tag: String) = ui.waitUntil(15_000) { ui.onAllNodes(hasTestTag(tag)).fetchSemanticsNodes().isNotEmpty() }
    private fun tap(tag: String) { seeTag(tag); ui.onAllNodes(hasTestTag(tag)).onFirst().performClick() }
    /** With its title at the top, so the whole card is in the picture. */
    private fun to(m: androidx.compose.ui.test.SemanticsMatcher) { ui.waitUntil(20_000) { runCatching { ui.onNodeWithTag("messages").performScrollToNode(m) }.isSuccess }; ui.waitForIdle() }
    private fun chart(title: String) = ui.onAllNodes(hasTestTag("chart") and hasContentDescription(title, substring = true)).onFirst()

    @org.junit.After fun upright() { ins.uiAutomation.setRotation(android.app.UiAutomation.ROTATION_UNFREEZE) }
    @Test fun visuals() {
        if (look == "landscape") { ins.uiAutomation.setRotation(android.app.UiAutomation.ROTATION_FREEZE_90); ui.waitUntil(10_000) { ui.activity.resources.configuration.run { screenWidthDp > screenHeightDp } } }
        ui.waitUntil(15_000) { repo.link.value is LinkState.Online && repo.chats.value != null }
        ui.onNodeWithTag("chats").performScrollToNode(hasText("Everything that can be drawn")); ui.onNode(hasText("Everything that can be drawn")).performClick()
        ui.waitUntil(15_000) { repo.open.value?.loaded == true }; seeTag("messages")
        for ((n, title) in listOf("Build time by day", "Answer time and size", "How a release goes out", "Visitors in December", "Memory while it runs", "Where the time goes", "Size by folder", "Change since last week", "Twenty machines", "Five thousand requests", "From commit to phone").withIndex()) {
            to(hasText(title)); to(if ("release" in title || "commit" in title) hasContentDescription(title, substring = true) else hasTestTag("chart") and hasContentDescription(title, substring = true)); shot("v%02d".format(n + 1))
        }
        to(hasText("broken.tmviz.json")); shot("v12-broken"); to(hasContentDescription("way.svg", substring = true)); shot("v13-pictures"); to(hasText("game.apk")); shot("v14-files")
        to(hasText("Build time by day")); to(hasTestTag("chart") and hasContentDescription("Build time by day", substring = true)); chart("Build time by day").performTouchInput { click(androidx.compose.ui.geometry.Offset(width * .93f, height * .6f)) }; to(hasTestTag("ask-about")); shot("v20-picked")
        to(hasText("Answer time and size")); ui.onNode(hasTestTag("full-screen") and androidx.compose.ui.test.hasAnyAncestor(hasTestTag("visual") and androidx.compose.ui.test.hasAnyDescendant(hasText("Answer time and size")))).performClick()
        seeTag("zoom-in"); shot("v21-full"); if (look == "landscape" || look == "large") { chart("Answer time").performTouchInput { swipeUp(startY = height * .7f, endY = 0f) }; shot("v21-scrolled") }; repeat(3) { ui.onNodeWithTag("zoom-in").performScrollTo().performClick() }; shot("v22-zoomed"); tap("values"); seeTag("value-list"); shot("v23-values"); ui.onNode(hasText("940 ms")).performClick(); shot("v24-full-picked"); tap("back")
        to(hasText("counter.html")); ui.onNode(hasText("counter.html")).performClick(); Thread.sleep(7_000); shot("v25-page"); ins.uiAutomation.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK); Thread.sleep(1_000)
        to(hasText("game.apk")); ui.onNode(hasText("game.apk")).performClick(); seeTag("not-shown"); shot("v26-not-shown"); tap("back")
        to(hasContentDescription("way.svg", substring = true)); ui.onNode(hasContentDescription("way.svg", substring = true)).performClick(); seeTag("zoom-in"); shot("v27-picture"); tap("back")
        tap("artifacts-chat"); seeTag("artifact"); shot("v28-artifacts-chat"); tap("back"); tap("back"); tap("artifacts-all"); seeTag("artifact"); shot("v29-artifacts-all")
    }
}

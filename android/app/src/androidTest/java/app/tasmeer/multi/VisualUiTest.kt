package app.tasmeer.multi

import android.content.Intent
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.click
import androidx.compose.ui.test.swipeRight
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.tasmeer.multi.core.FileRef
import app.tasmeer.multi.core.LinkState
import app.tasmeer.multi.preview.FileActivity
import app.tasmeer.multi.preview.Preview
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters

/** Visuals, files and artifacts through the screens, against the mock host's chat "Everything that can be drawn". Run by `node e2e.cjs a2 v`. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class VisualUiTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()
    private val ins = InstrumentationRegistry.getInstrumentation()
    private val app get() = ins.targetContext.applicationContext as App; private val repo get() = app.repo
    private val chat = "claude:visuals"; private val files get() = File(app.cacheDir, "files")
    private fun s(id: Int, vararg a: Any) = app.getString(id, *a)

    private fun ctl(path: String): String { val c = URL("http://127.0.0.1:7900$path").openConnection() as HttpURLConnection; c.requestMethod = "POST"; return c.inputStream.use { String(it.readBytes()) } }
    private fun until(what: String, ms: Long = 15_000, f: () -> Boolean) = try { ui.waitUntil(ms) { f() } } catch (e: Throwable) { throw AssertionError("never: $what; link=${repo.link.value} open=${repo.open.value?.key} loading=${repo.downloads.now.value}", e) }
    private fun there(text: String) = ui.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty()
    private fun see(text: String) = until("\"$text\"") { there(text) }
    private fun tags(t: String) = ui.onAllNodes(hasTestTag(t)).fetchSemanticsNodes().size
    private fun seeTag(t: String) = until("tag $t") { tags(t) > 0 }
    private fun tap(t: String) { seeTag(t); ui.onNodeWithTag(t).performClick() }
    private fun shell(c: String) = android.os.ParcelFileDescriptor.AutoCloseInputStream(ins.uiAutomation.executeShellCommand(c)).use { String(it.readBytes()) }
    private fun front() = shell("dumpsys activity activities").lines().firstOrNull { "topResumedActivity" in it }.orEmpty()
    private fun box() = repo.drafts.value[chat]?.text.orEmpty()
    private fun runs() = JSONObject(ctl("/stats")).getJSONArray("runs").length()

    private var sentBefore = 0 // the pretend PC counts what earlier tests sent too
    private fun open(title: String = "Everything that can be drawn") {
        sentBefore = runs()
        until("a connection and the list") { repo.link.value is LinkState.Online && repo.chats.value != null }
        repo.typed(chat, ""); files.deleteRecursively(); seeTag("chats")
        ui.onNodeWithTag("chats").performScrollToNode(hasText(title)); ui.onNodeWithText(title).performClick()
        until("it is open") { repo.open.value?.loaded == true }; seeTag("messages")
    }
    private fun to(text: String) { ui.onNodeWithTag("messages").performScrollToNode(hasText(text)); ui.waitForIdle() }
    /** Loaded by itself, so it may take a moment to be there. */
    private fun toPicture(name: String) = until("the picture $name", 30_000) { // it stops at the file's row until the picture is there: scrolling past cancels the drawing
        val drawn = hasContentDescription(s(R.string.picture_named, name)); runCatching { ui.onNodeWithTag("messages").performScrollToNode(drawn or hasText(name)) }; ui.onAllNodes(drawn).fetchSemanticsNodes().isNotEmpty()
    }
    /** The drawing whose card has this title. */
    private fun chart(title: String) = ui.onAllNodes(hasTestTag("chart") and hasContentDescription(title, substring = true)).onFirst()
    private fun said(title: String) = chart(title).fetchSemanticsNode().config.getOrNull(SemanticsProperties.ContentDescription)!!.joinToString()

    @Test fun v1_everyKindIsDrawnAndSaysItsValues() {
        open()
        for ((title, words) in listOf("Build time by day" to "Linux: Mon 41 s, Tue 39 s, Wed 74 s", "Answer time and size" to "Requests: 1 110 ms", "Visitors in December" to "1 Dec 2026", "Memory while it runs" to "and 50 more values", "Where the time goes" to "Build: Tests 31 min", "Size by folder" to "folder-a 60 MB",
            "Change since last week" to "upload -21.5%", "Twenty machines" to "and 200 more values", "Five thousand requests" to "and 4960 more values")) {
            to(title); until(title) { ui.onAllNodes(hasTestTag("chart") and hasContentDescription(title, substring = true)).fetchSemanticsNodes().isNotEmpty() }
            val w = said(title); assertTrue("$words in $w", words in w)
        }
        to("How a release goes out"); assertTrue(ui.onAllNodes(hasContentDescription("Did they pass? to Change pushed (no)", substring = true)).fetchSemanticsNodes().isNotEmpty())
        // broken: the words and the file
        to("broken.tmviz.json"); see(s(R.string.visual_not_drawn)); see("one value is missing")
    }

    @Test fun v2_pickFilterAndAsk() {
        open(); to("Build time by day")
        chart("Build time by day").performTouchInput { click(androidx.compose.ui.geometry.Offset(width * .93f, height * .6f)) }
        see("121 s"); see("cold cache"); see("Windows, Wed")
        ui.onNodeWithText("linux").performClick(); until("the picked value went with the filter") { !there("121 s") }; assertFalse("Windows:" in said("Build time by day"))
        ui.onNodeWithTag("show-all").performClick(); see("121 s")
        ui.onNodeWithTag("ask-about").performScrollTo().performClick()
        until("the question is in the box") { "Windows at Wed (121 s)" in box() }; assertEquals("and nothing was sent", sentBefore, runs())
    }

    @Test fun v3_rangeInFullScreen() {
        open(); to("Answer time and size"); ui.onNode(hasTestTag("full-screen") and hasAnyAncestor(hasTestTag("visual") and androidx.compose.ui.test.hasAnyDescendant(hasText("Answer time and size")))).performClick()
        until("full screen") { "VisualActivity" in front() }; seeTag("chart"); assertTrue("2 940 ms" in said("Answer time"))
        // the lower end of the size moved up: the small ones go
        ui.onNodeWithTag("range-0").performScrollTo().performTouchInput { swipeRight(startX = 12f, endX = width * .5f) }; until("the slow small one is gone") { "2 940 ms" !in said("Answer time") }; assertTrue("25 590 ms" in said("Answer time"))
        ui.onNodeWithTag("show-all").performScrollTo().performClick(); until("all again") { "2 940 ms" in said("Answer time") }
        repeat(3) { ui.onNodeWithTag("zoom-in").performScrollTo().performClick() }; ui.onNodeWithTag("zoom-out").performClick()
        ui.onNodeWithTag("values").performClick(); seeTag("value-list"); ui.onNodeWithText("940 ms").performClick() // every value can be reached without a finger on a dot
        see("first request after a restart"); ui.onNodeWithTag("ask-about").performScrollTo().performClick()
        until("the question of the file, filled in") { box() == "Why did the request of 2 KB in Requests take 940 ms?" }; until("back in the chat") { "MainActivity" in front() }; assertEquals(sentBefore, runs())
    }

    @Test fun v4_picturesAndPreviews() {
        open(); toPicture("hills.png")
        toPicture("way.svg")
        ui.onNode(hasContentDescription(s(R.string.picture_named, "way.svg"))).performClick(); until("the drawing in full screen") { "FileActivity" in front() }; seeTag("picture"); ui.onNodeWithTag("zoom-in").performClick(); tap("back")
        until("back") { "MainActivity" in front() }
        to("build.log"); ui.onNodeWithText("build.log").performClick(); seeTag("words"); see("compiled module 3"); tap("back"); until("back") { "MainActivity" in front() }
        ui.onNodeWithText("game.apk").performClick(); seeTag("not-shown"); see(s(R.string.file_installer)); assertEquals("no way to open an installer", 0, tags("open-with")); assertEquals(1, tags("save")); tap("back"); until("back") { "MainActivity" in front() }
        ui.onNodeWithText("report.pdf").performClick(); seeTag("open-with"); tap("back"); until("back") { "MainActivity" in front() }
        ui.onNodeWithText("not-a-picture.png").performScrollTo().performClick(); seeTag("not-shown"); tap("back"); until("back") { "MainActivity" in front() }
        ui.onNodeWithText("counter.html").performScrollTo().performClick(); until("the page in a process of its own") { "PageActivity" in front() && "app.tasmeer.multi:page" in shell("ps -A -o NAME") }
        shell("input keyevent KEYCODE_BACK"); until("back, and its process is gone") { "MainActivity" in front() && "app.tasmeer.multi:page" !in shell("ps -A -o NAME") }
    }

    @Test fun v5_progressCancelAndLimit() {
        open(); to("video.mp4"); ui.onNodeWithText("video.mp4").performClick()
        seeTag("cancel-file"); until("some of it is here") { repo.downloads.now.value.values.any { it > 100_000 } }
        ui.onNodeWithTag("cancel-file").performClick(); until("cancelled") { repo.downloads.now.value.isEmpty() }; Thread.sleep(500)
        assertEquals("nothing of it stays", emptyList<String>(), files.walk().filter { it.isFile && it.name.startsWith("video") }.map { it.name }.toList()); assertTrue("MainActivity" in front())
        ui.onNodeWithText("disk.img").performScrollTo().performClick(); Thread.sleep(1_000); assertTrue("too large: not even asked for", repo.downloads.now.value.isEmpty() && "MainActivity" in front())
        ui.onNodeWithText("video.mp4").performScrollTo().performClick(); until("all of it", 20_000) { "FileActivity" in front() }; seeTag("open-with"); tap("back")
        val asked = JSONObject(ctl("/stats")).getInt("files"); until("back") { "MainActivity" in front() }; ui.onNodeWithText("video.mp4").performClick(); until("from the cache") { "FileActivity" in front() }; assertEquals(asked, JSONObject(ctl("/stats")).getInt("files")); tap("back")
    }

    @Test fun v6_artifactsOfOneChatAndOfAll() {
        open(); tap("artifacts-chat"); see("november.tmviz.json"); see("Last month, before the clean-up"); see(s(R.string.file_missing)) // gone, and its words are still there
        assertEquals("no way back needed here", 0, tags("to-chat")); tap("back"); seeTag("messages"); assertEquals(chat, repo.open.value?.key); tap("back")
        tap("artifacts-all"); seeTag("artifacts"); ui.onNodeWithTag("artifacts").performScrollToNode(hasText("report.txt")); ui.onNodeWithTag("artifacts").performScrollToNode(hasText("Answer time and size"))
        // the raw file is read on the phone, asked about, and that leads to its chat
        ui.onNodeWithText("scatter.tmviz.json").performClick(); until("drawn") { "FileActivity" in front() }; seeTag("chart"); tap("values"); ui.onNodeWithText("940 ms").performClick(); ui.onNodeWithTag("ask-about").performScrollTo().performClick()
        until("in its chat, with the question") { repo.open.value?.key == chat && "Why did the request of 2 KB" in box() }; seeTag("message"); assertEquals(sentBefore, runs()); tap("back")
    }

    @Test fun v7_theWayBackAfterADropAndTheCacheAfterForget() {
        until("online") { repo.link.value is LinkState.Online }; tap("artifacts-all"); seeTag("artifact")
        ctl("/drop"); until("the line broke") { repo.link.value !is LinkState.Online }; until("and is back") { repo.link.value is LinkState.Online }
        ui.onNodeWithTag("artifacts").performScrollToNode(hasText("Test time")); ui.onNode(hasTestTag("to-chat") and hasContentDescription("Every kind of entry in one chat", substring = true) and androidx.compose.ui.test.hasAnySibling(hasText("Test time"))).performClick()
        until("the right chat") { repo.open.value?.key == "claude:all" }; tap("back")
    }

    /** Another app gets this one file, to read, and nothing more. */
    @Test fun v8_oneFileIsLent() {
        val f = File(files, "lent/a.txt").apply { parentFile!!.mkdirs(); writeText("x") }; val ref = FileRef("a", "a.txt", "text/plain", 1, "text")
        var sent: Intent? = null
        val watch = object : android.content.ContextWrapper(app) { override fun startActivity(i: Intent) { sent = i } }
        assertTrue(Preview.openWith(watch, ref, f)); @Suppress("DEPRECATION") val view = sent!!.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)!!
        assertEquals("content", view.data!!.scheme); assertEquals(Intent.FLAG_GRANT_READ_URI_PERMISSION, view.flags); assertEquals("text/plain", view.type)
        assertFalse(Preview.openWith(watch, ref.copy(name = "a.apk"), f))
        for (outside in listOf(File(app.noBackupFilesDir, "pc.json"), File(app.cacheDir, "x"))) try { androidx.core.content.FileProvider.getUriForFile(app, "app.tasmeer.multi.files", outside); throw AssertionError("$outside can be lent") } catch (_: IllegalArgumentException) {}
        val p = app.packageManager.getPackageInfo(app.packageName, android.content.pm.PackageManager.GET_ACTIVITIES or android.content.pm.PackageManager.GET_SERVICES or android.content.pm.PackageManager.GET_PROVIDERS)
        val open = p.activities!!.filter { it.exported && it.name.startsWith("app.tasmeer") }.map { it.name }; assertEquals(listOf(MainActivity::class.java.name), open); assertTrue(p.services.orEmpty().none { it.exported && it.name.startsWith("app.tasmeer") }); assertTrue(p.providers!!.none { it.exported })
        assertEquals(FileActivity::class.java.name, Preview.intent(app, ref, f, "", "").component!!.className)
    }

    /** Last, because the phone is not paired any more after it. */
    @Test fun z3_removedWhileItLoads() {
        open(); to("video.mp4"); ui.onNodeWithText("video.mp4").performClick(); until("on its way") { repo.downloads.now.value.values.any { it > 100_000 } }
        ctl("/remove"); see(s(R.string.pair_was_removed)); Thread.sleep(1_500); assertEquals("nothing of the chats is left", emptyList<File>(), files.walk().filter { it.isFile }.toList())
    }
}

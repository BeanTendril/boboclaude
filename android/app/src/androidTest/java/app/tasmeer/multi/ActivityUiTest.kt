package app.tasmeer.multi

import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.click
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
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import androidx.compose.ui.test.swipeUp
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.tasmeer.multi.core.AssistantItem
import app.tasmeer.multi.core.LinkState
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters

/** Steps, cards and background work against mock-host/activity.cjs, which moves on only when a test says so. Run by `node e2e.cjs`, after E2eTest paired the app (a2). */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class ActivityUiTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()
    private val repo by lazy { (ui.activity.application as App).repo } // once: `ui.activity` waits for a still screen, and a list pulled past its end is not still before the clock goes on
    private fun s(id: Int, vararg a: Any) = ui.activity.getString(id, *a)

    private fun ctl(path: String): String {
        val c = URL("http://127.0.0.1:7900$path").openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        return c.inputStream.use { String(it.readBytes()) }
    }
    private var key = "claude:live"
    private fun act(what: String, vararg more: Pair<String, String>) = ctl("/act?do=$what&key=$key" + more.joinToString("") { "&${it.first}=" + URLEncoder.encode(it.second, "UTF-8") })
    private fun answered(): List<JSONObject> = JSONObject(ctl("/stats")).getJSONArray("answered").let { a -> List(a.length()) { a.getJSONObject(it) } }
    private fun until(what: String, ms: Long = 15_000, f: () -> Boolean) = try { ui.waitUntil(ms) { f() } } catch (e: Throwable) { throw AssertionError("never: $what; link=${repo.link.value} open=${repo.open.value?.key} loaded=${repo.open.value?.loaded} live=${repo.open.value?.live}; ${e.message?.take(300)}", e) }
    private fun count(text: String) = ui.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().size
    private fun tags(tag: String) = ui.onAllNodes(hasTestTag(tag)).fetchSemanticsNodes().size
    private fun see(text: String) = until("\"$text\" on the screen") { count(text) > 0 }
    private fun seeTag(tag: String) = until("tag $tag") { tags(tag) > 0 }
    private fun tag(t: String): SemanticsNodeInteraction = ui.onNodeWithTag(t)
    private fun top(m: androidx.compose.ui.test.SemanticsMatcher) = ui.onNode(m).fetchSemanticsNode().positionInRoot.y
    private fun online() = until("a connection and the list") { repo.link.value is LinkState.Online && repo.chats.value != null }

    private fun open(title: String, chat: String, vararg first: String) {
        until("no chat is open") { repo.open.value == null }
        online(); ctl("/reset"); until("the reset has cut the line") { repo.link.value !is LinkState.Online }; online()
        key = chat; act("chats"); first.forEach { act(it) }; until("the chat is in the list") { repo.chats.value?.any { it.key == chat } == true }
        tag("chats").performScrollToNode(hasText(title)); ui.onNodeWithText(title).performClick()
        until("$title is open") { repo.open.value?.loaded == true }; seeTag("messages")
    }
    /** Older pages come only while the top is near, so it keeps going up. */
    private fun allPages() { until("every page is here", 30_000) { (repo.open.value?.more == false).also { if (!it) tag("messages").performTouchInput { swipeDown(durationMillis = 200) } } }; ui.waitForIdle() }
    private fun openLive() = open("An answer under way", "claude:live")
    private fun ask(kind: String) { openLive(); act("ask", "kind" to kind); ready() }
    /** A card takes no press in its first moment. */
    private fun ready() { seeTag("ask"); until("the buttons work") { ui.onAllNodes(hasTestTag("deny") and androidx.compose.ui.test.isEnabled()).fetchSemanticsNodes().isNotEmpty() } }

    // ---- steps ----

    @Test fun m01_aGroupFoldsAndEveryStateSaysWhatItIs() {
        open("Steps in every state", "claude:steps")
        tag("messages").performScrollToNode(hasTestTag("group"))
        tag("group").assertTextContains("7 steps", substring = true).assertTextContains("1 failed, 1 interrupted, 1 with an unknown end")
        assertEquals("folded", 0, tags("step:t:e3"))
        val was = top(hasTestTag("group")); tag("group").performClick(); ui.waitForIdle()
        assertEquals("the tapped line stays where it is", was, top(hasTestTag("group")), 1f)
        for ((id, word) in listOf("e3" to s(R.string.step_error_code, 1), "e5" to s(R.string.step_interrupted), "e6" to s(R.string.step_unknown))) {
            tag("messages").performScrollToNode(hasTestTag("step:t:$id")); tag("step:t:$id").assertTextContains(word)
        }
        tag("messages").performScrollToNode(hasTestTag("step:t:e7")); tag("step:t:e7").assertTextContains("list_events") // a tool without a word of its own
        tag("messages").performScrollToNode(hasTestTag("step:t:e3")); tag("step:t:e3").performClick(); see("uploads twice"); see(s(R.string.step_code, 1))
        tag("step:t:e3").performClick(); until("folded again") { tags("detail") == 0 }
        tag("messages").performScrollToNode(hasTestTag("group")); tag("group").performClick(); until("the group is folded") { tags("step:t:e3") == 0 }
    }

    @Test fun m02_oneTapOpensALoneStep() {
        open("Steps in every state", "claude:steps")
        tag("messages").performScrollToNode(hasTestTag("step:t:l1")); tag("step:t:l1").assertTextContains(s(R.string.step_error_code, 137)).performClick()
        see("Killed"); see("npm test")
    }

    @Test fun m03_theLiveLineSaysWhatGoesOn() {
        openLive()
        for ((kind, words) in listOf("read" to R.string.doing_read, "edit" to R.string.doing_edit, "search" to R.string.doing_search, "build" to R.string.doing_build, "test" to R.string.doing_test, "shell" to R.string.doing_shell, "other" to R.string.doing_plain)) {
            act("start", "kind" to kind, "detail" to "something/$kind"); see(s(words)); act("end"); see(s(R.string.phase_thinking))
        }
        act("ask", "kind" to "short"); see(s(R.string.doing_approval))
        fun clock() = tag("clock").fetchSemanticsNode().config[androidx.compose.ui.semantics.SemanticsProperties.Text].first().text
        val was = clock(); assertTrue(was, Regex("\\d\\d:\\d\\d").matches(was)); until("the clock goes on") { clock() != was }
    }

    @Test fun m23_whatIsLeftToDo() {
        openLive(); assertEquals("no list, no box", 0, tags("todo"))
        act("start"); act("todo", "n" to "7", "done" to "2"); seeTag("todo"); see(s(R.string.todo_count, 2, 7)); see("Send only once"); assertEquals("folded", 0, count("Read the failing test"))
        fun state(text: String, word: Int) = ui.onNode(hasText(text) and androidx.compose.ui.test.hasStateDescription(s(word))).assertExists()
        state("Send only once", R.string.todo_now); state("Run it 200 times", R.string.todo_next)
        ui.onNodeWithText(s(R.string.tasks_more, 3)).performScrollTo().performClick(); see("Read the failing test"); state("Read the failing test", R.string.todo_done); see("Close the issue")
        ctl("/offline?on=1"); until("offline") { repo.link.value !is LinkState.Online }; act("todo", "n" to "7", "done" to "3"); ctl("/offline?on=0"); online(); see(s(R.string.todo_count, 3, 7)) // also from the whole picture
        act("end"); act("finish"); see(s(R.string.todo_left)) // a stopped reply leaves its step where it was
        act("todo", "n" to "7", "done" to "7"); until("all done and nothing runs: no box") { tags("todo") == 0 }
        act("todo", "n" to "3", "done" to "0", "more" to "30"); seeTag("todo"); act("todo", "n" to "0"); until("the list is gone") { tags("todo") == 0 }
    }

    @Test fun m24_theMemoryFromEightyPercent() {
        openLive(); act("memory", "pct" to "79.9"); act("start"); seeTag("live"); ui.waitForIdle(); assertEquals("quiet below 80", 0, tags("memory"))
        act("memory", "pct" to "84.6"); see(s(R.string.memory_full, 84)); act("memory", "pct" to "12"); until("room was made") { tags("memory") == 0 }
    }

    @Test fun m04_aStepIsThereOnceFromBeginningToEnd() {
        openLive(); act("start", "id" to "one", "detail" to "docs/one.md"); seeTag("step:t:one"); tag("step:t:one").assertTextContains(s(R.string.step_running))
        act("leave"); until("it left the live picture") { repo.open.value?.live?.steps?.isEmpty() == true }; ui.waitForIdle()
        assertEquals("not gone in between", 1, tags("step:t:one"))
        act("end", "state" to "error", "code" to "2"); until("its end came") { ui.onAllNodes(hasTestTag("step:t:one") and hasText(s(R.string.step_error_code, 2))).fetchSemanticsNodes().size == 1 }
        // a second one makes a group; the opened detail of the first one stays
        tag("step:t:one").performClick(); seeTag("detail"); act("start", "id" to "two"); seeTag("group"); assertEquals(1, tags("detail")); assertEquals(1, tags("step:t:two"))
    }

    // ---- cards ----

    @Test fun m05_allow() {
        ask("short"); see("npm test"); tag("allow").assertIsEnabled().performClick()
        until("the PC has it") { answered().size == 1 }; assertEquals("allow", answered()[0].getString("decision")); assertTrue(answered()[0].getBoolean("ok"))
        until("the card is gone") { tags("ask") == 0 }; assertEquals("no line about one's own answer", 0, tags("closed"))
    }

    @Test fun m06_aLongCommandIsReadToItsEndFirst() {
        ask("long"); tag("allow").assertIsNotEnabled(); see(s(R.string.permission_read_on)); tag("deny").assertIsEnabled()
        ui.onNode(hasText("rm -rf build/old", substring = true) and hasText("line 1 of a command", substring = true), useUnmergedTree = true).assertExists() // the whole of it is there
        tag("what").assertIsDisplayed(); repeat(12) { tag("what").performTouchInput { swipeUp(durationMillis = 120) } }
        until("allowed after reading") { ui.onAllNodes(hasTestTag("allow") and androidx.compose.ui.test.isEnabled()).fetchSemanticsNodes().isNotEmpty() }
        tag("allow").performClick(); until("the PC has it") { answered().size == 1 }
    }

    @Test fun m07_whatIsNotWholeCannotBeAllowedAndANoHasItsReason() {
        ask("cut"); tag("allow").assertIsNotEnabled(); see(s(R.string.permission_cut))
        tag("why").performTextInput("Not that folder"); tag("deny").performScrollTo().performClick()
        until("the PC has it") { answered().size == 1 }; assertEquals("deny", answered()[0].getString("decision")); assertEquals("Not that folder", answered()[0].getString("message"))
        act("ask", "kind" to "missing"); see(s(R.string.permission_missing, 1234)); tag("allow").assertIsNotEnabled()
        act("ask", "kind" to "edit"); see("C:/Windows/System32/drivers/etc/hosts"); see(s(R.string.permission_outside)); see("127.0.0.1 localhost shop.test"); see("replace_all"); see(s(R.string.permission_changes))
        act("ask", "kind" to "write"); see(s(R.string.permission_replaces)); see("the old notes")
        act("ask", "kind" to "old"); see(s(R.string.permission_old)); act("ask", "kind" to "site"); see("wants to use example.com"); assertEquals("a sentence is never cut", 0, count(s(R.string.permission_old))); until("a short one is whole") { ui.onAllNodes(hasTestTag("allow") and androidx.compose.ui.test.isEnabled()).fetchSemanticsNodes().isNotEmpty() }
    }

    @Test fun m08_questions() {
        ask("question"); tag("allow").assertIsNotEnabled()
        ui.onNodeWithText("vitest").performScrollTo().performClick().assertIsSelected()
        tag("allow").assertIsNotEnabled()
        ui.onNodeWithText("src").performScrollTo().performClick().assertIsOn(); ui.onNodeWithText("docs").performScrollTo().performClick(); ui.onNodeWithText("test").assertIsOff()
        tag("own:1").performScrollTo().performTextInput("and tools"); tag("own:0").performScrollTo().performTextInput("the one we have")
        ui.activityRule.scenario.recreate(); ready() // a turned phone loses nothing
        tag("allow").performScrollTo().assertIsEnabled().performClick(); until("the PC has it") { answered().size == 1 }
        assertEquals("""{"Which runner should stay?":"the one we have","Which folders?":["src","docs","and tools"]}""", answered()[0].getJSONObject("answers").toString())
        until("it is in the history, once") { count("Which folders?") == 1 && count("src, docs, and tools") == 1 }
    }

    @Test fun m09_plan() {
        ask("plan"); assertEquals("the open one of the history is this card", 1, count("Run it 200 times"))
        tag("why").performScrollTo().performTextInput("Only 20 times"); tag("deny").performScrollTo().performClick()
        until("the PC has it") { answered().size == 1 }; assertEquals("Only 20 times", answered()[0].getString("message")); see(s(R.string.plan_rejected))
        act("ask", "kind" to "plan"); ready(); tag("allow").performScrollTo().performClick(); see(s(R.string.plan_approved)); assertEquals(2, answered().size)
    }

    @Test fun m10_answeredOnThePc() {
        ask("short"); act("pc-answers"); until("the card is gone") { tags("ask") == 0 }; see(s(R.string.closed_elsewhere, "Bash")); assertEquals(0, answered().size)
        act("words", "text" to "I go on."); act("finish"); see("I go on.")
        assertTrue("it stays where it happened", top(hasTestTag("closed")) < top(hasText("I go on.")))
        act("ask", "kind" to "short"); seeTag("ask"); act("run-over"); see(s(R.string.closed_over, "Bash"))
    }

    @Test fun m11_aDoubleTapAnswersOnce() {
        ask("short"); ctl("/next?do=late-answer")
        val at = tag("allow").fetchSemanticsNode().boundsInRoot.center
        ui.onRoot0().performTouchInput { click(at); advanceEventTime(40); click(at) }
        see(s(R.string.answer_going)); until("the PC has it") { answered().isNotEmpty() }; Thread.sleep(1_000); assertEquals(1, answered().size); assertEquals(0, tags("closed"))
    }

    @Test fun m12_anAnswerThatDidNotGetThroughCanBeGivenAgain() {
        ask("short"); ctl("/next?do=drop-answer"); tag("allow").performClick(); see(s(R.string.answer_lost)); online(); assertEquals(0, answered().size)
        until("the card is still there") { tags("allow") == 1 }; tag("allow").performClick(); until("now it is there") { answered().size == 1 }
        until("closed") { tags("ask") == 0 }
        // the PC took it, and only its word about that was lost
        act("ask", "kind" to "short"); ready(); ctl("/next?do=lose-answer"); tag("allow").performClick(); until("it was cut") { repo.link.value !is LinkState.Online }; online()
        until("closed after the reconnect") { tags("ask") == 0 }; assertEquals(2, answered().size); assertEquals("nobody claims the PC did it", 0, count(s(R.string.closed_elsewhere, "Bash")))
    }

    // ---- background, switch ----

    @Test fun m13_backgroundWorkAndTheReplyAfterIt() {
        openLive(); act("task"); see("npm run watch"); see(s(R.string.task_running, "").trim()); act("task", "id" to "b2", "title" to "npm run lint", "state" to "error"); see("npm run lint"); see(s(R.string.task_error, "").trim())
        ctl("/offline?on=1"); until("offline") { repo.link.value !is LinkState.Online }; act("task-reply"); ctl("/offline?on=0"); online()
        see("all files are built"); see(s(R.string.task_ok, "").trim()); assertEquals(1, repo.open.value!!.items.count { it is AssistantItem && it.id == "m:late" }); assertEquals(1, count("all files are built"))
        for (i in 1..4) act("task", "id" to "c$i", "title" to "job $i", "state" to "stopped"); see(s(R.string.tasks_more, 3)); ui.onNodeWithText(s(R.string.tasks_more, 3)).performClick(); see("job 1")
    }

    @Test fun m14_theAccountSwitch() {
        open("Steps in every state", "claude:steps")
        for (id in listOf(R.string.switch_resent, R.string.switch_carried, R.string.switch_waiting, R.string.switch_not)) tag("messages").performScrollToNode(hasText(s(id)))
        val lines = ui.onAllNodes(hasTestTag("switch")); lines.onFirst().assertTextContains(s(R.string.switch_line, "work@example.com", "main@example.com")).assertTextContains(s(R.string.switch_why, s(R.string.switch_limit)))
    }

    // ---- a long chat ----

    @Test fun m15_whatIsReadStaysWhileTheAnswerComesIn() {
        open("Hundreds of steps", "claude:many")
        allPages(); val mark = hasText("Round 7 is done."); tag("messages").performScrollToNode(mark); ui.waitForIdle(); val was = top(mark)
        act("stream", "n" to "30"); var most = 0f
        until("it began") { repo.open.value?.live != null }
        until("it ended", 40_000) { most = maxOf(most, kotlin.math.abs(top(mark) - was)); repo.open.value?.live == null }; ui.waitForIdle()
        assertEquals("moved by $most px at the most", 0f, maxOf(most, kotlin.math.abs(top(mark) - was)), 1f)
    }

    @Test fun m16_aBlockThatStillGrowsDoesNotMoveItsReader() {
        openLive(); val lines = (1..80).map { "line $it of a long listing" }
        act("words", "text" to "Start here.\n\n```\n" + lines.take(60).joinToString("\n")); see("line 60 of")
        repeat(2) { tag("messages").performTouchInput { swipeDown(startY = height * 0.4f, endY = height * 0.7f, durationMillis = 400) } }; ui.waitForIdle()
        fun at() = ui.onNode(hasText("line 60 of", substring = true)).fetchSemanticsNode().boundsInRoot.top.let { _ -> ui.onNode(hasText("line 60 of", substring = true)).fetchSemanticsNode().positionInRoot.y }
        val was = at()
        for (n in listOf(61, 65, 80)) { act("words", "text" to "Start here.\n\n```\n" + lines.take(n).joinToString("\n")); see("line $n of"); ui.waitForIdle(); assertEquals("with $n lines", was, at(), 1f) }
        act("finish"); until("finished") { repo.open.value?.live == null }; ui.waitForIdle(); assertEquals("and when it became an entry", was, at(), 1f)
    }

    @Test fun m17_atTheEndTheNewestWordsStayInSight() {
        open("Hundreds of steps", "claude:many"); act("stream", "n" to "12"); until("it began") { repo.open.value?.live != null }
        until("it ended", 30_000) { repo.open.value?.live == null }; ui.waitForIdle(); ui.onNodeWithText("Word 11 of a line", substring = true).assertIsDisplayed()
    }

    @Test fun m18_aGroupOfHundredsOpensWhereItIs() {
        open("Hundreds of steps", "claude:many")
        allPages() // until the chat fills the screen, whatever opens first uses up the blank above it
        tag("messages").performScrollToIndex(0); ui.waitForIdle()
        val all = ui.onAllNodes(hasTestTag("group")); val i = all.fetchSemanticsNodes().let { l -> l.indexOf(l.maxBy { it.positionInRoot.y }) }; val was = all[i].fetchSemanticsNode().positionInRoot.y
        all[i].performClick(); until("open") { ui.onAllNodes(hasText("src/part14/file0.js")).fetchSemanticsNodes().isNotEmpty() }; ui.waitForIdle()
        assertTrue("the header stays at $was: ${all.fetchSemanticsNodes().map { it.positionInRoot.y }}", all.fetchSemanticsNodes().any { kotlin.math.abs(it.positionInRoot.y - was) <= 1f })
    }

    /** A page that comes between two pictures of the screen must not be the last one (Dec 27, 2026). */
    @Test fun m19_olderPagesFillTheScreenAlsoWhenTheyComeAtOnce() {
        repeat(3) { n -> if (n > 0) ui.onNodeWithContentDescription("Back").performClick(); open("Hundreds of steps", "claude:many", "quick"); until("round $n: the screen is full; before=${repo.open.value?.before}") { count("Loading older") == 0 } }
    }

    /** Held sideways only the buttons fit on the screen: the command above them was never in sight (seen in a picture, Dec 27, 2026). */
    @Test fun m20_sidewaysTheCommandHasToComeIntoSightFirst() {
        try {
            ui.activity.requestedOrientation = android.content.pm.ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
            until("it lies on its side") { ui.activity.resources.configuration.run { screenWidthDp > screenHeightDp } }
            openLive(); act("task"); act("task", "id" to "b2"); act("ask", "kind" to "short"); ready(); ui.waitForIdle(); tag("allow").assertIsNotEnabled()
            fun can() = ui.onAllNodes(hasTestTag("allow") and androidx.compose.ui.test.isEnabled()).fetchSemanticsNodes().isNotEmpty()
            until("allowed once it was in sight") { can().also { if (!it) tag("messages").performTouchInput { swipeDown(startY = height * 0.3f, endY = height * 0.6f, durationMillis = 400) } } }
            assertTrue("the command is on the screen", count("npm test") > 0); assertEquals(0, answered().size)
            tag("allow").performScrollTo().performClick(); until("the PC has it") { answered().size == 1 }
        } finally { ui.activity.requestedOrientation = android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED }
    }

    @Test fun m21_aTapInTheFirstMomentAllowsNothing() {
        openLive(); act("ask", "kind" to "short"); seeTag("allow")
        tag("allow").assertIsNotEnabled().performClick(); tag("deny").assertIsNotEnabled().performClick()
        ready(); Thread.sleep(300); assertEquals(0, answered().size)
        tag("allow").assertIsEnabled().performClick(); until("the PC has it") { answered().size == 1 }
    }

    @Test fun m22_aLongCommandOnTheFullScreen() {
        ask("long"); tag("big").performScrollTo().performClick(); seeTag("whole"); assertEquals("not read yet", 0, ui.onAllNodes(hasTestTag("allow") and androidx.compose.ui.test.isEnabled()).fetchSemanticsNodes().size)
        // not by a fling: at the end its glow runs on the test's clock and the test never comes to rest
        tag("whole").performSemanticsAction(androidx.compose.ui.semantics.SemanticsActions.ScrollBy) { it(0f, 100_000f) }; ui.waitForIdle(); ui.onNodeWithContentDescription(s(R.string.close)).performClick()
        until("closed") { tags("whole") == 0 }; tag("allow").performScrollTo().assertIsEnabled()
    }

    private fun androidx.compose.ui.test.junit4.ComposeTestRule.onRoot0() = onNode(androidx.compose.ui.test.isRoot())
}

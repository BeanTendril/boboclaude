package app.tasmeer.multi

import android.net.Uri
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.tasmeer.multi.core.AssistantItem
import app.tasmeer.multi.core.LinkState
import app.tasmeer.multi.core.UserItem
import app.tasmeer.multi.data.Vault
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONArray
import org.json.JSONObject
import kotlinx.coroutines.launch
import app.tasmeer.multi.data.Repo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters

/**
 * The whole way against the mock host (android/mock-host), through the screens. Run by `node e2e.cjs`, which starts the mock host,
 * empties the app before the first test, and kills the app between k1 and k2. The order counts: a pairs, z is removed.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class E2eTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()
    private val app get() = ui.activity.application as App
    private val repo get() = app.repo
    private fun s(id: Int, vararg a: Any) = ui.activity.getString(id, *a)

    private fun ctl(path: String): String {
        val c = URL("http://127.0.0.1:7900$path").openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        return c.inputStream.use { String(it.readBytes()) }
    }
    private fun runs(): List<String> = JSONObject(ctl("/stats")).getJSONArray("runs").let { a -> List(a.length()) { a.getJSONObject(it).getString("text") } }
    private fun until(what: String, ms: Long = 15_000, f: () -> Boolean) = try { ui.waitUntil(ms) { f() } } catch (e: Throwable) { throw AssertionError("never: $what; link=${repo.link.value} open=${repo.open.value?.key} outbox=${repo.outbox.value.map { it.state }}", e) }
    private fun see(text: String, ms: Long = 15_000) = until("\"$text\" on the screen", ms) { ui.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty() }
    private fun tag(t: String): SemanticsNodeInteraction = ui.onNodeWithTag(t)
    private fun seeTag(t: String) = until("tag $t") { ui.onAllNodes(hasTestTag(t)).fetchSemanticsNodes().isNotEmpty() }
    private fun online() = until("a connection and the list") { repo.link.value is LinkState.Online && repo.chats.value != null }
    private fun mine(text: String) = repo.open.value?.items.orEmpty().filterIsInstance<UserItem>().count { it.text == text }
    private fun answers() = repo.open.value?.items.orEmpty().count { it is AssistantItem }

    private fun open(title: String) {
        seeTag("chats")
        tag("chats").performScrollToNode(hasText(title))
        ui.onNodeWithText(title).performClick()
        until("$title is open") { repo.open.value?.loaded == true }
        seeTag("message")
    }
    private fun send(text: String) { tag("message").performTextInput(text); tag("send").performClick() }
    private fun finished(key: String = "") = until("the answer is finished", 30_000) { repo.open.value?.let { it.live == null && it.key.startsWith(key) && answers() > 0 } == true && repo.outbox.value.isEmpty() }

    /** Every test but the pairing starts with a fresh mock and the list. */
    private fun fresh() {
        repo.outbox.value.forEach { repo.drop(it.clientId) }
        repo.typed("claude:empty", "") // what an earlier test left in the box
        until("no chat is open") { repo.open.value == null }
        online(); ctl("/reset") // it cuts the line: wait for that too, or the test begins on a line that is gone
        until("the reset has cut the line") { repo.link.value !is LinkState.Online }; online()
        until("the list as new") { repo.chats.value?.any { it.key == "claude:empty" } == true && repo.link.value is LinkState.Online }
    }

    @Before fun ready() { ui.waitForIdle() }

    @Test fun a1_wrongCodeAndBadAddress() {
        tag("address").performTextReplacement("http://pc.example.com"); tag("code").performTextReplacement("ABCD-EFGH"); tag("pair-go").performScrollTo().performClick()
        see(s(R.string.pair_bad_address))
        tag("address").performTextReplacement("http://127.0.0.1:7899"); tag("pair-go").performScrollTo().performClick()
        see(s(R.string.pair_wrong))
    }

    @Test fun a2_pairCompareConfirm() {
        val code = JSONObject(ctl("/pair")).getString("code")
        tag("address").performTextReplacement("http://127.0.0.1:7899"); tag("code").performTextReplacement(code.lowercase()); tag("pair-go").performScrollTo().performClick()
        seeTag("digits")
        val onPc = JSONArray(ctl("/pending")).getJSONObject(0).getString("check")
        ui.onNodeWithText(onPc).assertIsDisplayed()
        until("waits for the confirmation") { repo.link.value == LinkState.Unconfirmed }
        assertEquals(null, repo.chats.value)
        ctl("/confirm"); online()
        see("Every kind of entry in one chat")
        val pc = repo.pc.value!!
        val key = Vault().open(pc.box)!!
        assertEquals(43, key.length)
        app.dataDir.walk().filter { it.isFile }.forEach { assertFalse("the key is readable in ${it.name}", String(it.readBytes(), Charsets.ISO_8859_1).contains(key)) }
        assertTrue(File(app.noBackupFilesDir, "pc.json").isFile)
        assertEquals("the app never sends an Origin", 0, JSONObject(ctl("/stats")).getInt("refusedOrigin"))
    }

    @Test fun b1_searchFindsWordsInsideChats() {
        fresh()
        tag("search").performTextInput("flaky")
        until("the search is answered") { repo.found.value?.map { it.key }?.toSet() == setOf("claude:all", "claude:md") }
        see("Release notes with a table and code")
        tag("search").performTextReplacement("zzz"); see(s(R.string.search_none))
        tag("search").performTextReplacement("")
        tag("chats").performScrollToNode(hasText("Older chat 24")) // comes page by page
    }

    @Test fun b2_everyKindOfEntry() {
        fresh(); open("Every kind of entry in one chat")
        for (text in listOf("Fix the flaky upload test", ui.activity.resources.getQuantityString(R.plurals.steps, 2, 2), s(R.string.plan), "Which runner should stay?", "node:test", s(R.string.from_chat, "Lint the repo"), s(R.string.switch_line, "work@example.com", "main@example.com"), s(R.string.switch_preferred),
            "200 times in a row", "report.txt", s(R.string.file_missing), "Test time", "Summary of the chat", "The network of the PC", s(R.string.unknown_item), s(R.string.background_work)))
            tag("messages").performScrollToNode(hasText(text, substring = true))
    }

    @Test fun b3_olderMessagesOnTheWayUp() {
        fresh(); open("Three failing tests, one helper each")
        assertEquals(40, repo.open.value!!.items.size)
        until("all of them are here", 40_000) { tag("messages").performTouchInput { swipeDown(durationMillis = 60) }; repo.open.value!!.items.size == 130 }
        assertEquals(130, repo.open.value!!.items.map { it.id }.toSet().size)
        tag("messages").performScrollToNode(hasText("Question 1"))
    }

    @Test fun c1_sendAndStream() {
        fresh(); open("A quiet chat"); send("Say hello")
        until("a part of the answer") { repo.open.value?.live?.text.orEmpty().let { it.isNotEmpty() && "word by word" !in it } }
        see("Here is the answer to")
        finished()
        assertEquals(listOf("Say hello"), runs()); assertEquals(1, mine("Say hello")); assertEquals(1, answers())
        see("console.log")
    }

    @Test fun c2_dropWhileItStreams() {
        fresh(); open("A quiet chat"); ctl("/next?do=slow"); send("Slowly")
        until("a part of the answer") { repo.open.value?.live?.text.orEmpty().isNotEmpty() }
        ctl("/drop"); until("the line broke") { repo.link.value !is LinkState.Online }; online(); finished()
        assertEquals(listOf("Slowly"), runs()); assertEquals(1, mine("Slowly")); assertEquals(1, answers())
    }

    @Test fun c3_lostAnswer() {
        fresh(); open("A quiet chat"); ctl("/next?do=lose"); send("Only once")
        until("it was sent and nobody knows") { repo.outbox.value.singleOrNull()?.tried == true && repo.link.value !is LinkState.Online }
        finished()
        assertEquals(listOf("Only once"), runs()); assertEquals(1, mine("Only once"))
        assertEquals(1, ui.onAllNodesWithText("Only once").fetchSemanticsNodes().size)
    }

    @Test fun c4_offlineThenBack() {
        fresh(); open("A quiet chat"); ctl("/offline?on=1"); until("offline") { repo.link.value is LinkState.Waiting }
        send("Later"); see(s(R.string.sending_later)); see(s(R.string.link_waiting))
        assertTrue(runs().isEmpty())
        ctl("/offline?on=0"); finished()
        assertEquals(listOf("Later"), runs())
    }

    @Test fun d1_uncertainAsks() {
        fresh(); open("A quiet chat"); ctl("/next?do=uncertain"); send("Maybe")
        see(s(R.string.uncertain_title)); assertTrue(runs().isEmpty())
        tag("again").performClick(); finished()
        assertEquals(listOf("Maybe"), runs())
    }

    @Test fun d2_refusedKeepsTheText() {
        fresh(); open("A quiet chat"); ctl("/next?do=refuse"); send("Not now")
        see("The account is not signed in")
        ui.onNodeWithText(s(R.string.take_back)).performClick()
        until("the text is back in the box") { ui.onAllNodes(hasSetTextAction() and hasText("Not now")).fetchSemanticsNodes().isNotEmpty() }
        assertTrue(repo.outbox.value.isEmpty()); assertTrue(runs().isEmpty())
        tag("message").performTextReplacement("")
    }

    @Test fun d3_refusedThenAgain() {
        fresh(); open("A quiet chat"); ctl("/next?do=refuse"); send("Now then")
        see("The account is not signed in"); tag("again").performClick(); finished()
        assertEquals(listOf("Now then"), runs())
    }

    @Test fun e1_queueTakeBackAndStop() {
        fresh(); open("A quiet chat"); ctl("/next?do=slow"); send("First")
        until("it runs") { repo.open.value?.live != null }
        send("Second"); see(s(R.string.queue_title))
        ui.onNodeWithText(s(R.string.take_back)).performClick()
        until("taken back") { repo.open.value?.queue?.isEmpty() == true && repo.drafts.value["claude:empty"]?.text == "Second" }
        tag("stop").performClick()
        until("stopped") { repo.open.value?.live == null }
        assertEquals(listOf("First"), runs())
        tag("message").performTextReplacement("")
    }

    @Test fun e1_sentIntoTheRunningReply() {
        fresh(); open("A quiet chat"); ctl("/next?do=slow"); send("First")
        until("it runs") { repo.open.value?.live != null }
        ctl("/next?do=steer"); send("Into it"); until("it has left") { repo.outbox.value.isEmpty() }; ui.waitForIdle()
        assertTrue("still running", repo.open.value?.live != null); assertEquals(0, mine("Into it"))
        ui.onNodeWithText("Into it").assertExists() // not read yet, and still to be seen
        ui.onNodeWithText(s(R.string.take_back)).assertExists() // the PC says at once that it waits
        until("the end", 40_000) { repo.open.value?.live == null && mine("Into it") == 1 }; ui.waitForIdle()
        ui.onNodeWithText("Into it").assertExists() // once: two would throw
    }

    @Test fun e2_allowFromThePhone() {
        fresh(); open("Clean up the build folder"); see("rm -r build/old")
        until("the card takes a press") { ui.onAllNodes(hasTestTag("allow") and androidx.compose.ui.test.isEnabled()).fetchSemanticsNodes().isNotEmpty() }
        tag("allow").performClick(); see("Allowed from the phone")
    }

    @Test fun e3_accountAndModel() {
        fresh(); open("A quiet chat"); tag("who").performClick()
        ui.onNodeWithText("Haiku 5.5").performScrollTo().performClick()
        until("the model changed") { repo.open.value?.chat?.model == "haiku" }
        ui.onNodeWithText("work@example.com").performScrollTo().performClick()
        until("the account changed") { repo.open.value?.chat?.accountId == "acc-work" }
        ui.onNodeWithContentDescription(s(R.string.close)).performClick() // not only Back: a hidden keyboard may swallow that
        until("the sheet is gone") { ui.onAllNodesWithContentDescription(s(R.string.close)).fetchSemanticsNodes().isEmpty() }
    }

    @Test fun e4_anotherAccountIsLocked() {
        fresh(); open("A quiet chat"); val was = repo.open.value!!.chat!!.accountId; val said = java.util.Collections.synchronizedList(ArrayList<String>())
        val job = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Default).launch { repo.said.collect { said += it } }
        ctl("/next?do=locked"); tag("who").performClick(); ui.onNodeWithText("work@example.com").performScrollTo().performClick()
        until("the PC's sentence") { said.singleOrNull()?.contains("main@example.com") == true }; job.cancel()
        assertEquals(was, repo.open.value?.chat?.accountId)
    }

    @Test fun f2_newChatOnALockedAccount() {
        fresh(); ctl("/next?do=locked"); tag("new-chat").performClick()
        ui.onNodeWithText("maps").performClick(); send("On the wrong account"); see("main@example.com runs Claude")
        assertEquals("On the wrong account", repo.outbox.value.single().text); assertEquals(emptyList<String>(), runs())
        ui.onNodeWithText(s(R.string.take_back)).performClick()
        until("the text is back") { repo.outbox.value.isEmpty() && repo.drafts.value[Repo.NEW]?.text == "On the wrong account" }
        seeTag("folders"); tag("message").assertTextContains("On the wrong account") // and the person is where that text is
        repo.typed(Repo.NEW, "")
    }

    @Test fun d4_wordsOfAFileMessageAreRefused() {
        fresh(); open("A quiet chat"); ctl("/next?do=words"); send("Attached file"); see("Write it in your own words")
        ui.onNodeWithText(s(R.string.take_back)).performClick()
        until("the text is back in the box") { repo.outbox.value.isEmpty() && repo.drafts.value["claude:empty"]?.text == "Attached file" }
        assertEquals(emptyList<String>(), runs()); tag("message").performTextReplacement("")
    }

    @Test fun f1_newChatLosesItsAnswer() {
        fresh(); ctl("/next?do=lose"); tag("new-chat").performClick(); ui.onNodeWithText("maps").performClick(); send("A new thing")
        finished("claude:")
        assertEquals(listOf("A new thing"), runs()); assertEquals("maps", repo.open.value?.chat?.folder); assertEquals(1, mine("A new thing"))
    }

    @Test fun f3_newChatThatDidArrive() {
        fresh(); ctl("/next?do=uncertain"); tag("new-chat").performClick(); ui.onNodeWithText("maps").performClick(); send("Did it?")
        see(s(R.string.uncertain_title)); ui.onNodeWithText(s(R.string.uncertain_there)).performClick()
        seeTag("chats") // it is in the list, if anywhere
    }

    @Test fun g1_attachments() {
        fresh(); open("A quiet chat")
        val f = File(app.cacheDir, "picked.bin").apply { writeBytes(ByteArray(300_000) { it.toByte() }) }
        repo.attach("claude:empty", listOf(Uri.fromFile(f)))
        until("it is copied") { repo.drafts.value["claude:empty"]?.files?.size == 1 }
        f.delete(); send("Look at this"); finished()
        val up = JSONObject(ctl("/stats")).getJSONArray("uploads")
        assertEquals(1, up.length()); assertEquals(300_000, up.getJSONObject(0).getInt("bytes"))
        assertEquals(0, File(app.noBackupFilesDir, "out").list().orEmpty().size)
    }

    @Test fun k1_sendThenTheAppIsKilled() {
        fresh(); open("A quiet chat"); ctl("/next?do=lose-long"); send("Through a killed app")
        until("the PC has it, the phone does not know") { runs().size == 1 && repo.outbox.value.singleOrNull()?.tried == true }
    }

    @Test fun k2_afterTheKill() {
        assertEquals("Through a killed app", repo.outbox.value.single().text)
        ctl("/offline?on=0"); online(); until("it is settled") { repo.outbox.value.isEmpty() }
        assertEquals(1, runs().size)
        open("A quiet chat"); finished(); assertEquals(1, mine("Through a killed app"))
    }

    /** The line is dead but nobody said so, as after a long sleep: coming back to the app finds out within seconds. */
    @Test fun g2_backToTheAppOnADeadLine() {
        fresh(); ctl("/deaf?on=1")
        ui.activityRule.scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED)
        ui.activityRule.scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED)
        until("the dead line is given up", 9_000) { repo.link.value !is LinkState.Online }
        ctl("/deaf?on=0"); online()
    }

    @Test fun z1_removedOnThePc() {
        fresh(); open("A quiet chat"); tag("message").performTextInput("draft"); ctl("/remove")
        see(s(R.string.pair_was_removed))
        assertEquals("", repo.pc.value?.box); assertEquals(null, repo.chats.value); assertEquals(null, repo.open.value)
        assertFalse(File(app.noBackupFilesDir, "pc.json").readText().contains("\"device\":\"a"))
    }

    @Test fun z2_forgetThisPc() {
        repo.outbox.value.forEach { repo.drop(it.clientId) }
        a2_pairCompareConfirm()
        ctl("/offline?on=1"); repo.send("claude:empty", "never sent", emptyList()); until("kept") { repo.outbox.value.size == 1 }
        ctl("/offline?on=0"); ctl("/next?do=refuse"); online(); until("refused") { repo.outbox.value.singleOrNull()?.reason?.isNotEmpty() == true }
        tag("settings").performClick(); tag("forget").performScrollTo().performClick(); seeTag("confirm"); tag("confirm").performClick()
        until("nothing is left") { repo.pc.value == null && repo.link.value == LinkState.Off }
        see(s(R.string.pair_intro))
        Thread.sleep(1_500) // the PC closes the socket of a removed phone as well: that must not bring anything back
        assertEquals(null, repo.pc.value); assertEquals(null, repo.unpaired.value); assertTrue(repo.outbox.value.isEmpty())
        for (f in listOf("pc.json", "outbox.json", "drafts.json")) assertFalse(f, File(app.noBackupFilesDir, f).exists())
        assertEquals("the PC let go of the phone too", 0, JSONObject(ctl("/stats")).getInt("devices"))
    }
}

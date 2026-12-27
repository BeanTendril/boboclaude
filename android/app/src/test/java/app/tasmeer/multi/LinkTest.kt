package app.tasmeer.multi

import app.tasmeer.multi.core.*
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class LinkTest {
    private class Line(val signals: Channel<Signal>, val at: Long) : Socket {
        val sent = ArrayList<String>(); var closed = false
        override fun send(text: String) = sent.add(text)
        override fun close() { closed = true }
        fun say(text: String) { signals.trySend(Signal.Text(text)) }
        fun drop(code: Int = 0) { signals.trySend(Signal.Closed(code)) }
        fun ready() { say("""{"t":"hello","nonce":"n","api":1}"""); say("""{"t":"ready","epoch":"e1","host":"PC"}""") }
    }
    private inner class Rig(scope: TestScope, onReady: suspend CoroutineScope.() -> Unit = {}) {
        val lines = ArrayList<Line>()
        val events = ArrayList<String>()
        var readies = 0
        val link = Link({ s -> Line(s, scope.currentTime).also { lines += it } }, "dev", { "sig-$it" }, "1.0.0", { 0 }, { 0.0 },
            { readies++; onReady() }, { ch, d -> events += "$ch $d" })
        val last get() = lines.last()
        val state get() = link.state.value
        init { scope.backgroundScope.launch { link.run() }; scope.runCurrent() }
    }

    @Test fun `hello, proof, ready, events`() = runTest {
        val r = Rig(this)
        r.last.say("""{"t":"hello","nonce":"abc","api":1}"""); runCurrent()
        assertEquals("""{"t":"auth","device":"dev","sig":"sig-abc","app":"1.0.0"}""", r.last.sent.single())
        r.last.say("""{"t":"ready","epoch":"e","host":"PC"}"""); r.last.say("not json"); r.last.say("""{"t":"ev","ch":"chats","d":{"removed":[]}}"""); runCurrent()
        assertEquals(LinkState.Online("e", "PC"), r.state)
        assertEquals(listOf("""chats {"removed":[]}"""), r.events)
        assertEquals(1, r.readies)
    }

    @Test fun `tries again after 1, 2, 4, 8, 16, 30, 30 seconds, and from 1 again after a good connection`() = runTest {
        val r = Rig(this)
        val waits = List(7) {
            val dropped = currentTime; val n = r.lines.size
            r.last.drop(); runCurrent()
            while (r.lines.size == n) { advanceTimeBy(500); runCurrent() }
            r.last.at - dropped
        }
        assertEquals(listOf(1L, 2, 4, 8, 16, 30, 30).map { it * 1000 }, waits)
        r.last.ready(); runCurrent(); r.last.drop(); runCurrent()
        val before = r.lines.size
        advanceTimeBy(999); runCurrent(); assertEquals(before, r.lines.size)
        advanceTimeBy(2); runCurrent(); assertEquals(before + 1, r.lines.size)
        assertTrue(r.lines.dropLast(1).all { it.closed })
    }

    @Test fun `at once when the network returns`() = runTest {
        val r = Rig(this)
        repeat(6) { r.last.drop(); advanceTimeBy(31_000); runCurrent() }
        r.last.drop(); runCurrent()
        val n = r.lines.size
        r.link.networkReturned(); runCurrent()
        assertEquals(n + 1, r.lines.size)
    }

    @Test fun `too many tries waits a minute, whatever the network does`() = runTest {
        val r = Rig(this)
        r.last.drop(4429); runCurrent()
        r.link.networkReturned(); advanceTimeBy(59_000); runCurrent()
        assertEquals(1, r.lines.size)
        assertEquals(LinkState.Waiting(Problem.Line, true), r.state)
        advanceTimeBy(1_001); runCurrent()
        assertEquals(2, r.lines.size)
    }

    @Test fun `a key that is no good and a removed phone end it`() = runTest {
        for ((code, why) in listOf(4401 to LinkState.Why.Key, 4403 to LinkState.Why.Removed)) {
            val r = Rig(this)
            r.last.ready(); r.last.drop(code); runCurrent()
            assertEquals(LinkState.Refused(why), r.state)
            r.link.networkReturned(); advanceTimeBy(600_000); runCurrent()
            assertEquals(1, r.lines.size)
        }
    }

    @Test fun `waits for the confirmation on the PC, also through a lost line`() = runTest {
        val r = Rig(this)
        r.last.drop(4425); runCurrent()
        assertEquals(LinkState.Unconfirmed, r.state)
        advanceTimeBy(3_001); runCurrent(); r.last.drop(); runCurrent()
        assertEquals(LinkState.Unconfirmed, r.state)
        advanceTimeBy(3_001); runCurrent(); r.last.ready(); runCurrent()
        assertTrue(r.state is LinkState.Online)
    }

    @Test fun `another version of the PC is said, not retried`() = runTest {
        val r = Rig(this)
        r.last.say("""{"t":"hello","nonce":"n","api":2}"""); runCurrent()
        assertEquals(LinkState.Refused(LinkState.Why.Version), r.state)
        assertTrue(r.last.sent.isEmpty())
    }

    @Test fun `two missed pings end the connection, an answered one keeps it`() = runTest {
        val r = Rig(this)
        r.last.ready(); runCurrent()
        repeat(4) { advanceTimeBy(25_001); runCurrent(); r.last.say("""{"t":"pong","at":0}"""); runCurrent() }
        assertEquals(1, r.lines.size)
        advanceTimeBy(25_000 * 3 + 1_500); runCurrent()
        assertEquals(2, r.lines.size)
        assertEquals(6, r.lines[0].sent.count { "ping" in it })
    }

    @Test fun `a new network checks the old socket within seconds`() = runTest {
        val r = Rig(this)
        r.last.ready(); runCurrent()
        r.link.networkReturned(); runCurrent(); r.last.say("""{"t":"pong","at":0}"""); advanceTimeBy(6_000); runCurrent()
        assertEquals(1, r.lines.size)
        r.link.networkReturned(); advanceTimeBy(6_100); runCurrent()
        assertEquals(2, r.lines.size)
    }

    @Test fun `a socket that says nothing is given up`() = runTest {
        val r = Rig(this)
        advanceTimeBy(16_100); runCurrent()
        assertEquals(2, r.lines.size)
    }

    @Test fun `calls - answer, error, and no answer when the line breaks or stays silent`() = runTest {
        val r = Rig(this)
        assertTrue(runCatching { r.link.call("sync") }.exceptionOrNull() is NoAnswer)
        r.last.ready(); runCurrent()
        val all = List(4) { async { runCatching { r.link.call("chats") } } }; runCurrent()
        assertEquals("""{"t":"call","id":1,"m":"chats","a":{}}""", r.last.sent[1])
        r.last.say("""{"t":"ret","id":2,"ok":true,"v":{"x":1}}"""); r.last.say("""{"t":"ret","id":1,"ok":false,"e":{"code":"busy","message":"m"}}"""); runCurrent()
        assertEquals("""{"x":1}""", all[1].await().getOrThrow().toString())
        assertEquals("busy", (all[0].await().exceptionOrNull() as CallError).code)
        r.last.drop(); runCurrent()
        assertTrue(all[2].await().exceptionOrNull() is NoAnswer && all[3].await().exceptionOrNull() is NoAnswer)
    }
}

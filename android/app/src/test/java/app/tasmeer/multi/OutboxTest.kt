package app.tasmeer.multi

import app.tasmeer.multi.core.*
import app.tasmeer.multi.core.Outgoing.State
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OutboxTest {
    private var disk: List<Outgoing> = emptyList()
    private var clock = 1_000L
    private fun box() = Outbox({ disk = it }, disk) { clock }
    private fun msg(id: String, files: List<OutFile> = emptyList()) = Outgoing(id, "claude:1", "text $id", clock, files)
    private val noFiles: suspend (OutFile) -> String = { error("no files here") }

    /** The PC's side: one run for each clientId, and the same answer again. */
    private class Pc { val runs = ArrayList<String>(); val answers = HashMap<String, SendResult>()
        fun take(o: Outgoing) = answers.getOrPut(o.clientId) { runs += o.text; SendResult("sent", o.key) } }

    @Test fun `on the disk before it leaves, gone from it after the answer`() = runTest {
        val b = box(); b.add(msg("a"))
        assertEquals(listOf("a"), disk.map { it.clientId })
        b.flush(noFiles, { assertTrue(disk.single().tried); SendResult("sent", "claude:1") }, { _, _ -> })
        assertTrue(disk.isEmpty())
    }

    @Test fun `a lost answer and a killed app - one run`() = runTest {
        val pc = Pc(); box().add(msg("a"))
        val lost = runCatching { box().flush(noFiles, { pc.take(it); throw NoAnswer() }, { _, _ -> }) }
        assertTrue(lost.exceptionOrNull() is NoAnswer)
        assertEquals("a", disk.single().clientId)
        val answered = ArrayList<String>()
        box().flush(noFiles, { pc.take(it) }, { o, _ -> answered += o.clientId }) // a new process, from the disk
        assertEquals(listOf("text a"), pc.runs)
        assertEquals(listOf("a"), answered)
        assertTrue(disk.isEmpty())
    }

    @Test fun `uncertain asks the person, and again is a new message`() = runTest {
        val b = box(); b.add(msg("a"))
        b.flush(noFiles, { SendResult("uncertain", "claude:1") }, { _, _ -> error("not done") })
        assertEquals(State.Uncertain, disk.single().state)
        b.flush(noFiles, { error("must not go by itself") }, { _, _ -> })
        b.again("a") { "b" }
        assertEquals("b", disk.single().clientId)
        assertEquals(false, disk.single().tried)
    }

    @Test fun `refused and errors keep the text, busy tries again`() = runTest {
        val b = box(); b.add(msg("a")); b.add(msg("b")); b.add(msg("c"))
        val later = b.flush(noFiles, { when (it.clientId) { "a" -> SendResult("refused", "claude:1", "no"); "b" -> throw CallError("not-found", ""); else -> throw CallError("busy", "") } }, { _, _ -> })
        assertTrue(later)
        assertEquals(listOf(State.Refused, State.Refused, State.Waiting), disk.map { it.state })
        assertEquals(listOf("no", "not-found", ""), disk.map { it.reason })
        b.again("b") { "x" }
        assertEquals("b", disk[1].clientId) // a no is known: the same message
    }

    @Test fun `again as a new message brings its files up again - the PC takes an upload once`() = runTest {
        for (answer in listOf("uncertain", "refused")) {
            val b = box(); b.add(msg("a").copy(files = listOf(OutFile("p", "f0", "text/plain", 1))))
            b.flush({ "up1" }, { SendResult(answer, "claude:1") }, { _, _ -> })
            b.again("a") { "b" }
            var sent: Outgoing? = null; b.flush({ "up2" }, { sent = it; SendResult("sent", "claude:1") }, { _, _ -> })
            assertEquals(answer, "up2", sent!!.files.single().uploadId)
        }
    }

    @Test fun `a refusal is an answer - the PC keeps it, so again needs a new id`() = runTest {
        val pc = Pc(); val b = box(); b.add(msg("a")); pc.answers["a"] = SendResult("refused", "claude:1", "no")
        b.flush(noFiles, { pc.take(it) }, { _, _ -> error("not done") })
        b.again("a") { "b" }
        b.flush(noFiles, { pc.take(it) }, { _, _ -> })
        assertEquals(listOf("text a"), pc.runs); assertTrue(disk.isEmpty())
    }

    @Test fun `older than the PC remembers is never sent again by itself`() = runTest {
        box().add(msg("a").copy(tried = true)); box().add(msg("new"))
        clock += 7 * 24 * 3600_000L
        val sent = ArrayList<String>()
        box().flush(noFiles, { sent += it.clientId; SendResult("sent", it.key) }, { _, _ -> })
        assertEquals(listOf("new"), sent) // it never left the phone, so its age does not matter
        assertEquals(State.Uncertain, disk.single().state)
    }

    @Test fun `files go up once, and are kept when the line breaks between them`() = runTest {
        val files = List(2) { OutFile("/f$it", "f$it", "image/png", 1) }
        val b = box(); b.add(msg("a", files))
        val up = ArrayList<String>()
        runCatching { b.flush({ up += it.name; if (up.size == 2) throw NoAnswer() else "id-${it.name}" }, { error("not yet") }, { _, _ -> }) }
        box().flush({ up += it.name; "id-${it.name}" }, { assertEquals(listOf("id-f0", "id-f1"), it.files.map { f -> f.uploadId }); SendResult("queued", it.key) }, { _, _ -> })
        assertEquals(listOf("f0", "f1", "f1"), up)
    }

    @Test fun `take back only what cannot be on the PC`() {
        val b = box(); b.add(msg("a")); b.add(msg("b").copy(tried = true)); b.add(msg("c").copy(tried = true, state = State.Refused))
        assertEquals("a", b.takeBack("a")?.clientId)
        assertNull(b.takeBack("b"))
        assertEquals("c", b.takeBack("c")?.clientId)
    }

    @Test fun `a new chat's real key reaches what waits for it`() {
        val b = box(); b.add(msg("a").copy(key = "new:1")); b.rename("new:1", "claude:9")
        assertEquals("claude:9", disk.single().key)
    }
}

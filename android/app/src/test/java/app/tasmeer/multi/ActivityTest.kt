package app.tasmeer.multi

import app.tasmeer.multi.core.*
import app.tasmeer.multi.ui.activity.*
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ActivityTest {
    private fun step(id: String, at: Long = 0, state: String = "ok", name: String = "Bash", kind: String = "shell") = StepItem("t:$id", at, kind, name, id, state)
    private fun ids(l: List<Item>) = l.map { it.id }
    private fun live(vararg steps: StepItem, text: String = "", ask: Ask? = null, run: String = "r1", phase: String = "tool") = Live(run, phase, text = text, steps = steps.toList(), ask = ask)
    private fun open(items: List<Item>, live: Live? = null) = OpenChat("k", items = items, live = live, loaded = true)
    private val said = AssistantItem("m:1", 10, "Hello")

    // ---- groups ----

    @Test fun `steps make one group that starts folded, a lone step has no header`() {
        val f = Folds()
        assertEquals(listOf("i:t:a"), stepRows(listOf(step("a")), f).map { it.key })
        assertEquals(listOf("g:t:a"), stepRows(listOf(step("a"), step("b")), f).map { it.key })
    }

    @Test fun `an open group stays open when steps come in at either end, and closes as a whole`() {
        val f = Folds(); val two = listOf(step("b"), step("c"))
        f.toggleGroup(two)
        assertEquals(listOf("g:t:b", "i:t:b", "i:t:c"), stepRows(two, f).map { it.key })
        val more = listOf(step("a")) + two + step("d")
        assertEquals(listOf("g:t:a", "i:t:a", "i:t:b", "i:t:c", "i:t:d"), stepRows(more, f).map { it.key })
        f.toggleStep("t:d"); f.toggleGroup(more)
        assertEquals(listOf("g:t:a"), stepRows(more, f).map { it.key })
    }

    @Test fun `an open step has its detail in a line under it, and a second step does not fold it away`() {
        val f = Folds(); f.toggleStep("t:a")
        assertEquals(listOf("i:t:a", "d:t:a"), stepRows(listOf(step("a")), f).map { it.key })
        assertEquals(listOf("g:t:a", "i:t:a", "d:t:a", "i:t:b"), stepRows(listOf(step("a"), step("b")), f).map { it.key })
        f.toggleStep("t:a")
        assertEquals(listOf("i:t:a"), stepRows(listOf(step("a")), f).map { it.key })
    }

    @Test fun `a group says the worst thing in it, and what still runs before that`() {
        fun of(vararg s: String) = groupState(s.mapIndexed { i, x -> step("$i", state = x) })
        assertEquals("ok", of("ok", "ok")); assertEquals("unknown", of("ok", "unknown")); assertEquals("interrupted", of("unknown", "interrupted"))
        assertEquals("error", of("interrupted", "error", "ok")); assertEquals("running", of("error", "running")); assertEquals("waiting", of("running", "waiting"))
    }

    // ---- live and history ----

    @Test fun `a step that left the live picture stays until the history has it, once`() {
        val t = Trail()
        assertEquals(listOf("m:1", "t:a"), ids(t.next(open(listOf(said), live(step("a", 20, "running")))).items))
        val between = t.next(open(listOf(said), live(phase = "thinking"))).items
        assertEquals(listOf("m:1", "t:a"), ids(between))
        assertEquals("nobody said how it ended", "running", (between[1] as StepItem).state)
        val after = t.next(open(listOf(said, step("a", 20, "ok")), live(phase = "thinking"))).items
        assertEquals(listOf("m:1", "t:a"), ids(after)); assertEquals("ok", (after[1] as StepItem).state)
    }

    @Test fun `what was held goes with its reply`() {
        val t = Trail(); t.next(open(listOf(said), live(step("a", 20, "running"))))
        assertEquals(listOf("m:1"), ids(t.next(open(listOf(said), live(run = "r2", phase = "thinking"))).items))
        t.next(open(listOf(said), live(step("b", 20, "running"), run = "r2")))
        assertEquals(listOf("m:1"), ids(t.next(open(listOf(said))).items))
    }

    @Test fun `a GPT step is not held, it comes back under another id`() {
        val t = Trail(); t.next(open(listOf(said), live(step("item_0", 20, "running"))))
        assertEquals(listOf("m:1", "t:call_9"), ids(t.next(open(listOf(said, step("call_9", 20)), live(phase = "thinking"))).items))
    }

    @Test fun `a plan, a question and a shown file are not steps as well`() {
        val t = Trail()
        val items = listOf(said, FilesItem("f:c", 30))
        val shown = t.next(open(items, live(step("a", 20, "running", "ExitPlanMode"), step("b", 21, "running", "AskUserQuestion"), step("c", 22, "running", "mcp__tasmeer_multi__send_user_file"))))
        assertEquals(listOf("m:1", "f:c"), ids(shown.items))
    }

    @Test fun `an open plan or question is shown once, as the card that can be answered`() {
        val items = listOf(said, PlanItem("p:a", 20, "Do it", "open"))
        assertEquals(listOf("m:1"), ids(Trail().next(open(items, live(ask = Ask("req", "plan", plan = "Do it"), phase = "waiting"))).items))
        assertEquals(listOf("m:1", "p:a"), ids(Trail().next(open(items, live(ask = Ask("req", "permission"), phase = "waiting"))).items))
    }

    @Test fun `the step a permission is about waits, it does not run`() {
        val shown = Trail().next(open(emptyList(), live(step("a", 1, "running", "Read"), step("b", 2, "running"), phase = "waiting", ask = Ask("q", tool = "Bash", detail = "x"))))
        assertEquals(listOf("running", "waiting"), shown.items.map { (it as StepItem).state })
    }

    @Test fun `the words of the answer keep their line when they become an entry`() {
        val t = Trail()
        val key = t.next(open(listOf(said), live(text = "The test", phase = "writing"))).liveKey
        val done = AssistantItem("m:2", 30, "The test passes.")
        val s = t.next(open(listOf(said, done)))
        assertEquals(key, s.textKey(done)); assertEquals("i:m:1", s.textKey(said))
        assertFalse("the next words have a line of their own", t.next(open(listOf(said, done), live(text = "Next", phase = "writing"))).liveKey == key)
        assertEquals(key, t.next(open(listOf(said, done))).textKey(done))
    }

    // ---- cards that close ----

    private fun closed(t: Trail, o: OpenChat, sent: Map<String, Answers.State> = emptyMap()) = t.next(o).closed.mapNotNull { it.why(sent) }
    private val ask = Ask("q1", "permission", "Bash", "npm test")

    @Test fun `an ask answered on the PC closes and says so, where it was`() {
        val t = Trail(); t.next(open(listOf(said), live(ask = ask, phase = "waiting")))
        val s = t.next(open(listOf(said, AssistantItem("m:2", 20)), live(phase = "thinking")))
        assertEquals("m:2", s.closed.single().after)
        assertEquals(Closed.Why.Elsewhere, s.closed.single().why(emptyMap()))
        assertEquals("it stays in its place", s.closed, t.next(open(listOf(said, AssistantItem("m:2", 20), AssistantItem("m:3", 30)))).closed)
    }

    @Test fun `its line does not wander when the step it stood after never comes`() {
        val t = Trail(); t.next(open(listOf(said), live(step("x", 20, "running"), ask = ask, phase = "waiting")))
        assertEquals("t:x", t.next(open(listOf(said), live(phase = "thinking"))).closed.single().after)
        assertEquals("m:1", t.next(open(listOf(said, AssistantItem("m:2", 30)))).closed.single().after)
    }

    @Test fun `an ask whose reply is over is not called answered`() {
        val t = Trail(); t.next(open(listOf(said), live(ask = ask, phase = "waiting")))
        assertEquals(listOf(Closed.Why.Over), closed(t, open(listOf(said))))
    }

    @Test fun `what this phone answered needs no line, also while the PC has not said so yet`() {
        val t = Trail(); t.next(open(listOf(said), live(ask = ask, phase = "waiting"))); val now = open(listOf(said), live(phase = "tool"))
        assertEquals(emptyList<Closed.Why>(), closed(t, now, mapOf("q1" to Answers.State.Going)))
        assertEquals(emptyList<Closed.Why>(), closed(t, now, mapOf("q1" to Answers.State.Done)))
        assertEquals("the PC was first", listOf(Closed.Why.Elsewhere), closed(t, now, mapOf("q1" to Answers.State.Already)))
        assertEquals("it may have been ours", listOf(Closed.Why.Over), closed(t, now, mapOf("q1" to Answers.State.Lost)))
    }

    @Test fun `an ask that comes back was not answered, and a page under way says nothing`() {
        val t = Trail(); val on = open(listOf(said), live(ask = ask, phase = "waiting")); t.next(on)
        assertEquals(1, t.next(open(listOf(said), live(ask = Ask("q2"), phase = "waiting"))).closed.size)
        assertEquals(listOf("q2"), t.next(on).closed.map { it.ask.id })
        val u = Trail(); u.next(on); assertTrue(u.next(OpenChat("k")).closed.isEmpty()); assertTrue(u.next(on).closed.isEmpty())
    }

    // ---- may it be allowed from here ----

    @Test fun `only what was sent whole can be allowed`() {
        assertTrue(Ask("a", detail = "npm test").whole)
        assertFalse("the PC cuts at 200 without a word", Ask("a", detail = "x".repeat(200)).whole)
        assertTrue(Ask("a", detail = "x".repeat(300), full = Full(command = "x".repeat(300))).whole)
        assertFalse(Ask("a", full = Full(command = "x"), missing = 5).whole)
        assertFalse("nothing to see", Ask("a", tool = "mcp__x__y").whole)
        assertTrue("called without anything", Ask("a", tool = "mcp__x__y", full = Full()).whole)
        assertTrue(Ask("a", "plan", plan = "1. x").whole); assertFalse(Ask("a", "plan", plan = "1. x", missing = 9).whole)
        for (odd in listOf("""{"command":"ls","sudo":true}""", """{"command":["ls"]}""", "7")) {
            val live = Wire.decodeFromString<Live>("""{"runId":"r","phase":"waiting","ask":{"id":"a","detail":"ls","full":$odd}}""")
            assertFalse("something this version cannot read: $odd", live.ask!!.whole)
        }
    }

    @Test fun `an ask as the PC writes it`() {
        val a = Wire.decodeFromString<Ask>("""{"id":"1","kind":"permission","tool":"Edit","detail":"src/a.js","full":{"file":{"path":"src/a.js","inside":true,"exists":true},
            "hunks":[{"lines":[[" ",1,1,"a"],["-",2,null,"b"],["+",null,2,"c"]]}],"fields":[{"name":"replace_all","value":"true"}]}}""")
        assertEquals("src/a.js", a.full!!.file!!.path)
        assertEquals(listOf("  1 a", "- 2 b", "+ 2 c"), diffLines(a.full.hunks[0]))
    }

    @Test fun `letters that hide or turn text are written out`() {
        assertEquals("rm <U+202E>x\ty\n", visible("rm \u202Ex\ty\n"))
    }

    // ---- the line of the running answer ----

    @Test fun `the live line is worded from the kind, and says no more than is known`() {
        fun of(kind: String) = doing(live(step("a", state = "running", kind = kind)))
        assertEquals(R.string.doing_read, of("read")); assertEquals(R.string.doing_build, of("build")); assertEquals(R.string.doing_test, of("test"))
        assertEquals(R.string.doing_edit, of("edit")); assertEquals(R.string.doing_search, of("search"))
        assertEquals(R.string.doing_plain, of("other")); assertEquals(R.string.doing_plain, of("hologram"))
        assertEquals(R.string.doing_plain, doing(live())); assertEquals(R.string.doing_plain, doing(live(phase = "dreaming")))
        assertEquals(R.string.doing_approval, doing(live(step("a", state = "running"), phase = "waiting", ask = ask)))
        assertEquals(R.string.doing_approval, doing(live(phase = "waiting", ask = Ask("p", "plan"))))
        assertEquals(R.string.phase_waiting, doing(live(phase = "waiting", ask = Ask("p", "question"))))
        assertEquals("the newest that runs", R.string.doing_test, doing(live(step("a", state = "running", kind = "read"), step("b", state = "running", kind = "test"))))
    }

    // ---- the answers to a question ----

    @Test fun `answers are the picked labels or the person's own words, by the question's text`() {
        val one = Question("Which?", options = listOf(Option("A"), Option("B"))); val many = Question("What?", multi = true, options = listOf(Option("X"), Option("Y")))
        assertEquals(null, answersOf(listOf(one, many), listOf(setOf("A"), emptySet()), listOf("", " ")))
        assertEquals("""{"Which?":"A","What?":["X","Y","z"]}""", answersOf(listOf(one, many), listOf(setOf("A"), setOf("Y", "X")), listOf("", " z ")).toString())
        assertEquals("""{"Which?":"mine"}""", answersOf(listOf(one), listOf(emptySet()), listOf("mine")).toString())
    }

    // ---- background ----

    @Test fun `what runs comes first, then what ended last`() {
        val l = listOf(Task("a", state = "ok", startedAt = 1, endedAt = 5), Task("b", startedAt = 3), Task("c", state = "error", startedAt = 2, endedAt = 9), Task("d", startedAt = 2))
        assertEquals(listOf("d", "b", "c", "a"), tasksInOrder(l).map { it.id })
    }

    // ---- what is left ----

    @Test fun `a long list shows what it is at and what comes next, a short one all of it`() {
        fun l(vararg s: String) = s.mapIndexed { i, x -> TodoItem("$i", x) }
        fun at(vararg s: String) = todoInSight(l(*s)).joinToString("") { it.text }
        assertEquals("012", at("done", "now", "next"))
        assertEquals("2345", at("done", "done", "now", "next", "next", "next", "next"))
        assertEquals("1234", at("done", "next", "next", "next", "next", "next")) // nothing is begun
        assertEquals("4", at("done", "done", "next", "done", "now"))
        assertEquals("", at("done", "done", "done", "done", "done"))
    }

    // ---- the place of what is being read ----

    @Test fun `what is read stays, whatever grows below it`() {
        val was = listOf("live", "live:0:1", "live:0:0", "i:a", "i:b"); val now = listOf("live", "live:0:2", "live:0:1", "live:0:0", "i:a", "i:b")
        assertEquals("a block that still grows is no hold, the entry over it is", 3 to 70, anchor(listOf(Seen("live:0:1", -30, 100), Seen("live:0:0", 70, 50), Seen("i:b", 120, 50)), was, now, null))
        assertEquals("also when it is just out of sight", 3 to 900, anchor(listOf(Seen("live:0:1", -100, 1000)), was, now, null))
        assertEquals(4 to -20, anchor(listOf(Seen("i:a", -20, 50), Seen("i:b", 30, 50)), was, now, null))
        assertEquals(null, anchor(listOf(Seen("live", 0, 40)), listOf("live"), listOf("live", "i:z"), null))
    }

    @Test fun `a tapped line stays where the finger is`() {
        assertEquals(3 to 400, anchor(listOf(Seen("i:z", 0, 50), Seen("g:a", 400, 50)), listOf("i:z", "g:a"), listOf("i:z", "i:b", "i:a", "g:a"), "g:a"))
    }

    @Test fun `a chat with thousands of steps is put together in no time`() {
        val items = (0 until 5000).map { if (it % 50 == 0) AssistantItem("m:$it", it.toLong(), "t") else step("$it", it.toLong()) }
        val t = Trail(); val f = Folds(); val from = System.nanoTime()
        repeat(20) { n -> val s = t.next(open(items, live(step("x$n", 9999, "running")))); stepRows(s.items.filterIsInstance<StepItem>(), f) }
        val ms = (System.nanoTime() - from) / 1e6 / 20
        assertTrue("$ms ms for one picture, five come each second", ms < 40)
    }
}

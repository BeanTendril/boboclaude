package app.tasmeer.multi

import app.tasmeer.multi.core.*
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class AnswersTest {
    private val yes = Answer("k", "q", true)

    @Test fun `a double tap answers once`() = runTest {
        val got = ArrayList<Answer>(); val ret = CompletableDeferred<Boolean>()
        val a = Answers(this) { got += it; ret.await() }
        assertTrue(a.give(yes)); assertFalse(a.give(yes)); assertFalse("nor the opposite", a.give(yes.copy(allow = false)))
        runCurrent(); assertEquals(Answers.State.Going, a.all.value["q"])
        ret.complete(true); runCurrent()
        assertEquals(Answers.State.Done, a.all.value["q"]); assertFalse(a.give(yes)); runCurrent()
        assertEquals(listOf(yes), got)
    }

    @Test fun `the PC was first`() = runTest {
        val a = Answers(this) { false }; a.give(yes); runCurrent()
        assertEquals(Answers.State.Already, a.all.value["q"]); assertFalse(a.give(yes))
    }

    @Test fun `an answer that did not get through can be given again`() = runTest {
        var n = 0
        val a = Answers(this) { if (++n == 1) throw NoAnswer() else true }
        a.give(yes); runCurrent(); assertEquals(Answers.State.Lost, a.all.value["q"])
        assertTrue(a.give(yes)); runCurrent(); assertEquals(Answers.State.Done, a.all.value["q"]); assertEquals(2, n)
    }

    @Test fun `two asks do not touch each other`() = runTest {
        val a = Answers(this) { it.askId == "q" }; a.give(yes); a.give(yes.copy(askId = "z")); runCurrent()
        assertEquals(mapOf("q" to Answers.State.Done, "z" to Answers.State.Already), a.all.value)
    }
}

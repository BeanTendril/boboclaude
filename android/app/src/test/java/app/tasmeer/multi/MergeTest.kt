package app.tasmeer.multi

import app.tasmeer.multi.core.*
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class MergeTest {
    private fun a(id: String, at: Long, text: String = id) = AssistantItem(id, at, text)
    private fun ids(l: List<Item>) = l.map { it.id }

    @Test fun `an upsert twice changes nothing more`() {
        val once = Merge.items(listOf(a("1", 10), a("2", 20)), listOf(a("2", 20, "new"), a("3", 30)), false)
        assertEquals(listOf("1", "2", "3"), ids(once))
        assertEquals("new", (once[1] as AssistantItem).text)
        assertEquals(once, Merge.items(once, listOf(a("2", 20, "new"), a("3", 30)), false))
    }

    @Test fun `a late one goes where its time puts it, one without a time to the end`() {
        val have = listOf(a("1", 10), a("3", 30))
        assertEquals(listOf("1", "2", "3"), ids(Merge.items(have, listOf(a("2", 20)), false)))
        assertEquals(listOf("1", "3", "x"), ids(Merge.items(have, listOf(a("x", 0)), false)))
        assertEquals(listOf("1", "3", "same"), ids(Merge.items(have, listOf(a("same", 30)), false)))
    }

    @Test fun `older than what is loaded waits for its page`() {
        val have = listOf(a("5", 50))
        assertEquals(listOf("5"), ids(Merge.items(have, listOf(a("1", 10)), true)))
        assertEquals(listOf("1", "5"), ids(Merge.items(have, listOf(a("1", 10)), false)))
    }

    @Test fun `older pages come in front, without doubles`() {
        val open = OpenChat("k", items = listOf(a("3", 30), a("4", 40)), more = true, loadingMore = true)
        val next = Merge.older(open, MoreItems(listOf(a("1", 10), a("2", 20), a("3", 30)), more = true, before = JsonPrimitive(7)))
        assertEquals(listOf("1", "2", "3", "4"), ids(next.items))
        assertTrue(next.more && !next.loadingMore)
    }

    @Test fun `a new picture after a break keeps the older pages that were read`() {
        val have = OpenChat("k", items = listOf(a("1", 10), StepItem("t:s", 15, state = "running"), a("2", 20), a("3", 30)), loaded = true)
        val page = ChatPage(Chat("k"), listOf(a("2", 20, "new"), a("3", 30), a("4", 40)), more = true, before = JsonPrimitive(2))
        val now = Merge.page("k", page, have)
        assertEquals(listOf("1", "t:s", "2", "3", "4"), ids(now.items))
        assertEquals("new", (now.items[2] as AssistantItem).text)
        assertEquals("nobody told how it went on", "unknown", (now.items[1] as StepItem).state)
        assertTrue(now.more)
        val older = Merge.older(now, MoreItems(listOf(a("0", 5), a("1", 10), StepItem("t:s", 15, state = "ok")), more = false))
        assertEquals(listOf("0", "1", "t:s", "2", "3", "4"), ids(older.items)); assertEquals("ok", (older.items[2] as StepItem).state)
        assertEquals("nothing in common: only the page", listOf("9"), ids(Merge.page("k", ChatPage(Chat("k"), listOf(a("9", 90))), have).items))
        assertEquals("another chat", listOf("2"), ids(Merge.page("k", ChatPage(Chat("k"), listOf(a("2", 20))), have.copy(key = "z")).items))
    }

    @Test fun `live steps merge by id, and an ended step stays ended`() {
        val open = OpenChat(
            "k",
            items = listOf(a("1", 10), StepItem("t:a", 20, state = "ok")),
            live = Live(steps = listOf(StepItem("t:a", 20, state = "running"), StepItem("t:b", 30, state = "running"))),
        )
        val shown = Merge.shown(open)
        assertEquals(listOf("1", "t:a", "t:b"), ids(shown))
        assertEquals("ok", (shown[1] as StepItem).state)
    }

    @Test fun `the answer is not shown twice when it became an entry`() {
        val open = OpenChat("k", items = listOf(UserItem("u", 1), a("1", 10, "Done.\n")), live = Live(text = "Done."))
        assertEquals("", Merge.liveText(open))
        assertEquals("Done.", Merge.liveText(open.copy(items = listOf(a("1", 10, "Done."), UserItem("u", 20)))))
    }

    @Test fun `chats - upsert, remove, rename`() {
        val have = listOf(Chat("new:1", updatedAt = 5), Chat("b", updatedAt = 3))
        assertEquals(listOf("c", "new:1"), Merge.chats(have, ChatsEvent(listOf(Chat("c", updatedAt = 9)), listOf("b"))).map { it.key })
        assertEquals(listOf("claude:x", "b"), Merge.rename(have, KeyEvent("new:1", "claude:x")).map { it.key })
        assertEquals(listOf("b"), Merge.rename(have, KeyEvent("new:1", "b")).map { it.key })
    }

    @Test fun `a newer PC does not break the page`() {
        val page = Wire.decodeFromString<ChatPage>(
            """{"chat":{"key":"claude:1","title":null,"future":{"x":1}},"more":false,"before":null,"live":null,"items":[
              {"id":"1","at":1,"type":"user","text":"hi","files":[],"clientId":"c"},
              {"id":"2","at":2,"type":"hologram","text":"?"},
              {"at":3,"type":"note","text":"no id"},
              {"id":"4","at":4,"type":"visual","visual":null,"file":{"id":"f","name":"a.tmviz.json"},"summary":"s"},
              {"id":"5","at":5,"type":"step","kind":"shell","name":"Bash","detail":"ls","state":"ok","exitCode":0}]}""",
        )
        assertEquals(listOf("1", "2", "4", "5"), ids(page.items))
        assertTrue(page.items[1] is UnknownItem)
        assertEquals(0, (page.items[3] as StepItem).exitCode)
    }
}

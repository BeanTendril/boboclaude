package app.tasmeer.multi.core

import kotlinx.serialization.json.JsonElement

/** The chat on the screen. Every change is a whole picture or an upsert by id, so applying one twice changes nothing. */
data class OpenChat(
    val key: String,
    val chat: Chat? = null,
    val items: List<Item> = emptyList(),
    val more: Boolean = false,
    val before: JsonElement? = null,
    val live: Live? = null,
    val queue: List<Queued> = emptyList(),
    val background: List<Task> = emptyList(),
    val memory: Memory? = null,
    val todo: Todo? = null,
    val loaded: Boolean = false,
    val loadingMore: Boolean = false,
    /** the PC does not know this chat (any more) */
    val gone: Boolean = false,
)

object Merge {
    /** New ones go where their time puts them, known ones are replaced where they stand. */
    fun items(have: List<Item>, upsert: List<Item>, moreBefore: Boolean): List<Item> {
        if (upsert.isEmpty()) return have
        val out = have.toMutableList()
        val at = HashMap<String, Int>(have.size * 2)
        have.forEachIndexed { i, item -> at[item.id] = i }
        val fresh = LinkedHashMap<String, Item>()
        for (item in upsert) at[item.id]?.let { out[it] = item } ?: run { fresh[item.id] = item }
        for (item in fresh.values) {
            // a change to something older than what is loaded: it comes with its page when the person scrolls up
            if (moreBefore && item.at > 0 && out.isNotEmpty() && item.at < out.first().at) continue
            val after = if (item.at <= 0) out.size else out.indexOfLast { it.at <= item.at } + 1
            out.add(after, item)
        }
        return out
    }

    /** The page before the first one we have. */
    fun older(have: OpenChat, page: MoreItems): OpenChat {
        val known = have.items.mapTo(HashSet()) { it.id }
        val now = page.items.associateBy { it.id }
        return have.copy(
            items = now.values.filter { it.id !in known } + have.items.map { now[it.id] ?: it },
            more = page.more && page.before != null,
            before = page.before,
            loadingMore = false,
        )
    }

    /** The newest page. What the person had read further up before it ([have]) stays, so a short break does not take away what they are reading. */
    fun page(key: String, page: ChatPage, have: OpenChat? = null) = OpenChat(
        key = key,
        chat = page.chat,
        items = (kept(key, page, have) + page.items).distinctBy { it.id },
        more = page.more,
        before = page.before,
        live = page.live,
        queue = page.queue,
        background = page.background,
        memory = page.memory,
        todo = page.todo,
        loaded = true,
    )

    /** Only what stands before an entry both know. How a step in it went on nobody told meanwhile: its own page does when the person gets there. */
    private fun kept(key: String, page: ChatPage, have: OpenChat?): List<Item> {
        val from = if (have?.key != key || page.items.isEmpty()) 0 else have.items.indexOfFirst { it.id == page.items[0].id }
        return if (from <= 0) emptyList() else have!!.items.subList(0, from).map { if (it is StepItem && it.state == "running") it.copy(state = "unknown") else it }
    }

    fun chats(have: List<Chat>, event: ChatsEvent): List<Chat> {
        val gone = event.removed.toSet()
        val byKey = LinkedHashMap<String, Chat>()
        for (c in have) byKey[c.key] = c
        for (c in event.upsert) byKey[c.key] = c
        return sorted(byKey.values.filter { it.key !in gone })
    }

    fun rename(have: List<Chat>, e: KeyEvent): List<Chat> =
        if (have.any { it.key == e.to }) have.filter { it.key != e.from }
        else have.map { if (it.key == e.from) it.copy(key = e.to) else it }

    fun sorted(chats: Collection<Chat>): List<Chat> = chats.distinctBy { it.key }.sortedByDescending { it.updatedAt }

    /**
     * What a chat shows: its entries, with the steps of the running answer merged in by id. A step that has ended stays ended:
     * the live picture may be up to a fifth of a second behind.
     */
    fun shown(chat: OpenChat): List<Item> {
        val steps = chat.live?.steps.orEmpty()
        if (steps.isEmpty()) return chat.items
        val done = chat.items.filterIsInstance<StepItem>().filter { it.state != "running" && it.state != "unknown" }.mapTo(HashSet()) { it.id }
        return items(chat.items, steps.filter { it.id !in done }, chat.more)
    }

    /** The answer so far, or nothing when the same words are already the chat's last entry. */
    fun liveText(chat: OpenChat): String {
        val text = chat.live?.text.orEmpty()
        val last = chat.items.lastOrNull { it is AssistantItem || it is UserItem } as? AssistantItem
        return if (last != null && last.text.trim() == text.trim()) "" else text
    }
}

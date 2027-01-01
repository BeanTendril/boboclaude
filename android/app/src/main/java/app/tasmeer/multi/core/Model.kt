package app.tasmeer.multi.core

import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonContentPolymorphicSerializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.JsonTransformingSerializer
import kotlinx.serialization.json.contentOrNull

/**
 * The data of docs/mobile-protocol.md, section 4. Every field has a default and unknown fields are ignored: the PC may be
 * newer than the phone, and one odd field must not empty the screen.
 */
val Wire = Json {
    ignoreUnknownKeys = true
    coerceInputValues = true
    explicitNulls = false
    encodeDefaults = true
}

@Serializable
data class Chat(
    val key: String,
    val title: String = "",
    val folder: String = "",
    val engine: String = "claude",
    val accountId: String = "",
    val model: String = "",
    val effort: String = "",
    val mode: String = "",
    val updatedAt: Long = 0,
    val unread: Boolean = false,
    val pinned: Boolean = false,
    /** idle, working, waiting (for the person), queued, background */
    val state: String = "idle",
    /** the helper agents that work in it now, by name */
    val helpers: List<String> = emptyList(),
)

@Serializable
data class Named(val id: String, val label: String = "")

/** What the window shows around a chat's message box. */
@Serializable
data class Around(val branch: String = "")

@Serializable
data class Limit(val id: String, val label: String = "", val usedPct: Double? = null, val resetsAt: Long = 0) {
    val leftPct: Int? get() = usedPct?.let { (100 - it).coerceIn(0.0, 100.0).toInt() }
}

@Serializable
data class Account(
    val id: String,
    val label: String = "",
    val engine: String = "claude",
    val signedIn: Boolean = true,
    val off: Boolean = false, // switched off: it answers nothing (Dec 27, 2026)
    val models: List<Named> = emptyList(),
    val efforts: List<String> = emptyList(),
    val limits: List<Limit> = emptyList(),
    val checkedAt: Long = 0,
)

@Serializable
data class Folder(val id: String, val name: String = "")

@Serializable
data class Queued(val id: String, val text: String = "", val at: Long = 0, val by: String = "")

@Serializable
data class Task(
    val id: String,
    val type: String = "",
    val title: String = "",
    val state: String = "running",
    val startedAt: Long = 0,
    val endedAt: Long? = null,
)

@Serializable
data class FileRef(
    val id: String,
    val name: String = "",
    val mime: String = "",
    val size: Long = 0,
    /** image, svg, html, visual, pdf, text, other */
    val kind: String = "other",
    val missing: Boolean = false,
)

@Serializable
data class Artifact(
    val id: String,
    val key: String = "",
    val chatTitle: String = "",
    val file: FileRef,
    val title: String = "",
    val summary: String = "",
    val at: Long = 0,
)

@Serializable
data class Option(val label: String = "", val description: String = "")

@Serializable
data class Question(
    val question: String = "",
    val header: String = "",
    val multi: Boolean = false,
    val options: List<Option> = emptyList(),
)

/** One entry of a chat. Its id stays the same after reopening, reconnecting and restarting, so entries merge by it. */
@Serializable(with = ItemSerializer::class)
sealed interface Item {
    val id: String
    val at: Long
}

@Serializable
data class UserItem(
    override val id: String,
    override val at: Long = 0,
    val text: String = "",
    val files: List<FileRef> = emptyList(),
    val clientId: String? = null,
    /** the name of the chat that sent it: then these are not the person's words */
    val from: String? = null,
) : Item

@Serializable
data class AssistantItem(override val id: String, override val at: Long = 0, val text: String = "") : Item

@Serializable
data class StepItem(
    override val id: String,
    override val at: Long = 0,
    /** read, edit, search, web, shell, build, test, agent, browser, file, other */
    val kind: String = "other",
    val name: String = "",
    val detail: String = "",
    /** running, ok, error, interrupted, unknown */
    val state: String = "unknown",
    val exitCode: Int? = null,
    val endedAt: Long? = null,
    val output: String? = null,
    val parent: String? = null,
) : Item

@Serializable
data class PlanItem(
    override val id: String,
    override val at: Long = 0,
    val text: String = "",
    /** open, approved, rejected, unknown */
    val state: String = "unknown",
) : Item

@Serializable
data class QuestionItem(
    override val id: String,
    override val at: Long = 0,
    val questions: List<Question> = emptyList(),
    /** open, answered, skipped, unknown */
    val state: String = "unknown",
    /** the question's text -> the answer's text; kept as it came, so that another shape breaks nothing */
    val answers: JsonElement? = null,
) : Item

@Serializable
data class FilesItem(
    override val id: String,
    override val at: Long = 0,
    val files: List<FileRef> = emptyList(),
    val caption: String = "",
) : Item

@Serializable
data class VisualItem(
    override val id: String,
    override val at: Long = 0,
    /** `tmviz` 1 as it came, or null when it was not valid: then the summary and the file are shown */
    val visual: JsonObject? = null,
    val file: FileRef? = null,
    val summary: String = "",
) : Item

@Serializable
data class SwitchItem(
    override val id: String,
    override val at: Long = 0,
    val from: String = "",
    val to: String = "",
    /** limit, low, preferred */
    val why: String = "",
    /** resent, carried, waiting, no */
    val resumed: String = "",
) : Item

@Serializable
data class NoteItem(override val id: String, override val at: Long = 0, val text: String = "") : Item

@Serializable
data class ErrorItem(override val id: String, override val at: Long = 0, val text: String = "") : Item

/** A kind this version does not know. It is shown as one quiet line, never hidden and never a crash. */
@Serializable
data class UnknownItem(override val id: String, override val at: Long = 0, val type: String = "", val text: String = "") : Item

object ItemSerializer : JsonContentPolymorphicSerializer<Item>(Item::class) {
    override fun selectDeserializer(element: JsonElement): DeserializationStrategy<Item> =
        when (((element as? JsonObject)?.get("type") as? JsonPrimitive)?.contentOrNull) {
            "user" -> UserItem.serializer()
            "assistant" -> AssistantItem.serializer()
            "step" -> StepItem.serializer()
            "plan" -> PlanItem.serializer()
            "question" -> QuestionItem.serializer()
            "files" -> FilesItem.serializer()
            "visual" -> VisualItem.serializer()
            "switch" -> SwitchItem.serializer()
            "note" -> NoteItem.serializer()
            "error" -> ErrorItem.serializer()
            else -> UnknownItem.serializer()
        }
}

/** A list that leaves out the entries it cannot read instead of failing as a whole. */
open class Lenient<T : Any>(private val one: KSerializer<T>) : JsonTransformingSerializer<List<T>>(ListSerializer(one)) {
    override fun transformDeserialize(element: JsonElement): JsonElement =
        if (element !is JsonArray) JsonArray(emptyList())
        else JsonArray(element.filter { runCatching { Wire.decodeFromJsonElement(one, it) }.isSuccess })
}

object Items : Lenient<Item>(ItemSerializer)
object Chats : Lenient<Chat>(Chat.serializer())
object Accounts : Lenient<Account>(Account.serializer())
object Steps : Lenient<StepItem>(StepItem.serializer())

@Serializable
data class Ask(
    val id: String,
    /** permission, question, plan */
    val kind: String = "permission",
    val tool: String = "",
    val detail: String = "",
    val plan: String? = null,
    val questions: List<Question> = emptyList(),
    /** of a permission: everything the tool is given. A PC that does not send it cuts [detail] at 200 characters without a word. */
    @Serializable(with = FullReader::class) val full: Full? = null,
    /** how many characters did not fit */
    val missing: Int = 0,
) {
    /** All of what the person would allow is here. Only then may it be allowed on the phone. */
    val whole: Boolean get() = missing == 0 && (kind != "permission" || if (full == null) detail.isNotBlank() && detail.length < 200 else !full.odd)
}

@Serializable
data class Full(
    val command: String? = null,
    val file: AskFile? = null,
    val hunks: List<Hunk> = emptyList(),
    val fields: List<Field> = emptyList(),
    /** the phone's own mark: there is something in it that this version cannot read */
    val odd: Boolean = false,
)

/** [path] is inside the chat's folder, or whole when it is not. [hidden]: the old lines of the file are not shown. */
@Serializable
data class AskFile(val path: String = "", val inside: Boolean = true, val exists: Boolean = false, val hidden: Boolean = false)

/** Each line is [' ' or '+' or '-', number before, number after, text]. */
@Serializable
data class Hunk(val lines: List<JsonArray> = emptyList())

@Serializable
data class Field(val name: String = "", val value: String = "")

/** What this version cannot read must not look as if it were all: it is marked, and the rest of the live picture still comes. */
object FullReader : JsonTransformingSerializer<Full>(Full.serializer()) {
    private val known = setOf("command", "file", "hunks", "fields")
    override fun transformDeserialize(element: JsonElement): JsonElement {
        val ok = element is JsonObject && element.keys.all { it in known } && runCatching { Wire.decodeFromJsonElement(Full.serializer(), element) }.isSuccess
        return if (ok) element else JsonObject(mapOf("odd" to JsonPrimitive(true)))
    }
}

@Serializable
data class Live(
    val runId: String = "",
    /** starting, thinking, writing, preparing, tool, waiting */
    val phase: String = "starting",
    val accountId: String = "",
    val account: String = "",
    val startedAt: Long = 0,
    val text: String = "",
    @Serializable(with = Steps::class) val steps: List<StepItem> = emptyList(),
    val ask: Ask? = null,
)

/** `before` is only ever handed back as it came. */
@Serializable
data class ChatPage(
    val chat: Chat,
    @Serializable(with = Items::class) val items: List<Item> = emptyList(),
    val more: Boolean = false,
    val before: JsonElement? = null,
    val live: Live? = null,
    val queue: List<Queued> = emptyList(),
    val background: List<Task> = emptyList(),
    val memory: Memory? = null,
    val todo: Todo? = null,
)

/** How full the chat's memory is, as the engine itself wrote it. */
@Serializable
data class Memory(val usedPct: Double = 0.0)

/** The list the chat keeps of what it has to do. [more]: how many the PC did not send. */
@Serializable
data class Todo(val items: List<TodoItem> = emptyList(), val more: Int = 0)

/** [state]: done, now, next */
@Serializable
data class TodoItem(val text: String = "", val state: String = "next")

/** The person's own to-do list, the one in the window's side panel (Jan 1, 2027). Not [Todo], which is the AI's. [mode]: one, agents */
@Serializable
data class MyTodo(val mode: String = "one", val items: List<MyTodoItem> = emptyList())

/** [on]: goes with the next run. [by]: the guest who wrote it. */
@Serializable
data class MyTodoItem(val id: String, val text: String = "", val prompt: String = "", val on: Boolean = true, val by: String? = null)

@Serializable
data class MoreItems(
    @Serializable(with = Items::class) val items: List<Item> = emptyList(),
    val more: Boolean = false,
    val before: JsonElement? = null,
)

@Serializable
data class SyncReply(
    @Serializable(with = Chats::class) val chats: List<Chat> = emptyList(),
    @Serializable(with = Accounts::class) val accounts: List<Account> = emptyList(),
    val folders: List<Folder> = emptyList(),
    val open: ChatPage? = null,
)

@Serializable
data class ChatsReply(@Serializable(with = Chats::class) val chats: List<Chat> = emptyList(), val more: Boolean = false)

@Serializable
data class SendResult(
    /** sent, sent-in, queued, refused, uncertain */
    val status: String,
    val key: String? = null,
    val reason: String? = null,
)

@Serializable
data class Device(
    val id: String,
    val name: String = "",
    val pairedAt: Long = 0,
    val lastSeen: Long = 0,
    val current: Boolean = false,
)

object ArtifactList : Lenient<Artifact>(Artifact.serializer())

@Serializable
data class ArtifactsReply(@Serializable(with = ArtifactList::class) val artifacts: List<Artifact> = emptyList())

@Serializable
data class DevicesReply(val devices: List<Device> = emptyList())

@Serializable
data class FileTicket(val path: String, val name: String = "", val mime: String = "", val size: Long = 0)

// events
@Serializable
data class ChatsEvent(@Serializable(with = Chats::class) val upsert: List<Chat> = emptyList(), val removed: List<String> = emptyList())

@Serializable
data class AccountsEvent(@Serializable(with = Accounts::class) val accounts: List<Account> = emptyList())

/** The Firebase project this PC's notifications come through. */
@Serializable
data class PushApp(val appId: String, val apiKey: String, val projectId: String, val senderId: String)
@Serializable
data class PushReply(val app: PushApp? = null)

/** What new workers of a project run with; empty: as its lead chat. */
@Serializable
data class Worker(val accountId: String = "", val model: String = "", val effort: String = "", val mode: String = "")
@Serializable
data class WorkStep(val text: String = "", val done: Boolean = false)
@Serializable
data class WorkOut(val kind: String = "", val label: String = "", val url: String = "", /** of a pr */ val state: String = "", val draft: Boolean = false, val checks: String = "")
/** One task of a project: a chat of its own, on the PC or in Claude's cloud. */
@Serializable
data class WorkTask(
    val id: String,
    val title: String = "",
    val brief: String = "",
    /** queued, working, waiting, review, done */
    val state: String = "queued",
    /** pc, cloud */
    val where: String = "pc",
    val key: String = "",
    val url: String = "",
    val who: String = "",
    val model: String = "",
    val effort: String = "",
    val steps: List<WorkStep> = emptyList(),
    val note: String = "",
    val question: String = "",
    val last: String = "",
    val outputs: List<WorkOut> = emptyList(),
    val why: String = "",
    val step: String = "",
    val stateAt: Long = 0,
    val asking: Boolean = false,
)
@Serializable
data class Rule(val id: String, val text: String = "")
@Serializable
data class Project(
    val id: String,
    val name: String = "",
    val goal: String = "",
    val folder: String = "",
    val repo: Boolean = false,
    val leadKey: String = "",
    val leadAccount: String = "",
    val where: String = "pc",
    val worker: Worker = Worker(),
    val memory: List<Rule> = emptyList(),
    val words: String = "",
    val archived: Boolean = false,
    /** the helper agents of its lead chat that work now, by name */
    val helpers: List<String> = emptyList(),
    @Serializable(with = WorkTasks::class) val tasks: List<WorkTask> = emptyList(),
)
object WorkTasks : Lenient<WorkTask>(WorkTask.serializer())
object Projects : Lenient<Project>(Project.serializer())
@Serializable
data class ProjectsEvent(@Serializable(with = Projects::class) val projects: List<Project> = emptyList())

/** One setting of the PC, in the PC's own words. [type]: switch, choice, number, text. */
@Serializable
data class SettingRow(
    val id: String,
    val section: String = "",
    val label: String = "",
    val type: String = "",
    val value: JsonPrimitive = JsonPrimitive(""),
    val options: List<Named> = emptyList(),
    val min: Int = 0,
    val max: Int = 0,
    val unit: String = "",
    val under: String = "",
)
object SettingRows : Lenient<SettingRow>(SettingRow.serializer())
@Serializable
data class SettingsReply(@Serializable(with = SettingRows::class) val rows: List<SettingRow> = emptyList())

@Serializable
data class KeyEvent(val from: String, val to: String)

@Serializable
data class ItemsEvent(val key: String, @Serializable(with = Items::class) val upsert: List<Item> = emptyList())

@Serializable
data class LiveEvent(val key: String, val live: Live? = null, val background: List<Task>? = null, val memory: Memory? = null, val todo: Todo? = null)

@Serializable
data class QueueEvent(val key: String, val queue: List<Queued> = emptyList())

@Serializable
data class ResetEvent(val key: String)

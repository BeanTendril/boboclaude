package app.tasmeer.multi.ui

import android.content.ClipData
import android.content.Context
import android.text.format.DateUtils
import androidx.annotation.StringRes
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.platform.toClipEntry
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.tasmeer.multi.R
import app.tasmeer.multi.core.Account
import app.tasmeer.multi.core.Limit
import app.tasmeer.multi.core.LinkState
import app.tasmeer.multi.core.Problem
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Letters and hues, worked out as src/ui/token.js and src/ui/monogram.js do it, so one account and one project look the same on both. */
object Marks {
    fun accountInitials(name: String): String {
        val p = Regex("[A-Za-z0-9]+").findAll(name.substringBefore('@')).map { it.value }.toList()
        return (if (p.size >= 2) "${p[0][0]}${p[1][0]}" else (p.firstOrNull() ?: "?").take(2)).uppercase()
    }

    /** 1 up to [hues]-1. Hue 0 is the desktop's main account; the contract does not say which one that is. */
    fun accountHue(id: String, hues: Int): Int {
        var h = 0
        for (ch in id) h = h * 31 + ch.code
        return 1 + (h.toUInt() % (hues - 1).toUInt()).toInt()
    }

    fun projectInitials(name: String): String {
        val w = name.replace(Regex("(\\p{Ll})(\\p{Lu})"), "$1 $2").split(Regex("[^\\p{L}\\p{N}]+")).filter { it.isNotEmpty() }
        return when (w.size) { 0 -> "?"; 1 -> w[0].take(2); else -> "${w[0][0]}${w[1][0]}" }.uppercase()
    }

    fun projectHue(name: String): Int {
        var h = 0x811c9dc5.toInt()
        for (ch in name.lowercase()) h = (h xor ch.code) * 0x01000193
        return (h.toUInt() % 8u).toInt()
    }
}

@Composable
private fun hue(a: Account): Color = when (a.engine) { "codex" -> tm.codex; "antigravity", "gemini" -> tm.gemini; else -> tm.claude }.let { it[Marks.accountHue(a.id, it.size)] }

fun Account.fiveHour(): Limit? = limits.find { it.id == "5h" } ?: limits.firstOrNull()

@Composable
fun limitColor(left: Int?): Color = when { left == null -> tm.fg3; left <= 10 -> tm.err; left <= 30 -> tm.warn; else -> tm.fg2 }

/**
 * The seat token, the app's signature: an account's own colour and initials in a ring that shows how much of its 5-hour limit is
 * left. It says nothing to TalkBack; the account's name always stands beside it.
 */
@Composable
fun SeatToken(a: Account?, size: Dp = 20.dp, busy: Boolean = false, modifier: Modifier = Modifier) {
    val gap = if (size > 40.dp) 3.dp else 2.dp
    val stroke = if (size > 40.dp) 2.5.dp else 1.75.dp
    val left = a?.fiveHour()?.leftPct
    val sweep by animateFloatAsState((left ?: 0) / 100f, tween(500), label = "ring")
    val turn = if (busy) rememberInfiniteTransition(label = "busy").animateFloat(0f, 360f, infiniteRepeatable(tween(1100, easing = LinearEasing)), label = "turn").value else 0f
    val ring = limitColor(left); val track = tm.line2
    Box(modifier.size(size + (gap + stroke) * 2).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
        Canvas(Modifier.matchParentSize()) {
            val s = stroke.toPx(); val at = Offset(s / 2, s / 2); val area = Size(this.size.width - s, this.size.height - s)
            if (left != null || busy) drawArc(track, 0f, 360f, false, at, area, style = Stroke(s))
            if (busy) drawArc(ring, turn - 90, 80f, false, at, area, style = Stroke(s, cap = StrokeCap.Round))
            else if (left != null) drawArc(ring, -90f, 360 * sweep, false, at, area, style = Stroke(s, cap = StrokeCap.Round))
        }
        Box(Modifier.size(size).clip(RoundedCornerShape(size * 0.29f)).background(if (a == null) tm.fg3 else hue(a)), contentAlignment = Alignment.Center) {
            // the letters belong to the square, so they do not grow with the font size
            Text(a?.let { Marks.accountInitials(it.label.ifEmpty { it.id }) } ?: "?", color = tm.tokenInk, maxLines = 1, softWrap = false, style = TextStyle(fontWeight = FontWeight.W600, fontSize = fixed(size.value * 0.42f), lineHeight = fixed(size.value * 0.5f)))
        }
    }
}

@Composable
private fun fixed(dp: Float) = with(LocalDensity.current) { dp.dp.toSp() }

/** The project badge: two letters in the project's own hue. */
@Composable
fun ProjectBadge(name: String) {
    val c = tm.mono[Marks.projectHue(name)]
    Box(Modifier.size(18.dp).clip(RoundedCornerShape(4.dp)).background(c.copy(alpha = 0.16f)).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
        Text(Marks.projectInitials(name), color = c, maxLines = 1, softWrap = false, style = Type.code.copy(fontWeight = FontWeight.W600, fontSize = fixed(9.5f), lineHeight = fixed(12f)))
    }
}

/** 48 dp to touch, a thin 20 dp icon to look at. */
@Composable
fun IconAction(icon: ImageVector, @StringRes label: Int, modifier: Modifier = Modifier, enabled: Boolean = true, tint: Color = tm.fg2, onClick: () -> Unit) {
    val words = stringResource(label)
    Box(
        modifier.size(48.dp).clip(CircleShape).clickable(enabled = enabled, role = Role.Button, onClickLabel = null, onClick = onClick).semantics { contentDescription = words },
        contentAlignment = Alignment.Center,
    ) { Icon(icon, null, Modifier.size(20.dp), tint = if (enabled) tint else tm.fg3.copy(alpha = 0.5f)) }
}

/** The one filled button. */
@Composable
fun MainButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) = Box(
    modifier.heightIn(min = 48.dp).clip(RoundedCornerShape(12.dp)).background(if (enabled) tm.invert else tm.sel).clickable(enabled = enabled, role = Role.Button, onClick = onClick).padding(horizontal = 20.dp, vertical = 12.dp),
    contentAlignment = Alignment.Center,
) { Text(text, color = if (enabled) tm.onInvert else tm.fg3, style = Type.row.copy(fontWeight = FontWeight.W600)) }

@Composable
fun QuietButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, danger: Boolean = false, onClick: () -> Unit) = Box(
    modifier.heightIn(min = 48.dp).clip(RoundedCornerShape(12.dp)).border(1.dp, tm.line2, RoundedCornerShape(12.dp)).clickable(enabled = enabled, role = Role.Button, onClick = onClick).padding(horizontal = 16.dp, vertical = 10.dp),
    contentAlignment = Alignment.Center,
) { Text(text, color = if (!enabled) tm.fg3 else if (danger) tm.err else tm.fg, style = Type.control.copy(fontWeight = FontWeight.W500)) }

/** Top bars stand clear of the status bar and of a notch at the side. */
val barInsets: WindowInsets @Composable get() = WindowInsets.systemBars.union(WindowInsets.displayCutout)

@Composable
fun TopBar(modifier: Modifier = Modifier, content: @Composable RowScope.() -> Unit) = Row(
    modifier.fillMaxWidth().windowInsetsPadding(barInsets.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)).heightIn(min = 56.dp).padding(horizontal = 4.dp),
    verticalAlignment = Alignment.CenterVertically, content = content,
)

@Composable
fun SectionTitle(text: String, count: Int? = null) = Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 18.dp, bottom = 6.dp).semantics { heading() }, verticalAlignment = Alignment.CenterVertically) {
    Text(text, Modifier.weight(1f), color = tm.fg2, style = Type.control.copy(fontWeight = FontWeight.W500))
    if (count != null) Text("$count", color = tm.fg3, style = Type.meta)
}

@Composable
fun Dot(color: Color, size: Dp = 8.dp) = Box(Modifier.size(size).clip(CircleShape).background(color))

/** A helper agent that works inside a reply. It has no chat of its own to open. */
@Composable
fun HelperLine(name: String, modifier: Modifier = Modifier) = Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    WorkingBars()
    Text(name, Modifier.weight(1f), color = tm.fg2, style = Type.control, maxLines = 1, overflow = TextOverflow.Ellipsis)
}

/** Three bars that move while something works, and never else. */
@Composable
fun WorkingBars(modifier: Modifier = Modifier) {
    val t = rememberInfiniteTransition(label = "bars").animateFloat(0f, 1f, infiniteRepeatable(tween(1000, easing = LinearEasing)), label = "t").value
    val c = tm.fg2
    Canvas(modifier.size(14.dp)) {
        val w = size.width / 5
        for (i in 0..2) {
            val h = size.height * (0.35f + 0.6f * kotlin.math.abs(kotlin.math.sin((t + i * 0.22f) * Math.PI)).toFloat())
            drawRoundRect(c, Offset(i * 2 * w, size.height - h), Size(w, h), CornerRadius(w / 2))
        }
    }
}

/** A thin strip under the bar while there is no connection. It waits a moment, so a short break does not make the screen jump. */
@Composable
fun LinkStrip(link: LinkState, onRetry: () -> Unit) {
    var show by remember { mutableStateOf(false) }
    val away = link !is LinkState.Online
    LaunchedEffect(away) { if (away) { delay(700); show = true } else show = false }
    if (!show) return
    val text = stringResource(
        when {
            link is LinkState.Waiting && link.tooManyTries -> R.string.link_too_many
            link is LinkState.Waiting && link.problem == Problem.Certificate -> R.string.link_certificate
            link is LinkState.Waiting && link.problem == Problem.NotTasmeer -> R.string.link_not_tasmeer
            link is LinkState.Waiting -> R.string.link_waiting
            link is LinkState.Refused -> R.string.link_version
            else -> R.string.link_connecting
        },
    )
    Row(
        Modifier.fillMaxWidth().background(tm.bubble).then(if (link is LinkState.Refused) Modifier.clickable(onClick = onRetry) else Modifier)
            .padding(horizontal = 20.dp, vertical = 7.dp).semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) { Dot(tm.warn); Text(text, color = tm.fg2, style = Type.meta) }
}

/** One limit: its name, a bar of what is left, the number, and when it starts anew. Wide: the bar has a line of its own. */
@Composable
fun LimitLine(l: Limit, modifier: Modifier = Modifier, wide: Boolean = false) {
    val left = l.leftPct
    val c = limitColor(left)
    val now by rememberNow()
    val quiet = left == null || left > 30
    val name = when (l.id) { "5h" -> stringResource(R.string.limit_5h); "week" -> stringResource(R.string.limit_week); else -> l.label.ifEmpty { l.id } }
    val value = if (left == null) stringResource(R.string.limit_unknown) else stringResource(R.string.limit_left, left)
    val resets = if (l.resetsAt > now) stringResource(R.string.limit_resets, moment(LocalContext.current, l.resetsAt, now)) else null
    val words = if (resets == null) value else "$value, $resets"
    val track = tm.line2
    val bar: @Composable (Modifier) -> Unit = { m ->
        Canvas(m.height(4.dp)) {
            val r = CornerRadius(size.height / 2)
            drawRoundRect(track, cornerRadius = r)
            if (left != null) drawRoundRect(c, size = Size(size.width * left / 100f, size.height), cornerRadius = r)
        }
    }
    val space = Arrangement.spacedBy(8.dp)
    if (wide) Column(modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(horizontalArrangement = space) {
            Text(name, color = if (quiet) tm.fg2 else c, style = Type.meta)
            Text(words, Modifier.weight(1f), color = if (quiet) tm.fg3 else c, style = Type.meta, textAlign = TextAlign.End)
        }
        bar(Modifier.fillMaxWidth())
    } else Row(modifier.semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = space) {
        Text(name, color = if (quiet) tm.fg2 else c, style = Type.meta)
        bar(Modifier.width(40.dp))
        Text(words, color = if (quiet) tm.fg3 else c, style = Type.meta)
    }
}

/** The time, once every half minute: for "3 min" and "resets at". */
@Composable
fun rememberNow(every: Long = 30_000) = remember { mutableLongStateOf(System.currentTimeMillis()) }.also { s -> LaunchedEffect(Unit) { while (true) { delay(every); s.longValue = System.currentTimeMillis() } } }

/** "14:05" today, "Sat 1:08" within a week, else the date. */
fun moment(context: Context, at: Long, now: Long): String {
    val time = DateUtils.FORMAT_SHOW_TIME
    return DateUtils.formatDateTime(
        context, at,
        when {
            DateUtils.isToday(at) -> time
            kotlin.math.abs(at - now) < 6 * DateUtils.DAY_IN_MILLIS -> time or DateUtils.FORMAT_SHOW_WEEKDAY or DateUtils.FORMAT_ABBREV_WEEKDAY
            else -> time or DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_ABBREV_MONTH
        },
    )
}

/** How long ago, as short as the desktop's list writes it. */
@Composable
fun ago(at: Long): String {
    val now by rememberNow()
    val min = ((now - at) / 60_000).coerceAtLeast(0).toInt()
    val r = LocalResources.current
    return when {
        at <= 0 -> ""
        min < 1 -> r.getString(R.string.ago_now)
        min < 60 -> r.getString(R.string.ago_min, min)
        min < 24 * 60 -> r.getString(R.string.ago_hours, min / 60)
        min < 7 * 24 * 60 -> r.getString(R.string.ago_days, min / 1440)
        else -> DateUtils.formatDateTime(LocalContext.current, at, DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_ABBREV_MONTH or DateUtils.FORMAT_NO_YEAR)
    }
}

/** Copies words; Android 13 and later shows by itself that it did. */
@Composable
fun rememberCopy(): (String) -> Unit {
    val board = LocalClipboard.current; val scope = rememberCoroutineScope()
    return remember(board) { { text -> scope.launch { board.setClipEntry(ClipData.newPlainText("", text).toClipEntry()) } } }
}

@Composable
fun effortName(id: String): String = when (id) {
    "low" -> stringResource(R.string.effort_low)
    "medium" -> stringResource(R.string.effort_medium)
    "high" -> stringResource(R.string.effort_high)
    "xhigh" -> stringResource(R.string.effort_xhigh)
    "max" -> stringResource(R.string.effort_max)
    else -> id
}
fun modelName(a: Account?, id: String): String = a?.models?.find { it.id == id }?.label?.ifEmpty { null } ?: id

/** One choice in a sheet. */
@Composable
fun ChoiceRow(text: String, on: Boolean, enabled: Boolean = true, under: String? = null, lead: (@Composable () -> Unit)? = null, onClick: () -> Unit) = Row(
    Modifier.fillMaxWidth().padding(horizontal = 8.dp).clip(RoundedCornerShape(12.dp)).background(if (on) tm.sel else Color.Transparent)
        .clickable(enabled = enabled, role = Role.RadioButton, onClick = onClick).semantics { this.selected = on }.heightIn(min = 52.dp).padding(horizontal = 12.dp, vertical = 8.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    if (lead != null) { lead(); Spacer(Modifier.width(12.dp)) }
    Column(Modifier.weight(1f)) {
        Text(text, color = if (enabled) tm.fg else tm.fg3, style = Type.row.copy(fontWeight = if (on) FontWeight.W500 else FontWeight.W400), maxLines = 2, overflow = TextOverflow.Ellipsis)
        if (under != null) Text(under, color = tm.fg3, style = Type.meta)
    }
    if (on) Icon(Icons.check, null, Modifier.size(18.dp), tint = tm.fg)
}

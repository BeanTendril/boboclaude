package app.tasmeer.multi.ui.visual

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.RangeSlider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.tasmeer.multi.R
import app.tasmeer.multi.core.Wire
import app.tasmeer.multi.ui.IconAction
import app.tasmeer.multi.ui.Icons
import app.tasmeer.multi.ui.QuietButton
import app.tasmeer.multi.ui.TopBar
import app.tasmeer.multi.ui.Type
import app.tasmeer.multi.ui.barInsets
import app.tasmeer.multi.ui.tm

fun pack(c: Choice) = Wire.encodeToString(Choice.serializer(), c)
fun unpack(s: String?) = try { s?.let { Wire.decodeFromString(Choice.serializer(), it) } ?: Choice() } catch (_: IllegalArgumentException) { Choice() }
val ChoiceSaver = Saver<Choice, String>({ pack(it) }, { unpack(it) })

@Composable private fun rememberSay() = LocalConfiguration.current.locales[0].let { l -> remember(l) { Say(l) } }

/** What TalkBack reads for a drawing: what it is, what it says, and its values; past [most] of them only how many more there are. */
@Composable
fun described(v: Visual, shown: List<List<IndexedValue<Point>>>?, most: Int = 40): String {
    val say = rememberSay()
    val kind = stringResource(when (v.chart?.kind) { Kind.bar -> R.string.kind_bar; Kind.line -> R.string.kind_line; Kind.area -> R.string.kind_area; Kind.scatter -> R.string.kind_scatter; Kind.pie -> R.string.kind_pie; null -> R.string.kind_flow })
    val c = v.chart; val all: Int; val values: List<String>
    if (c != null && shown != null) {
        all = shown.sumOf { it.size }; var room = most
        values = shown.mapIndexedNotNull { i, s -> s.take(room).takeIf { it.isNotEmpty() }?.also { room -= it.size }?.joinToString(", ") { (_, p) -> say.x(c, p) + " " + say.y(c, p) }?.let { if (c.series[i].name.isEmpty()) it else c.series[i].name + ": " + it } }
    } else {
        val f = v.flow!!; val names = f.nodes.associate { it.id to it.label }; all = f.edges.size
        values = if (all == 0) f.nodes.take(most).map { it.label } else f.edges.take(most).map { e -> stringResource(R.string.flow_step, names.getValue(e.from), names.getValue(e.to)) + if (e.label.isEmpty()) "" else " (${e.label})" }
    }
    val rest = if (all > most) pluralStringResource(R.plurals.more_values, all - most, all - most) else null
    return (listOf(kind, v.title, v.summary) + values + listOfNotNull(rest)).filter { it.isNotEmpty() }.joinToString(". ") { it.trimEnd('.') }
}

/** The question for a picked value, in the words of the file or in ours. */
@Composable
private fun question(v: Visual, pick: Pick): String {
    val c = v.chart!!; val s = c.series[pick.series]; val p = s.points[pick.point]; val say = rememberSay()
    val name = s.name.ifEmpty { c.yLabel }.ifEmpty { v.title }.ifEmpty { stringResource(R.string.the_value) }
    return if (v.ask.isNotEmpty()) fill(v.ask, name, say.x(c, p), say.number(p.y)) else fill(stringResource(R.string.ask_default), name, say.x(c, p), say.y(c, p))
}

private fun Visual.valid(p: Pick?, shown: List<List<IndexedValue<Point>>>) = p?.takeIf { q -> shown.getOrNull(q.series)?.any { it.index == q.point } == true }

/** The drawing with its legend, its controls and the picked value: the same in the chat and in full screen. */
@Composable
fun ChartBody(v: Visual, state: MutableState<Choice>, chart: Modifier, zoom: Zoom?, onAsk: ((String) -> Unit)?) {
    val c = v.chart!!; var choice by state; val shown = remember(v, choice.tags, choice.ends) { v.shown(choice) }; val pick = v.valid(choice.pick, shown)
    val words = described(v, shown)
    val top = if (c.unit.isEmpty()) c.yLabel else if (c.yLabel.isEmpty()) c.unit else "${c.yLabel} (${c.unit})"
    if (top.isNotEmpty() || zoom != null) Row(verticalAlignment = Alignment.CenterVertically) { Text(top, Modifier.weight(1f), color = tm.fg2, style = Type.meta); if (zoom != null) ZoomButtons(zoom) }
    val slices = if (c.kind == Kind.pie) remember(shown) { slices(shown[0], c.series[0].points.size) } else emptyList()
    Box(chart, contentAlignment = Alignment.Center) {
        if (shown.all { it.isEmpty() } || (c.kind == Kind.pie && slices.isEmpty())) Text(stringResource(R.string.nothing_matches), color = tm.fg2, style = Type.control)
        else {
            ChartView(c, shown, pick, { choice = choice.copy(pick = it) }, Modifier.fillMaxSize().testTag("chart").semantics { contentDescription = words; role = Role.Image }, zoom)
        }
    }
    if (c.xLabel.isNotEmpty() && c.kind != Kind.pie) Text(c.xLabel, Modifier.fillMaxWidth(), color = tm.fg2, style = Type.meta, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    Legend(c, slices)
    Controls(v, choice) { choice = it }
    if (pick != null) Picked(v, shown, pick, { choice = choice.copy(pick = it) }, onAsk)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Legend(c: Chart, slices: List<Slice>) {
    val looks = looks(maxOf(c.series.size, 8)); val say = rememberSay()
    if (c.kind != Kind.pie && c.series.size < 2) return
    FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (c.kind == Kind.pie) slices.forEach { s ->
            val name = s.at?.let { say.x(c, c.series[0].points[it]) } ?: pluralStringResource(R.plurals.others, s.count, s.count)
            LegendItem(name + "  " + say.number(Math.round(s.share * 1000) / 10.0) + "%", if (s.look < 0) Look(tm.fg3, 0, 0) else looks[s.look], c.kind)
        } else c.series.forEachIndexed { i, s -> LegendItem(s.name.ifEmpty { stringResource(R.string.series_n, i + 1) }, looks[i], c.kind) }
    }
}
@Composable
private fun LegendItem(text: String, l: Look, kind: Kind) = Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) { Key(l, kind); Text(text, color = tm.fg2, style = Type.meta, maxLines = 1, overflow = TextOverflow.Ellipsis) }

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
private fun Controls(v: Visual, choice: Choice, onChange: (Choice) -> Unit) {
    if (v.controls.isEmpty()) return
    val c = v.chart!!; val say = rememberSay()
    Column(Modifier.padding(top = 10.dp)) {
        v.controls.forEachIndexed { i, k ->
            when (k) {
                is Filter -> {
                    val name = k.label.ifEmpty { k.tag }; val tags = remember(v, k) { v.tagsOf(k) }
                    Text(name, Modifier.padding(bottom = 6.dp), color = tm.fg2, style = Type.meta)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        item { Chip(stringResource(R.string.filter_all), name, i !in choice.tags) { onChange(choice.copy(tags = choice.tags - i)) } }
                        items(tags) { t -> Chip(t, name, choice.tags[i] == t) { onChange(choice.copy(tags = choice.tags + (i to t))) } }
                    }
                }
                is Range -> {
                    val name = k.label.ifEmpty { if (k.onX) c.xLabel else c.yLabel }; val (lo, hi) = remember(v, k) { v.endsOf(k) }
                    val now = choice.ends[i] ?: listOf(lo, hi); val time = k.onX && c.xType == XType.time
                    fun word(d: Double) = if (time) say.time(d) else say.number(d) + if (k.onX || c.unit.isEmpty()) "" else " " + c.unit
                    val from = word(now[0]); val to = word(now[1])
                    Row(verticalAlignment = Alignment.CenterVertically) { Text(name, Modifier.weight(1f), color = tm.fg2, style = Type.meta); Text("$from - $to", color = tm.fg, style = Type.meta) }
                    if (lo < hi) {
                        val axis = Axis(lo, hi, emptyList())
                        // the very ends are the ends of the data, not what a slider's fraction makes of them
                        fun at(f: Float) = if (f <= 0f) lo else if (f >= 1f) hi else lo * (1 - f.toDouble()) + hi * f.toDouble()
                        RangeSlider(
                            axis.share(now[0]).coerceIn(0f, 1f)..axis.share(now[1]).coerceIn(0f, 1f),
                            { r -> onChange(choice.copy(ends = if (r.start <= 0f && r.endInclusive >= 1f) choice.ends - i else choice.ends + (i to listOf(at(r.start), at(r.endInclusive))))) },
                            Modifier.testTag("range-$i").semantics { contentDescription = "$name: $from - $to" },
                            startThumb = { Thumb() }, endThumb = { Thumb() },
                            track = { SliderDefaults.Track(it, Modifier.height(4.dp), colors = SliderDefaults.colors(activeTrackColor = tm.fg, inactiveTrackColor = tm.line2), drawStopIndicator = null, thumbTrackGapSize = 0.dp) },
                        )
                    }
                }
            }
        }
        if (!choice.all) QuietButton(stringResource(R.string.show_all), Modifier.padding(top = 4.dp).testTag("show-all")) { onChange(Choice(pick = choice.pick)) }
    }
}

@Composable private fun Thumb() = Box(Modifier.size(20.dp).background(tm.fg, CircleShape))

@Composable
private fun Chip(text: String, group: String, on: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    Box(Modifier.heightIn(min = 48.dp).clip(shape).background(if (on) tm.invert else tm.bg).border(1.dp, if (on) tm.invert else tm.line2, shape).clickable(role = Role.RadioButton, onClick = onClick).semantics { selected = on; contentDescription = "$group: $text" }.padding(horizontal = 14.dp, vertical = 8.dp), contentAlignment = Alignment.Center) {
        Text(text, color = if (on) tm.onInvert else tm.fg, style = Type.control, maxLines = 1)
    }
}

@Composable
private fun Picked(v: Visual, shown: List<List<IndexedValue<Point>>>, pick: Pick, onPick: (Pick?) -> Unit, onAsk: ((String) -> Unit)?) {
    val c = v.chart!!; val s = c.series[pick.series]; val p = s.points[pick.point]; val say = rememberSay(); val look = if (c.kind == Kind.pie) null else looks(maxOf(c.series.size, 8))[pick.series]
    val all = remember(shown) { shown.flatMapIndexed { i, l -> l.map { Pick(i, it.index) } } }; val at = all.indexOf(pick); val ask = question(v, pick)
    val shape = RoundedCornerShape(12.dp)
    Column(Modifier.padding(top = 10.dp).fillMaxWidth().clip(shape).background(tm.bubble).padding(start = 14.dp, end = 4.dp, top = 4.dp, bottom = 10.dp).testTag("picked")) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f).semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (look != null && c.series.size > 1) Key(look, c.kind)
                    Text(listOf(s.name, say.x(c, p)).filter { it.isNotEmpty() }.joinToString(", "), color = tm.fg2, style = Type.meta)
                }
                Text(say.y(c, p), color = tm.fg, style = Type.title)
            }
            IconAction(Icons.back, R.string.value_before, enabled = at > 0) { onPick(all[at - 1]) }
            IconAction(Icons.right, R.string.value_next, Modifier.testTag("value-next"), enabled = at < all.size - 1) { onPick(all[at + 1]) }
            IconAction(Icons.close, R.string.close) { onPick(null) }
        }
        if (p.note.isNotEmpty()) Text(p.note, Modifier.padding(end = 10.dp), color = tm.fg, style = Type.control)
        if (p.tags.isNotEmpty()) Text(p.tags.entries.joinToString(", ") { it.key + ": " + it.value }, Modifier.padding(end = 10.dp), color = tm.fg3, style = Type.meta)
        if (onAsk != null) QuietButton(stringResource(R.string.ask_about), Modifier.padding(top = 8.dp).testTag("ask-about")) { onAsk(ask) }
    }
}

/** A visual with the whole screen to itself. */
@Composable
fun VisualScreen(v: Visual, state: MutableState<Choice>, onAsk: ((String) -> Unit)?, onBack: () -> Unit, bar: @Composable () -> Unit = {}) = Column(Modifier.fillMaxSize().background(tm.bg)) {
    var table by rememberSaveable { mutableStateOf(false) }; val zoom = remember { Zoom() }
    TopBar {
        IconAction(Icons.back, R.string.back, Modifier.testTag("back"), onClick = onBack)
        Text(v.title.ifEmpty { stringResource(R.string.visual_plain) }, Modifier.weight(1f).semantics { heading() }, color = tm.fg, style = Type.row.copy(fontWeight = FontWeight.W600), maxLines = 1, overflow = TextOverflow.Ellipsis)
        IconAction(if (table) Icons.chart else Icons.list, if (table) R.string.show_drawing else R.string.show_values, Modifier.testTag("values")) { table = !table }
        bar()
    }
    Box(Modifier.weight(1f).fillMaxWidth().windowInsetsPadding(barInsets.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom))) {
        if (table) Values(v, state.value) { state.value = state.value.copy(pick = it); table = false; zoom.by(0f) }
        else if (v.flow != null) {
            val words = described(v, null)
            FlowView(v.flow, null, Modifier.fillMaxSize().padding(8.dp).semantics { contentDescription = words; role = Role.Image }, zoom); ZoomButtons(zoom, Modifier.align(Alignment.TopEnd))
        } else androidx.compose.foundation.layout.BoxWithConstraints {
            // the drawing takes what the rest leaves; with large letters or on its side the whole page scrolls instead
            val room = maxHeight
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp)) {
                Text(v.summary, Modifier.padding(bottom = 8.dp), color = tm.fg2, style = Type.control)
                ChartBody(v, state, Modifier.fillMaxWidth().heightIn(min = 240.dp, max = maxOf(240.dp, room * .55f)), zoom, onAsk)
            }
        }
    }
}

/** Every value as a line of words: for TalkBack, and for whoever wants the numbers. */
@Composable
private fun Values(v: Visual, choice: Choice, onPick: (Pick) -> Unit) = LazyColumn(Modifier.fillMaxSize().testTag("value-list")) {
    item { Text(v.summary, Modifier.padding(horizontal = 20.dp, vertical = 8.dp), color = tm.fg2, style = Type.control) }
    val c = v.chart
    if (c != null) v.shown(choice).forEachIndexed { i, s ->
        if (c.series[i].name.isNotEmpty() && s.isNotEmpty()) item { Text(c.series[i].name, Modifier.padding(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 4.dp).semantics { heading() }, color = tm.fg, style = Type.control.copy(fontWeight = FontWeight.W600)) }
        items(s) { (k, p) ->
            val say = rememberSay()
            Row(Modifier.fillMaxWidth().clickable { onPick(Pick(i, k)) }.heightIn(min = 48.dp).padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Column(Modifier.weight(1f)) { Text(say.x(c, p), color = tm.fg, style = Type.control); if (p.note.isNotEmpty()) Text(p.note, color = tm.fg3, style = Type.meta) }
                Text(say.y(c, p), color = tm.fg, style = Type.control)
            }
        }
    } else {
        val names = v.flow!!.nodes.associate { it.id to it.label }; val lonely = v.flow.nodes.filter { n -> v.flow.edges.none { it.from == n.id || it.to == n.id } }
        items(v.flow.edges) { e -> Text(stringResource(R.string.flow_step, names.getValue(e.from), names.getValue(e.to)) + if (e.label.isEmpty()) "" else " (${e.label})", Modifier.padding(horizontal = 20.dp, vertical = 8.dp), color = tm.fg, style = Type.control) }
        items(lonely) { n -> Text(n.label, Modifier.padding(horizontal = 20.dp, vertical = 8.dp), color = tm.fg, style = Type.control) }
    }
}

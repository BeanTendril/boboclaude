package app.tasmeer.multi.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.tasmeer.multi.R
import org.commonmark.ext.gfm.strikethrough.Strikethrough
import org.commonmark.ext.gfm.strikethrough.StrikethroughExtension
import org.commonmark.ext.gfm.tables.TableBlock
import org.commonmark.ext.gfm.tables.TableCell
import org.commonmark.ext.gfm.tables.TableRow
import org.commonmark.ext.gfm.tables.TablesExtension
import org.commonmark.node.BlockQuote
import org.commonmark.node.BulletList
import org.commonmark.node.Code
import org.commonmark.node.Emphasis
import org.commonmark.node.FencedCodeBlock
import org.commonmark.node.HardLineBreak
import org.commonmark.node.Heading
import org.commonmark.node.HtmlBlock
import org.commonmark.node.HtmlInline
import org.commonmark.node.Image
import org.commonmark.node.IndentedCodeBlock
import org.commonmark.node.Link
import org.commonmark.node.ListItem
import org.commonmark.node.Node
import org.commonmark.node.OrderedList
import org.commonmark.node.Paragraph
import org.commonmark.node.SoftLineBreak
import org.commonmark.node.StrongEmphasis
import org.commonmark.node.ThematicBreak
import org.commonmark.parser.Parser

/**
 * Markdown as answers use it: read by commonmark-java, drawn here. Nothing in it is ever loaded or run: a picture is its
 * words, HTML is text, and only web and mail links open.
 */
object Markdown {
    private val parser: Parser = Parser.builder().extensions(listOf(TablesExtension.create(), StrikethroughExtension.create())).build()

    /** The top blocks, each drawn as a row of its own, so a long answer that still grows does not move what is being read. */
    fun blocks(text: String): List<Node> = parser.parse(text).children()

    fun safeLink(url: String) = url.takeIf { Regex("^(https?://|mailto:)", RegexOption.IGNORE_CASE).containsMatchIn(it) }
}

fun Node.children(): List<Node> = generateSequence(firstChild) { it.next }.toList()

@Composable
fun MarkdownText(text: String, modifier: Modifier = Modifier) = Column(modifier) { remember(text) { Markdown.blocks(text) }.forEach { MarkdownBlock(it) } }

@Composable
fun MarkdownBlock(n: Node, modifier: Modifier = Modifier) = SelectionContainer(modifier) { Block(n, Type.body.copy(color = tm.fg)) }

@Composable
private fun Block(n: Node, style: TextStyle, tight: Boolean = false) {
    val gap = Modifier.padding(vertical = if (tight) 1.dp else 5.dp)
    when (n) {
        is Paragraph -> Text(inline(n), gap, style = style)
        is Heading -> {
            val s = when (n.level) { 1 -> 20.sp; 2 -> 18.sp; 3 -> 16.5.sp; else -> 15.5.sp }
            Text(inline(n), Modifier.padding(top = 12.dp, bottom = 4.dp).semantics { heading() }, style = style.copy(fontSize = s, lineHeight = s * 1.35f, fontWeight = FontWeight.W600))
        }
        is FencedCodeBlock -> CodeBlock(n.literal.trimEnd('\n'), n.info.orEmpty().substringBefore(' '))
        is IndentedCodeBlock -> CodeBlock(n.literal.trimEnd('\n'), "")
        is BulletList -> Column(gap) { n.children().forEach { Entry("\u2022", it, style, n.isTight) } }
        is OrderedList -> Column(gap) { n.children().forEachIndexed { i, li -> Entry("${(n.markerStartNumber ?: 1) + i}.", li, style, n.isTight) } }
        is BlockQuote -> {
            val bar = tm.line2
            Column(gap.drawBehind { drawRect(bar, Offset.Zero, Size(3.dp.toPx(), size.height)) }.padding(start = 14.dp)) { n.children().forEach { Block(it, style.copy(color = tm.fg2)) } }
        }
        is ThematicBreak -> Box(Modifier.padding(vertical = 14.dp).fillMaxWidth().height(1.dp).background(tm.line2))
        is TableBlock -> Table(n, style)
        is HtmlBlock -> Text(n.literal, gap, style = style.copy(color = tm.fg2))
        else -> n.children().forEach { Block(it, style, tight) }
    }
}

@Composable
private fun Entry(mark: String, li: Node, style: TextStyle, tight: Boolean) {
    if (li !is ListItem) return
    Row(Modifier.padding(vertical = if (tight) 1.dp else 4.dp)) {
        Text(mark, Modifier.widthInMark(), style = style.copy(color = tm.fg3), textAlign = TextAlign.End, softWrap = false)
        Column(Modifier.padding(start = 8.dp).weight(1f)) { li.children().forEach { Block(it, style, tight = true) } }
    }
}
private fun Modifier.widthInMark() = this.then(Modifier.padding(top = 1.dp).heightIn(min = 1.dp).width(26.dp))

@Composable
fun CodeBlock(code: String, language: String) {
    val copy = rememberCopy()
    val shape = RoundedCornerShape(12.dp)
    Column(Modifier.padding(vertical = 6.dp).fillMaxWidth().clip(shape).background(tm.raise).border(1.dp, tm.line, shape)) {
        Row(Modifier.fillMaxWidth().padding(start = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(language.ifEmpty { stringResource(R.string.code) }, Modifier.weight(1f), color = tm.fg3, style = Type.meta)
            IconAction(Icons.copy, R.string.code_copy, tint = tm.fg3) { copy(code) }
        }
        Text(code, Modifier.horizontalScroll(rememberScrollState()).padding(start = 14.dp, end = 14.dp, bottom = 12.dp), color = tm.fg, style = Type.code, softWrap = false)
    }
}

/** A table as wide as its words need, that scrolls sideways inside its own box. Short cells never break. */
@Composable
private fun Table(t: TableBlock, style: TextStyle) {
    val rows = remember(t) { t.children().flatMap { part -> part.children().filterIsInstance<TableRow>() }.map { r -> r.children().filterIsInstance<TableCell>() } }
    val columns = rows.maxOfOrNull { it.size } ?: return
    val line = tm.line2
    Box(Modifier.padding(vertical = 6.dp).horizontalScroll(rememberScrollState())) {
        Layout(content = {
            for (r in rows) for (i in 0 until columns) {
                val cell = r.getOrNull(i)
                Text(
                    if (cell == null) AnnotatedString("") else inline(cell), Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                    style = style.copy(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = if (cell?.isHeader == true) FontWeight.W600 else FontWeight.W400),
                    textAlign = when (cell?.alignment) { TableCell.Alignment.RIGHT -> TextAlign.End; TableCell.Alignment.CENTER -> TextAlign.Center; else -> TextAlign.Start },
                )
            }
        }) { cells, _ ->
            val most = 260.dp.roundToPx()
            val widths = IntArray(columns) { c -> cells.filterIndexed { i, _ -> i % columns == c }.maxOf { it.maxIntrinsicWidth(Constraints.Infinity) }.coerceAtMost(most) }
            val placed = cells.mapIndexed { i, m -> m.measure(Constraints.fixedWidth(widths[i % columns])) }
            val heights = rows.indices.map { r -> (0 until columns).maxOf { placed[r * columns + it].height } }
            layout(widths.sum(), heights.sum()) {
                var y = 0
                for (r in rows.indices) { var x = 0; for (c in 0 until columns) { placed[r * columns + c].place(x, y); x += widths[c] }; y += heights[r] }
            }
        }
        Box(Modifier.matchParentSize().border(1.dp, line, RoundedCornerShape(8.dp)))
    }
}

@Composable
private fun inline(n: Node): AnnotatedString {
    val c = tm
    return remember(n, c) { buildAnnotatedString { n.children().forEach { put(it, c) } } }
}

private fun AnnotatedString.Builder.put(n: Node, c: Colors) {
    fun inside() = n.children().forEach { put(it, c) }
    when (n) {
        is org.commonmark.node.Text -> append(n.literal)
        is SoftLineBreak -> append(' ')
        is HardLineBreak -> append('\n')
        is Code -> withStyle(SpanStyle(fontFamily = FontFamily.Monospace, fontSize = 14.sp, background = c.bubble)) { append(n.literal) }
        is Emphasis -> withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { inside() }
        is StrongEmphasis -> withStyle(SpanStyle(fontWeight = FontWeight.W600)) { inside() }
        is Strikethrough -> withStyle(SpanStyle(textDecoration = TextDecoration.LineThrough)) { inside() }
        is Link -> {
            val url = Markdown.safeLink(n.destination)
            if (url == null) inside() else withLink(LinkAnnotation.Url(url, TextLinkStyles(SpanStyle(textDecoration = TextDecoration.Underline)))) { inside() }
        }
        is Image -> { append('['); inside(); append(']') }
        is HtmlInline -> append(n.literal)
        else -> inside()
    }
}

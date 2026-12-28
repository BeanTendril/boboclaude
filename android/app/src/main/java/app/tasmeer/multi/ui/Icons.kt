package app.tasmeer.multi.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/** One line-icon set for the whole app, the one of src/ui/icons.js: a 16 px grid, 1.5 px strokes, round ends. */
object Icons {
    private class P(val d: String, val fill: Boolean = false, val width: Float = 1.5f)

    private fun icon(name: String, vararg paths: P): Lazy<ImageVector> = lazy {
        ImageVector.Builder(name, 24.dp, 24.dp, 16f, 16f).apply {
            for (p in paths) addPath(
                addPathNodes(p.d), fill = if (p.fill) SolidColor(Color.Black) else null, stroke = if (p.width > 0) SolidColor(Color.Black) else null,
                strokeLineWidth = p.width, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
            )
        }.build()
    }

    val back by icon("back", P("M9.75 4.5L6.25 8l3.5 3.5"))
    val search by icon("search", P("M2.75 7.1a4.35 4.35 0 1 0 8.7 0a4.35 4.35 0 1 0 -8.7 0z"), P("M10.4 10.4l3.1 3.1"))
    val plus by icon("plus", P("M8 3.25v9.5M3.25 8h9.5"))
    val close by icon("close", P("M4.25 4.25l7.5 7.5M11.75 4.25l-7.5 7.5"))
    val more by icon("more", P("M2.85 8a0.9 0.9 0 1 0 1.8 0a0.9 0.9 0 1 0 -1.8 0z", fill = true), P("M7.1 8a0.9 0.9 0 1 0 1.8 0a0.9 0.9 0 1 0 -1.8 0z", fill = true), P("M11.35 8a0.9 0.9 0 1 0 1.8 0a0.9 0.9 0 1 0 -1.8 0z", fill = true))
    val copy by icon("copy", P("M7 5.25h5a1.75 1.75 0 0 1 1.75 1.75v5a1.75 1.75 0 0 1 -1.75 1.75h-5a1.75 1.75 0 0 1 -1.75 -1.75v-5a1.75 1.75 0 0 1 1.75 -1.75z"), P("M10.75 5.25V4a1.75 1.75 0 0 0-1.75-1.75H4A1.75 1.75 0 0 0 2.25 4v5A1.75 1.75 0 0 0 4 10.75h1.25"))
    val check by icon("check", P("M3.5 8.5l3 3 6-7"))
    val clip by icon("clip", P("M11.5 7.25L7.1 11.65a2.4 2.4 0 0 1-3.4-3.4l4.9-4.9a1.6 1.6 0 0 1 2.25 2.25L6.1 10.35a.8.8 0 0 1-1.15-1.15l4.15-4.15"))
    val send by icon("send", P("M8 12.75V3.5M3.75 7.5L8 3.25l4.25 4.25", width = 1.9f))
    val mic by icon("mic", P("M8 2.5a2 2 0 0 0-2 2v3.5a2 2 0 0 0 4 0V4.5a2 2 0 0 0-2-2z"), P("M4.25 7.75a3.75 3.75 0 0 0 7.5 0M8 11.5v2"))
    val stop by icon("stop", P("M6 4.5h4a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1 -1.5 1.5h-4a1.5 1.5 0 0 1 -1.5 -1.5v-4a1.5 1.5 0 0 1 1.5 -1.5z", fill = true, width = 0f))
    val refresh by icon("refresh", P("M13 7.5A5 5 0 1 1 11.5 4M13 2.75V5.5h-2.75"))
    val folder by icon("folder", P("M2.25 5A1.5 1.5 0 0 1 3.75 3.5h2.3l1.5 1.5h4.7A1.5 1.5 0 0 1 13.75 6.5v5a1.5 1.5 0 0 1-1.5 1.5h-8.5a1.5 1.5 0 0 1-1.5-1.5z"))
    val file by icon("file", P("M4 2.25h4.75L12 5.5v8.25H4z"), P("M8.75 2.25V5.5H12"))
    val compose by icon("compose", P("M10.75 2.75l2.5 2.5-7.5 7.5H3.25v-2.5z"), P("M9.25 4.25l2.5 2.5"))
    val down by icon("down", P("M4.5 6.25L8 9.75l3.5-3.5"))
    val right by icon("right", P("M6.25 4.5L9.75 8l-3.5 3.5"))
    val up by icon("up", P("M4.5 9.75L8 6.25l3.5 3.5"))
    val pin by icon("pin", P("M6 2.5h4M6.75 2.5l-.35 3.6L4.25 8.5h7.5L9.6 6.1 9.25 2.5M8 8.5v5"))
    val alert by icon("alert", P("M8 2.5l6 10.5H2z"), P("M8 6.5v3M8 11.25v.01"))
    val clock by icon("clock", P("M2.5 8a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0z"), P("M8 4.75V8l2.25 1.5"))
    val pc by icon("pc", P("M3.75 3h8.5a1.5 1.5 0 0 1 1.5 1.5v4.75a1.5 1.5 0 0 1 -1.5 1.5h-8.5a1.5 1.5 0 0 1 -1.5 -1.5v-4.75a1.5 1.5 0 0 1 1.5 -1.5z"), P("M8 10.75v2.5M5.75 13.25h4.5"))
    val trash by icon("trash", P("M3 4.5h10M6.25 4.5V3.25h3.5V4.5M4.25 4.5l.6 8.1a1 1 0 0 0 1 .9h4.3a1 1 0 0 0 1-.9l.6-8.1M6.75 7v4M9.25 7v4"))
    val settings by icon("settings", P("M2.5 4.75h5.5M11.5 4.75h2M2.5 11.25h2M8 11.25h5.5"), P("M8 4.75a1.75 1.75 0 1 0 3.5 0a1.75 1.75 0 1 0 -3.5 0z"), P("M4.5 11.25a1.75 1.75 0 1 0 3.5 0a1.75 1.75 0 1 0 -3.5 0z"))
    val undo by icon("undo", P("M2.75 12.5v-1.25A3.75 3.75 0 0 1 6.5 7.5h6.25M9.75 4.5l3 3-3 3"))
    val picture by icon("picture", P("M4.25 3h7.5a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-7.5a2 2 0 0 1 -2 -2v-6a2 2 0 0 1 2 -2z"), P("M4.75 6.25a1 1 0 1 0 2 0a1 1 0 1 0 -2 0z"), P("M2.75 11.5l3.5-3 2.25 2 2-1.75 3 2.75"))
    val arrowDown by icon("arrowDown", P("M8 3v9.75M4.25 9L8 12.75 11.75 9"))
    val shield by icon("shield", P("M8 2.5l4.75 1.75v3.5c0 3-2.1 4.9-4.75 5.75-2.65-.85-4.75-2.75-4.75-5.75v-3.5z"))
    val minus by icon("minus", P("M3.25 8h9.5"))
    val expand by icon("expand", P("M9.5 2.75h3.75V6.5M13 3L9.25 6.75M6.5 13.25H2.75V9.5M3 13l3.75-3.75"))
    val outside by icon("outside", P("M6.5 3.5H4A1.25 1.25 0 0 0 2.75 4.75V12A1.25 1.25 0 0 0 4 13.25h7.25A1.25 1.25 0 0 0 12.5 12V9.5M9.25 2.75h4v4M13 3L7.5 8.5"))
    val save by icon("save", P("M8 2.75v7.5M4.75 7.25L8 10.5l3.25-3.25M2.75 11v1.25a1 1 0 0 0 1 1h8.5a1 1 0 0 0 1-1V11"))
    val list by icon("list", P("M5.75 4.25h7.5M5.75 8h7.5M5.75 11.75h7.5M2.85 4.25v.01M2.85 8v.01M2.85 11.75v.01"))
    val chart by icon("chart", P("M2.75 2.75v9.5a1 1 0 0 0 1 1h9.5M6 10.5V8M9 10.5V4.75M12 10.5V6.75"))
    val terminal by icon("terminal", P("M4.25 3h7.5a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-7.5a2 2 0 0 1 -2 -2v-6a2 2 0 0 1 2 -2z"), P("M5 6.5L7 8l-2 1.5M8.75 10h2.5"))
}

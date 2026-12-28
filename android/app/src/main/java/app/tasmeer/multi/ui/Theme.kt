package app.tasmeer.multi.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.foundation.text.selection.LocalTextSelectionColors
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/** The same colours as the window on the PC (Dec 27, 2026). Colour only says something. */
@Immutable
class Colors(
    val dark: Boolean,
    val bg: Color, val raise: Color, val bubble: Color, val sel: Color, val line: Color, val line2: Color,
    val fg: Color, val fg2: Color, val fg3: Color, val invert: Color, val onInvert: Color,
    val done: Color, val warn: Color, val err: Color, val tokenInk: Color,
    val claude: List<Color>, val codex: List<Color>, val gemini: List<Color>, val mono: List<Color>,
)

private fun list(vararg c: Long) = c.map { Color(0xff000000 or it) }

private val Dark = Colors(
    true, Color(0xff191919), Color(0xff303030), Color(0xff2a2a2a), Color(0xff383838), Color(0xff303030), Color(0xff454545),
    Color(0xffefefef), Color(0xffc4c4c4), Color(0xff9e9e9e), Color(0xffd97757), Color(0xff191919),
    Color(0xff3fb950), Color(0xffd29922), Color(0xfff0605a), Color(0xff0b0b0d),
    list(0xd97757, 0xe6a15c, 0xd48fb8, 0xc9b37a), list(0xa8a4f8, 0x7fc4e8, 0x9fd3b1, 0xc3a6f0), list(0x5aa9e6, 0x67c6c0),
    list(0xe5655f, 0xdf9a4a, 0xcfb44c, 0x5fbf85, 0x4fb4ae, 0x5aa6e0, 0x9b87e6, 0xd277b4),
)
private val Light = Colors(
    false, Color(0xfffaf9f5), Color(0xffffffff), Color(0xfff0eee6), Color(0xffe8e6dc), Color(0xffe8e6dc), Color(0xffdad7cb),
    Color(0xff141413), Color(0xff4d4c48), Color(0xff6b6a63), Color(0xffb3552f), Color(0xffffffff),
    Color(0xff1a7f37), Color(0xff8f5f00), Color(0xffcf222e), Color(0xffffffff),
    list(0xb8502f, 0xa65f14, 0xa3517f, 0x7d6a2c), list(0x5b54d6, 0x22709c, 0x2c7a52, 0x7347b8), list(0x1f6fb2, 0x18766f),
    list(0xb9352e, 0xa8620f, 0x7f6d0e, 0x237a4a, 0x16706b, 0x2366a6, 0x5d47b8, 0x9a3a74),
)

val LocalColors = staticCompositionLocalOf { Dark }
val tm: Colors @Composable get() = LocalColors.current

/** Type for a phone: DESIGN.md's scale one step up, weights 400, 500 and 600 only. */
object Type {
    val title = TextStyle(fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.W600)
    val row = TextStyle(fontSize = 15.sp, lineHeight = 20.sp)
    val body = TextStyle(fontSize = 15.5.sp, lineHeight = 24.sp)
    val control = TextStyle(fontSize = 14.sp, lineHeight = 19.sp)
    val meta = TextStyle(fontSize = 12.5.sp, lineHeight = 17.sp)
    val code = TextStyle(fontSize = 13.sp, lineHeight = 19.sp, fontFamily = FontFamily.Monospace)
}

@Composable
fun TasmeerTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val c = if (dark) Dark else Light
    val scheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = c.invert, onPrimary = c.onInvert, secondary = c.fg2, onSecondary = c.bg,
        background = c.bg, onBackground = c.fg, surface = c.bg, onSurface = c.fg, onSurfaceVariant = c.fg2, surfaceVariant = c.bubble,
        surfaceContainerLow = c.raise, surfaceContainer = c.raise, surfaceContainerHigh = c.raise, surfaceContainerHighest = c.sel,
        outline = c.line2, outlineVariant = c.line, error = c.err, inverseSurface = c.fg, inverseOnSurface = c.bg,
    )
    // selecting text is the ordinary blue, not the accent (Dec 27, 2026)
    val selection = TextSelectionColors(Color(0xff0078d7), Color(0xff0078d7).copy(alpha = if (dark) 0.8f else 0.35f))
    CompositionLocalProvider(LocalColors provides c, LocalTextSelectionColors provides selection) {
        MaterialTheme(colorScheme = scheme, typography = Typography(bodyLarge = Type.body, bodyMedium = Type.control, labelLarge = Type.control.copy(fontWeight = FontWeight.W500)), content = content)
    }
}

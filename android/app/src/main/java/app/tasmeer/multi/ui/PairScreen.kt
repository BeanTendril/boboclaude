package app.tasmeer.multi.ui

import android.os.Build
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tasmeer.multi.BuildConfig
import app.tasmeer.multi.R
import app.tasmeer.multi.core.Address
import app.tasmeer.multi.core.LinkState
import app.tasmeer.multi.core.Problem
import app.tasmeer.multi.data.Pc
import app.tasmeer.multi.data.Repo
import app.tasmeer.multi.data.Unpaired
import kotlinx.coroutines.launch

@Composable
fun PairScreen(repo: Repo, pc: Pc?) = Box(Modifier.fillMaxSize().imePadding().windowInsetsPadding(barInsets), contentAlignment = Alignment.TopCenter) {
    Column(Modifier.verticalScroll(rememberScrollState()).widthIn(max = 480.dp).fillMaxWidth().padding(24.dp)) {
        Image(painterResource(R.drawable.brand), null, Modifier.size(44.dp))
        val digits = pc?.digits
        if (digits != null) Digits(repo, digits) else Form(repo, pc)
    }
}

@Composable
private fun ColumnScope.Digits(repo: Repo, digits: String) {
    val link by repo.link.collectAsStateWithLifecycle()
    Heading(R.string.digits_title)
    Text(stringResource(R.string.digits_help), color = tm.fg2, style = Type.body)
    Text(
        digits, Modifier.fillMaxWidth().padding(vertical = 28.dp).testTag("digits").semantics { contentDescription = digits.toList().joinToString(" ") }, // read digit by digit
        color = tm.fg, style = Type.title.copy(fontSize = 44.sp, lineHeight = 52.sp, fontFamily = FontFamily.Monospace), softWrap = false,
    )
    Row(Modifier.semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        WorkingBars()
        Text(stringResource(if (link is LinkState.Waiting) R.string.link_waiting else R.string.digits_waiting), color = tm.fg2, style = Type.control)
    }
    QuietButton(stringResource(R.string.cancel), Modifier.padding(top = 28.dp).align(Alignment.Start), onClick = repo::cancelPairing)
}

@Composable
private fun Form(repo: Repo, pc: Pc?) {
    val why by repo.unpaired.collectAsStateWithLifecycle()
    val kept by repo.outbox.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var address by rememberSaveable { mutableStateOf(pc?.address?.removePrefix("https://").orEmpty()) }
    // not saved with the screen: a code is a secret for ten minutes
    var code by remember { mutableStateOf("") }
    var name by rememberSaveable { mutableStateOf(Build.MODEL.orEmpty()) }
    var error by rememberSaveable { mutableStateOf<Int?>(null) }
    var busy by remember { mutableStateOf(false) }

    fun go() {
        if (busy) return
        val to = Address.parse(address, BuildConfig.LOCAL_HTTP)
        if (to == null) { error = R.string.pair_bad_address; return }
        if (code.count { it.isLetterOrDigit() } != 8) { error = R.string.pair_wrong; return }
        error = null; busy = true
        scope.launch {
            error = when (repo.pair(to, code, name)) {
                null -> null
                "wrong" -> R.string.pair_wrong
                "expired" -> R.string.pair_expired
                "locked" -> R.string.pair_locked
                "busy" -> R.string.pair_busy
                Problem.Line.name -> R.string.pair_unreachable
                Problem.Certificate.name -> R.string.link_certificate
                Problem.NotTasmeer.name -> R.string.link_not_tasmeer
                else -> R.string.pair_failed
            }
            busy = false
        }
    }

    Heading(R.string.pair_title)
    val reason = when (why) { Unpaired.Key -> R.string.pair_key_no_good; Unpaired.Removed -> R.string.pair_was_removed; Unpaired.Expired -> R.string.pair_not_confirmed; else -> null }
    Text(stringResource(reason ?: R.string.pair_intro), Modifier.testTag("pair-why"), color = if (reason == null) tm.fg2 else tm.warn, style = Type.body)
    if (kept.isNotEmpty()) Text(pluralStringResource(R.plurals.pair_kept, kept.size, kept.size), Modifier.padding(top = 6.dp), color = tm.fg2, style = Type.control)

    Field(R.string.pair_address, address, { address = it }, R.string.pair_address_hint, "address", KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Next, autoCorrectEnabled = false))
    Field(R.string.pair_code, code, { code = it.take(12) }, R.string.pair_code_hint, "code", KeyboardOptions(capitalization = KeyboardCapitalization.Characters, keyboardType = KeyboardType.Password, imeAction = ImeAction.Go, autoCorrectEnabled = false), ::go)
    Text(stringResource(R.string.pair_code_help), Modifier.padding(top = 6.dp), color = tm.fg3, style = Type.meta)
    Field(R.string.pair_name, name, { name = it.take(40) }, null, "name", KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Go), ::go)
    error?.let { Text(stringResource(it), Modifier.padding(top = 18.dp).testTag("pair-error").semantics { liveRegion = LiveRegionMode.Assertive }, color = tm.err, style = Type.control) }
    MainButton(stringResource(if (busy) R.string.pair_going else R.string.pair_go), Modifier.padding(top = 22.dp).fillMaxWidth().testTag("pair-go"), enabled = !busy, onClick = ::go)
}

@Composable
private fun Heading(text: Int) = Text(stringResource(text), Modifier.padding(top = 20.dp, bottom = 8.dp).semantics { heading() }, color = tm.fg, style = Type.title.copy(fontSize = 24.sp, lineHeight = 30.sp))

@Composable
internal fun Field(label: Int, value: String, onChange: (String) -> Unit, hint: Int?, tag: String, keys: KeyboardOptions, go: () -> Unit = {}) = Column(Modifier.padding(top = 18.dp)) {
    val name = stringResource(label)
    Text(name, Modifier.padding(bottom = 6.dp).clearAndSetSemantics {}, color = tm.fg2, style = Type.control.copy(fontWeight = FontWeight.W500))
    val shape = RoundedCornerShape(12.dp)
    BasicTextField(
        value, onChange, Modifier.fillMaxWidth().testTag(tag).semantics { contentDescription = name }, singleLine = true, textStyle = Type.body.copy(color = tm.fg), cursorBrush = SolidColor(tm.fg),
        keyboardOptions = keys, keyboardActions = if (keys.imeAction == ImeAction.Go) KeyboardActions(onGo = { go() }) else KeyboardActions.Default,
        decorationBox = { inner ->
            Box(Modifier.clip(shape).background(tm.raise).border(1.dp, tm.line2, shape).heightIn(min = 50.dp).padding(horizontal = 14.dp, vertical = 12.dp), contentAlignment = Alignment.CenterStart) {
                if (value.isEmpty() && hint != null) Text(stringResource(hint), color = tm.fg3, style = Type.body)
                inner()
            }
        },
    )
}

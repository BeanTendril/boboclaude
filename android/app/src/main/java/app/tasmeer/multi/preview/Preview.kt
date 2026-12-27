package app.tasmeer.multi.preview

import android.content.Context
import app.tasmeer.multi.core.FileRef
import java.io.File

// A plain stand-in (Dec 26, 2026). The visuals part of the project shows files here, HTML in a WebView of its own process
// (docs/mobile-protocol.md, section 6); see android/README.md.

object Preview {
    /** Shows a file that is in the app's cache now. false: this version has no way to show this kind. */
    fun show(context: Context, ref: FileRef, file: File): Boolean = false
}

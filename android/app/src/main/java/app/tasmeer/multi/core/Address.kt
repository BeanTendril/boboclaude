package app.tasmeer.multi.core

import java.net.URI

/** The PC's address as a person types it, made into an origin such as https://pc.example.com. */
object Address {
    private val local = setOf("127.0.0.1", "10.0.2.2")

    /** null: not an address this app connects to. [localHttp] is the debug build: plain http, only to this phone or the emulator's PC. */
    fun parse(typed: String, localHttp: Boolean): String? {
        val t = typed.trim()
        if (t.isEmpty() || t.any { it.isWhitespace() }) return null
        val uri = runCatching { URI(if ("://" in t) t else "https://$t") }.getOrNull() ?: return null
        val host = uri.host?.lowercase() ?: return null
        val scheme = uri.scheme.lowercase()
        if (uri.rawUserInfo != null || uri.rawQuery != null || uri.rawFragment != null) return null
        if (uri.rawPath.orEmpty() !in setOf("", "/")) return null
        if (scheme != "https" && !(localHttp && scheme == "http" && host in local)) return null
        return "$scheme://$host" + if (uri.port > 0) ":${uri.port}" else ""
    }
}

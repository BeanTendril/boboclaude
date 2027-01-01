package app.tasmeer.multi.core

import kotlinx.serialization.Serializable
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

/** Which release on GitHub is an update for this phone, and where it may come from. The same rules as src/selfupdate.js on the PC (Jan 1, 2027). */
object Update {
    const val LATEST = "https://api.github.com/repos/BeanTendril/boboclaude/releases/latest"
    const val MAX = 60L * 1024 * 1024
    private const val FILES = "/BeanTendril/boboclaude/releases/download/"
    private val NAME = Regex("""BoboClaude-(\d+\.\d+\.\d+)-android\.apk""")
    private val SUM = Regex("sha256:([0-9a-f]{64})")

    class Apk(val version: String, val url: String, val size: Long, val sha256: String)

    @Serializable private class Asset(val name: String = "", val browser_download_url: String = "", val size: Long = 0, val digest: String = "")
    @Serializable private class Release(val draft: Boolean = false, val prerelease: Boolean = false, val assets: List<Asset> = emptyList())

    /** The phone app of this release when it is newer than [installed]. Throws IllegalArgumentException when [json] is no answer at all. */
    fun pick(json: String, installed: String): Apk? {
        val release = Wire.decodeFromString<Release>(json)
        if (release.draft || release.prerelease) return null
        return release.assets.firstNotNullOfOrNull { a ->
            // the version is read from the file's name, not from the tag: a release without a new phone app carries the older one
            val version = NAME.matchEntire(a.name)?.groupValues?.get(1) ?: return@firstNotNullOfOrNull null
            val sum = SUM.matchEntire(a.digest)?.groupValues?.get(1) ?: return@firstNotNullOfOrNull null
            val fits = newer(version, installed) && a.size in 1..MAX && isFile(a.browser_download_url) && a.browser_download_url.endsWith("/${a.name}")
            if (fits) Apk(version, a.browser_download_url, a.size, sum) else null
        }
    }

    private fun numbers(v: String): List<Int>? = v.split('.').map { it.toIntOrNull() ?: return null }.takeIf { it.size == 3 }

    fun newer(a: String, b: String): Boolean {
        val x = numbers(a) ?: return false; val y = numbers(b) ?: return false
        return x.zip(y).firstOrNull { (p, q) -> p != q }?.let { (p, q) -> p > q } ?: false
    }

    private fun plain(url: String) = url.toHttpUrlOrNull()?.takeIf { it.isHttps && it.port == 443 && it.username.isEmpty() && it.password.isEmpty() }
    private fun isFile(url: String) = plain(url)?.let { it.host == "github.com" && it.encodedPath.startsWith(FILES) } == true

    /** Asked before every request, also for each redirect: GitHub sends a download on to its own file store. */
    fun mayFetch(url: String) = url == LATEST || isFile(url) || plain(url)?.host in setOf("release-assets.githubusercontent.com", "objects.githubusercontent.com")
}

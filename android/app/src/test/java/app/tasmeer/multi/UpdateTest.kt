package app.tasmeer.multi

import app.tasmeer.multi.core.Update
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Which release the phone takes as an update, and where it may come from (Jan 1, 2027). */
class UpdateTest {
    private val base = "https://github.com/BeanTendril/boboclaude/releases/download/v1.6.0/"
    private val name = "BoboClaude-1.6.0-android.apk"
    private val sum = "sha256:" + "ab".repeat(32)

    private fun asset(name: String = this.name, url: String = base + name, size: Long = 4_000_000, digest: String? = sum) =
        """{"name":"$name","browser_download_url":"$url","size":$size,"digest":${digest?.let { "\"$it\"" }},"state":"uploaded"}"""
    private fun release(vararg assets: String, more: String = "") = """{"tag_name":"v1.6.0","draft":false,"prerelease":false$more,"assets":[${assets.joinToString()}]}"""
    private fun pick(json: String, installed: String = "1.5.2") = Update.pick(json, installed)

    @Test fun `a newer phone app is found among the other files`() {
        val a = pick(release(asset("Bobo-Claude-1.6.0.exe"), asset()))!!
        assertEquals("1.6.0", a.version); assertEquals(base + name, a.url); assertEquals(4_000_000L, a.size); assertEquals("ab".repeat(32), a.sha256)
    }

    @Test fun `the version is the one of the file, because a release may carry an older phone app`() {
        assertNull(pick(release(asset("BoboClaude-1.5.2-android.apk"))))
        assertNull(pick(release(asset("BoboClaude-1.4.0-android.apk"))))
        assertNull(pick(release(asset()), installed = "1.6.0"))
    }

    @Test fun `numbers are compared as numbers`() {
        assertTrue(Update.newer("1.5.10", "1.5.9")); assertTrue(Update.newer("2.0.0", "1.99.99"))
        assertFalse(Update.newer("1.5.9", "1.5.10")); assertFalse(Update.newer("1.5.2", "1.5.2"))
        for (odd in listOf("", "1.5", "1.5.3-beta", "99999999999.0.0", "x")) { assertFalse(odd, Update.newer(odd, "1.5.2")); assertFalse(odd, Update.newer("1.6.0", odd)) }
    }

    @Test fun `drafts, trials and releases without a phone app are no update`() {
        assertNull(pick(release(asset()).replace("\"draft\":false", "\"draft\":true")))
        assertNull(pick(release(asset()).replace("\"prerelease\":false", "\"prerelease\":true")))
        assertNull(pick(release())); assertNull(pick("{}"))
    }

    @Test fun `only the expected file, with a sum and a sane size`() {
        for (n in listOf("Other-1.6.0-android.apk", "BoboClaude-1.6.0-android.apk.exe", "xBoboClaude-1.6.0-android.apk", "BoboClaude-1.6-android.apk")) assertNull(n, pick(release(asset(n))))
        for (d in listOf(null, "", "sha256:abc", "md5:" + "ab".repeat(32))) assertNull("$d", pick(release(asset(digest = d))))
        for (s in listOf(0L, -1L, Update.MAX + 1)) assertNull("$s", pick(release(asset(size = s))))
    }

    @Test fun `only from the releases of this repository`() {
        for (u in listOf(
            "http://github.com/BeanTendril/boboclaude/releases/download/v1.6.0/$name",
            "https://github.com/Other/boboclaude/releases/download/v1.6.0/$name",
            "https://github.com/BeanTendril/boboclaude/releases/download/../../../../Other/x/releases/download/v1/$name",
            "https://github.com.evil.example/BeanTendril/boboclaude/releases/download/v1.6.0/$name",
            "https://github.com@evil.example/BeanTendril/boboclaude/releases/download/v1.6.0/$name",
            "https://github.com:8443/BeanTendril/boboclaude/releases/download/v1.6.0/$name",
            base + "other.apk", "",
        )) assertNull(u, pick(release(asset(url = u))))
    }

    @Test fun `a redirect stays with GitHub`() {
        assertTrue(Update.mayFetch("https://release-assets.githubusercontent.com/github-production-release-asset/1/2?sig=x"))
        assertTrue(Update.mayFetch("https://objects.githubusercontent.com/a")); assertTrue(Update.mayFetch(Update.LATEST)); assertTrue(Update.mayFetch(base + name))
        for (u in listOf("http://objects.githubusercontent.com/a", "https://raw.githubusercontent.com/a", "https://evil.example/a", "https://objects.githubusercontent.com.evil.example/a",
            "https://u:p@objects.githubusercontent.com/a", "https://objects.githubusercontent.com:444/a", "https://github.com/Other/x", "https://api.github.com/repos/Other/x/releases/latest", "file:///a", "")) assertFalse(u, Update.mayFetch(u))
    }
}

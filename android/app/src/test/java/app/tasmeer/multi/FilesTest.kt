package app.tasmeer.multi

import app.tasmeer.multi.core.CallError
import app.tasmeer.multi.core.FileRef
import app.tasmeer.multi.preview.Downloads
import app.tasmeer.multi.preview.DrawingService
import app.tasmeer.multi.preview.FileCache
import app.tasmeer.multi.preview.Preview
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

@OptIn(ExperimentalCoroutinesApi::class)
class FilesTest {
    @get:Rule val tmp = TemporaryFolder()
    private fun ref(name: String, mime: String = "text/plain", id: String = name) = FileRef(id, name, mime, 10)

    @Test fun namesStayInTheirFolder() {
        val c = FileCache(tmp.root); val dir = tmp.root.canonicalFile
        for (n in listOf("../../x", "..", "", "a/b\\c", ".hidden", "x\u0000y", "con.", "á".repeat(300) + ".png", "a." + "b".repeat(300), "...")) {
            val f = c.at("k", ref(n)); assertEquals(n, dir, f.canonicalFile.parentFile!!.parentFile); assertTrue(n, f.name.toByteArray().size <= 255 && f.name.isNotBlank() && f.name[0] != '.')
        }
        assertTrue(FileCache.clean("á".repeat(300) + ".png").endsWith(".png")); assertEquals("Q3 report (2).pdf", FileCache.clean("Q3 report (2).pdf"))
        assertNotEquals(c.at("k1", ref("a")), c.at("k2", ref("a")))
    }

    @Test fun theCacheIsBounded() {
        val c = FileCache(tmp.root, 250); val f = (1..4).map { i -> c.at("k", ref("f$i")).apply { parentFile!!.mkdirs(); writeBytes(ByteArray(100)); setLastModified(1_000_000L * i) } }
        c.trim(f[0]); assertEquals("the oldest goes, but not the one just loaded", listOf(true, false, false, true), f.map { it.isFile })
        assertTrue(c.fresh(f[3], 4_000_000L + 60_000)); assertFalse(c.fresh(f[3], 4_000_000L + 3_600_000)); assertFalse(c.fresh(f[1]))
        c.clear(); assertFalse(f[0].exists())
    }

    @Test fun oneDownloadForTwo() = runTest {
        var loads = 0; val gate = CompletableDeferred<File>()
        val d = Downloads(backgroundScope) { _, _, p -> loads++; p(5); gate.await() }
        val a = async { d.get("k", ref("a")) }; val b = async { d.get("k", ref("a")) }; runCurrent()
        assertEquals(1, loads); assertEquals(mapOf("a" to 5L), d.now.value)
        val gone = launch { d.get("k", ref("a")) }; runCurrent(); gone.cancel(); runCurrent(); assertEquals("who leaves does not end it", mapOf("a" to 5L), d.now.value)
        gate.complete(File("x")); assertEquals(a.await(), b.await()); assertTrue(d.now.value.isEmpty())
    }

    @Test fun cancelAndFail() = runTest {
        var loads = 0; val d = Downloads(CoroutineScope(backgroundScope.coroutineContext + SupervisorJob())) { _, r, _ -> loads++; if (r.id == "bad") throw CallError("too-big", ""); CompletableDeferred<File>().await() }
        val a = async { runCatching { d.get("k", ref("a")) } }; runCurrent(); d.cancel("a"); assertTrue(a.await().exceptionOrNull() is CancellationException); assertTrue(d.now.value.isEmpty())
        assertEquals("too-big", (runCatching { d.get("k", ref("bad")) }.exceptionOrNull() as CallError).code); assertTrue(d.now.value.isEmpty())
        val b = async { runCatching { d.get("k", ref("a")) } }; runCurrent(); assertEquals("it may be asked for again", 3, loads)
        d.stop(); assertTrue(b.await().isFailure); assertTrue(d.now.value.isEmpty())
    }

    @Test fun installersAreFound() {
        fun zip(vararg names: String) = tmp.newFile().also { f -> ZipOutputStream(f.outputStream()).use { z -> names.forEach { z.putNextEntry(ZipEntry(it)); z.closeEntry() } } }
        val text = tmp.newFile().apply { writeText("words") }
        for (n in listOf("a.apk", "a.APK", "a.apk.", "a.xapk", "a.apks", "a.apkm", "a.aab")) assertTrue(n, Preview.isInstaller(ref(n), text))
        assertTrue(Preview.isInstaller(ref("a.txt", "application/vnd.android.package-archive"), text))
        assertTrue("by what is in it", Preview.isInstaller(ref("a.zip"), zip("classes.dex", "AndroidManifest.xml"))); assertTrue(Preview.isInstaller(ref("a.zip"), zip("base.apk")))
        assertTrue(Preview.isInstaller(ref("a.zip"), tmp.newFile().apply { writeText("PK broken") }))
        assertFalse(Preview.isInstaller(ref("a.docx"), zip("word/document.xml"))); assertFalse(Preview.isInstaller(ref("a.txt"), text)); assertFalse(Preview.isInstaller(ref("a"), tmp.newFile()))
        assertEquals("application/octet-stream", Preview.type(ref("a", "text/html; charset=x"))); assertEquals("image/svg+xml", Preview.type(ref("a", "image/svg+xml")))
    }

    @Test fun theSizeOfADrawing() {
        assertEquals(2048 to 1024, DrawingService.sizeOf("""<?xml version="1.0"?><svg xmlns="x" viewBox="0 0 200 100">""")); assertEquals(1024 to 2048, DrawingService.sizeOf("""<svg width="50px" height='100'>"""))
        for (s in listOf("", "<svg>", """<svg width="0" height="0">""", """<svg width="100%" height="1e9">""", """<svg viewBox="a b c d">""")) assertEquals(s, 2048 to 2048, DrawingService.sizeOf(s))
        for (s in listOf("""<svg width="999999" height="1">""", """<svg viewBox="0 0 1 -5">""", """<svg viewBox="0 0 1e308 1e-308">""")) DrawingService.sizeOf(s).let { (w, h) -> assertTrue(s, w in 100..2048 && h in 100..2048) }
    }
}

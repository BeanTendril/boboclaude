package app.tasmeer.multi

import app.tasmeer.multi.core.CallError
import app.tasmeer.multi.core.NoAnswer
import app.tasmeer.multi.core.OutFile
import app.tasmeer.multi.core.Problem
import app.tasmeer.multi.data.Net
import java.io.EOFException
import java.io.File
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import java.security.cert.CertPathValidatorException
import java.security.cert.CertificateException
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import javax.net.ssl.SSLException
import javax.net.ssl.SSLHandshakeException
import javax.net.ssl.SSLPeerUnverifiedException
import javax.net.ssl.SSLProtocolException
import kotlin.concurrent.thread
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** What stands between the phone and the PC: a proxy whose PC is away, a line that breaks in the handshake, a kept connection that died (Dec 27, 2026). */
class NetTest {
    private val open = CopyOnWriteArrayList<AutoCloseable>()
    @After fun close() = open.forEach { it.close() }

    /** Answers each request with what [answer] gives: a status and a body, or null for silence. */
    private fun server(answer: (connection: Int, path: String) -> Pair<Int, String>?): String {
        val s = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1")); open += s
        val n = AtomicInteger()
        thread(isDaemon = true) {
            while (true) {
                val c = try { s.accept() } catch (_: IOException) { break }
                open += c; val me = n.incrementAndGet()
                thread(isDaemon = true) { try { serve(c, me, answer) } catch (_: IOException) { /* the phone hung up */ } }
            }
        }
        return "http://127.0.0.1:${s.localPort}"
    }

    private fun serve(c: Socket, me: Int, answer: (Int, String) -> Pair<Int, String>?) {
        val from = c.getInputStream()
        while (true) {
            val head = StringBuilder()
            while (!head.endsWith("\r\n\r\n")) { val b = from.read(); if (b < 0) return; head.append(b.toChar()) }
            repeat(Regex("(?i)content-length: (\\d+)").find(head)?.groupValues?.get(1)?.toInt() ?: 0) { from.read() }
            val (code, body) = answer(me, head.split(" ")[1]) ?: continue
            c.getOutputStream().apply { write("HTTP/1.1 $code X\r\nContent-Length: ${body.length}\r\n\r\n$body".toByteArray()); flush() }
        }
    }

    private val good = 200 to """{"ok":true,"api":1}"""
    private fun outFile() = File.createTempFile("tm-net", ".txt").apply { writeText("made up"); deleteOnExit() }.let { OutFile(name = "a.txt", path = it.path, mime = "text/plain", size = it.length()) }
    private inline fun <reified T : Throwable> fails(noinline f: suspend () -> Unit): T {
        val e = runCatching { runBlocking { withTimeout(10_000) { f() } } }.exceptionOrNull()
        assertTrue("got $e", e is T); return e as T
    }

    @Test fun `a proxy whose PC is off is a PC that cannot be reached, not a stranger`() = runBlocking {
        for (code in listOf(502, 503, 504)) {
            val at = server { _, _ -> code to "" }
            assertEquals(Problem.Line, Net().problem(at))
            assertEquals(Problem.Line, Net.kindOf(fails<IOException> { Net().pair(at, "ABCDEFGH", "phone") }))
        }
        assertEquals(Problem.NotTasmeer, Net().problem(server { _, _ -> 404 to "" }))
        assertEquals(Problem.NotTasmeer, Net().problem(server { _, _ -> 200 to "<html>" }))
        assertNull(Net().problem(server { _, _ -> good }))
    }

    @Test fun `a file waits while the PC is off, and is refused only when the PC refuses it`() {
        val to = File.createTempFile("tm-net", ".down").apply { deleteOnExit() }
        val off = server { _, _ -> 502 to "" }
        fails<NoAnswer> { Net().upload(off, "/m/upload/abc", outFile()) }
        fails<NoAnswer> { Net().download(off, "/m/file/abc", to) {} }
        assertEquals("failed", fails<CallError> { Net().upload(server { _, _ -> 500 to "" }, "/m/upload/abc", outFile()) }.code)
        assertEquals("too-big", fails<CallError> { Net().upload(server { _, _ -> 413 to "" }, "/m/upload/abc", outFile()) }.code)
        assertEquals("not-found", fails<CallError> { Net().download(server { _, _ -> 404 to "" }, "/m/file/abc", to) {} }.code)
    }

    @Test fun `only a certificate that is not good is called one`() {
        val path = CertPathValidatorException("Trust anchor for certification path not found.")
        for (bad in listOf(
            SSLHandshakeException("x").initCause(CertificateException(path)),
            SSLHandshakeException("x").initCause(path),
            SSLPeerUnverifiedException("Hostname pc.example.com not verified"),
        )) assertEquals("$bad", Problem.Certificate, Net.kindOf(bad))
        for (cut in listOf(
            SSLHandshakeException("Connection reset by peer").initCause(SocketException("Connection reset")),
            SSLHandshakeException("connection closed").initCause(EOFException("Read error")),
            SSLHandshakeException("Failure in SSL library").initCause(SSLProtocolException("TLSV1_ALERT_INTERNAL_ERROR")),
            SSLException("Read error: I/O error during system call, Software caused connection abort"),
            SocketException("Connection reset"),
        )) assertEquals("$cut", Problem.Line, Net.kindOf(cut))
    }

    @Test fun `after a dead line nothing goes out on a connection of before`() = runBlocking {
        val at = server { connection, path -> if (path == "/m/ws") 502 to "" else if (connection == 1 && path != "/m/health") null else good }
        val net = Net()
        assertNull(net.problem(at)) // connection 1 is kept, and says nothing from now on
        val signals = Channel<app.tasmeer.multi.core.Signal>(Channel.UNLIMITED)
        net.dialer(at).dial(signals); signals.receive()
        // connection 1 would keep this file waiting for the whole 60 s of a silent line; "good" has no id, which is a CallError
        assertEquals("failed", fails<CallError> { net.upload(at, "/m/upload/abc", outFile()) }.code)
    }
}

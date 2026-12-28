package app.tasmeer.multi.data

import app.tasmeer.multi.core.CallError
import app.tasmeer.multi.core.Dialer
import app.tasmeer.multi.core.NoAnswer
import app.tasmeer.multi.core.OutFile
import app.tasmeer.multi.core.Problem
import app.tasmeer.multi.core.Proof
import app.tasmeer.multi.core.Signal
import app.tasmeer.multi.core.Socket
import app.tasmeer.multi.core.Wire
import java.io.File
import java.io.IOException
import java.security.cert.CertPathValidatorException
import java.security.cert.CertificateException
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLPeerUnverifiedException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.runInterruptible
import kotlinx.serialization.Serializable
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener

/** What /m/pair answers. The key must never reach a log, so this has no readable form. */
@Serializable
class PairReply(val deviceId: String = "", val key: String = "", val sn: String = "", val error: String = "") {
    override fun toString() = "PairReply"
}

@Serializable private class PairAsk(val code: String, val name: String, val cn: String)
@Serializable private class Health(val ok: Boolean = false, val api: Int = 0)
@Serializable private class Uploaded(val id: String = "")

/** HTTPS and WSS to the PC. Redirects are never followed: the code, the proof and the files go to the address the person typed. */
class Net {
    private val http = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()

    /** null: there is a Tasmeer Multi there that speaks our version. */
    suspend fun problem(address: String): Problem? = try {
        val h = ask(Request.Builder().url("$address/m/health").build()) { r -> if (r.code == 200) runCatching { Wire.decodeFromString<Health>(r.peekBody(1000).string()) }.getOrNull() else null }
        if (h?.ok == true && h.api == 1) null else Problem.NotTasmeer
    } catch (e: IOException) { kindOf(e) }

    class Paired(val reply: PairReply, val digits: String)

    suspend fun pair(address: String, code: String, name: String): Paired {
        val cn = Proof.newCn()
        val body = Wire.encodeToString(PairAsk.serializer(), PairAsk(code, name, cn)).toRequestBody("application/json".toMediaType())
        val reply = ask(Request.Builder().url("$address/m/pair").post(body).build()) { r ->
            runCatching { Wire.decodeFromString<PairReply>(r.peekBody(10_000).string()) }.getOrNull()
                ?.takeIf { it.error.isNotEmpty() || (r.code == 200 && it.deviceId.isNotEmpty() && it.key.isNotEmpty() && it.sn.isNotEmpty()) }
                ?: PairReply(error = "bad")
        }
        return Paired(reply, if (reply.error.isEmpty()) Proof.checkDigits(cn, reply.sn) else "")
    }

    fun dialer(address: String) = Dialer { signals ->
        http.connectionPool.evictAll() // Dec 27, 2026: after a lost line a kept connection is dead too, and would hold a file for the whole minute
        val ws = http.newWebSocket(Request.Builder().url("$address/m/ws").build(), Listener(signals))
        object : Socket {
            override fun send(text: String) = ws.send(text)
            override fun close() { if (!ws.close(1000, null)) ws.cancel() }
        }
    }

    private class Listener(private val signals: Channel<Signal>) : WebSocketListener() {
        override fun onMessage(webSocket: WebSocket, text: String) { signals.trySend(Signal.Text(text)) }
        // the code is known here already; onClosed would wait for the other side, which may be gone
        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) { signals.trySend(Signal.Closed(code)); webSocket.close(1000, null) }
        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            // 5xx is a proxy whose PC is off or restarting; any other answer than a socket is not ours
            val stranger = response != null && response.code < 500 && response.code != 429
            signals.trySend(Signal.Closed(0, if (stranger) Problem.NotTasmeer else kindOf(t)))
        }
    }

    suspend fun upload(address: String, path: String, file: OutFile): String {
        val f = File(file.path)
        if (!f.isFile) throw CallError("failed", file.name)
        return answering {
            ask(Request.Builder().url(address + ours(path)).post(body(f, file.mime)).build()) { r ->
                if (r.code != 200) throw CallError(if (r.code == 413) "too-big" else "failed", "HTTP ${r.code}")
                runCatching { Wire.decodeFromString<Uploaded>(r.peekBody(10_000).string()).id }.getOrDefault("").ifEmpty { throw CallError("failed", "") }
            }
        }
    }

    /** [progress] is told how many bytes are here. What was cancelled or broke off leaves nothing behind. */
    suspend fun download(address: String, path: String, to: File, progress: (Long) -> Unit) = answering {
        ask(Request.Builder().url(address + ours(path)).build()) { r ->
            if (r.code != 200) throw CallError(if (r.code == 404) "not-found" else "failed", "HTTP ${r.code}")
            fun <T> disk(f: () -> T): T = try { f() } catch (_: IOException) { throw CallError("failed", "") } // a full phone is not a PC that is away
            val part = File(to.path + ".part")
            try {
                disk { to.parentFile?.mkdirs(); part.outputStream() }.use { out ->
                    val from = r.body.byteStream(); val buf = ByteArray(64 * 1024); var n = 0L
                    while (true) { val k = from.read(buf); if (k < 0) break; n += k; if (n > MAX_FILE) throw CallError("too-big", ""); disk { out.write(buf, 0, k) }; progress(n) }
                }
                if (!part.renameTo(to)) throw CallError("failed", "")
            } finally { part.delete() }
        }
    }

    private fun body(f: File, mime: String): RequestBody = f.asRequestBody(mime.toMediaTypeOrNull())

    /** A ticket is a path on the same PC, nothing else. */
    private fun ours(path: String) = path.takeIf { it.matches(Regex("/m/(file|upload)/[A-Za-z0-9_-]+")) } ?: throw CallError("failed", "")

    private suspend fun <T> answering(f: suspend () -> T): T = try { f() } catch (_: IOException) { throw NoAnswer() }

    /** 502 to 504 are a proxy whose PC is off or restarting, not an answer of the PC (Dec 27, 2026). */
    private suspend fun <T> ask(r: Request, read: (Response) -> T): T {
        val call = http.newCall(r)
        try { return runInterruptible(Dispatchers.IO) { call.execute().use { r -> if (r.code in 502..504) throw IOException("HTTP ${r.code}") else read(r) } } } finally { call.cancel() }
    }

    companion object {
        const val MAX_FILE = 50L * 1024 * 1024
        // Dec 27, 2026: a line that breaks in the handshake is an SSLException too; only what speaks of the certificate is one
        fun kindOf(t: Throwable) =
            if (t is SSLPeerUnverifiedException || generateSequence(t) { it.cause }.take(10).any { it is CertificateException || it is CertPathValidatorException }) Problem.Certificate
            else Problem.Line
    }
}

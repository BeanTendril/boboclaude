package app.tasmeer.multi.core

import java.nio.ByteBuffer
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** Pairing and the proof, exactly as server/auth.js on the PC does them (docs/mobile-protocol.md, section 2). */
object Proof {
    private val b64 = Base64.getUrlEncoder().withoutPadding()

    /** The answer to the PC's challenge. The key itself never travels. */
    fun sign(key: String, nonce: String, device: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(Base64.getUrlDecoder().decode(key), "HmacSHA256"))
        return b64.encodeToString(mac.doFinal("tm-auth-1\n$nonce\n$device".toByteArray()))
    }

    /** The six digits both sides show, "123 456". */
    fun checkDigits(cn: String, sn: String): String {
        val hash = MessageDigest.getInstance("SHA-256").digest("tm-pair-check-1\n$cn\n$sn".toByteArray())
        val n = (ByteBuffer.wrap(hash).int.toLong() and 0xffffffffL) % 1_000_000
        val s = n.toString().padStart(6, '0')
        return s.take(3) + " " + s.drop(3)
    }

    /** The phone's own random value of the pairing: 22 characters of A-Za-z0-9_- */
    fun newCn(): String = b64.encodeToString(ByteArray(16).also { SecureRandom().nextBytes(it) })
}

package app.tasmeer.multi

import app.tasmeer.multi.core.Address
import app.tasmeer.multi.core.Proof
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The vectors come from Node with the PC's own server/auth.js and node:crypto (Dec 26, 2026). */
class ProofTest {
    @Test fun `the proof is what the PC computes`() = assertEquals(
        "KX9JPAk9zf1PieN8pF3BPrH_maMLc-qpiT1kaH98sPg",
        Proof.sign("-wIJEBceJSwzOkFIT1ZdZGtyeYCHjpWco6qxuL_GzdQ", "q83vEjRWeJCrze8SNFZ4kKvN7xI0VniQq83vEjRWeJA", "a1b2c3d4e5f6"),
    )

    @Test fun `check digits, also when the hash starts with a high bit or the number with zeros`() {
        assertEquals("590 930", Proof.checkDigits("phone-value-000001", "server-value-0001"))
        assertEquals("000 468", Proof.checkDigits("phone-value-000000", "server-value-0001"))
    }

    @Test fun `the phone's own value fits what the PC takes`() {
        val values = List(50) { Proof.newCn() }
        assertTrue(values.all { it.matches(Regex("^[A-Za-z0-9_-]{16,64}$")) })
        assertEquals(50, values.toSet().size)
    }

    @Test fun `addresses`() {
        assertEquals("https://pc.example.com", Address.parse(" pc.example.com ", false))
        assertEquals("https://pc.example.com:8443", Address.parse("https://PC.example.com:8443/", false))
        for (bad in listOf("", "http://pc.example.com", "ftp://pc.example.com", "https://me@pc.example.com", "https://pc.example.com/x", "https://pc.example.com?a=1", "two words", "https://", "http://127.0.0.1:1"))
            assertNull(bad, Address.parse(bad, false))
        assertEquals("http://127.0.0.1:7999", Address.parse("http://127.0.0.1:7999", true))
        assertNull(Address.parse("http://192.168.1.5:7999", true))
        assertNull(Address.parse("http://127.0.0.1.example.com", true))
    }
}

package com.michaelhall.rick

import java.io.IOException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import org.json.JSONException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ProblemsTest {
    @Test
    fun networkFailuresBecomeOneFriendlySentenceNeverAStack() {
        for (error in listOf(SocketTimeoutException("timeout"), UnknownHostException("host"), IOException("reset"))) {
            assertEquals(Problems.UNREACHABLE, Problems.friendly(error))
        }
    }

    @Test
    fun expiredSignInIsRecognisedAndWorded() {
        val expired = ApiException(401, Problems.SIGNED_OUT)
        assertTrue(Problems.isSignedOut(expired))
        assertEquals(Problems.SIGNED_OUT, Problems.friendly(expired))
        assertFalse(Problems.isSignedOut(ApiException(500, "x")))
    }

    @Test
    fun serverReasonIsKeptAndBadJsonIsExplained() {
        assertEquals("That gate could not be decided.", Problems.friendly(ApiException(400, "That gate could not be decided.")))
        assertEquals(Problems.UNREADABLE, Problems.friendly(JSONException("bad")))
        assertTrue(Problems.friendly(IllegalStateException("boom")).contains("IllegalStateException"))
    }

    @Test
    fun reasonIsShortAndScrubbed() {
        assertEquals("SocketTimeoutException: timeout", Problems.reason("java.net.SocketTimeoutException", "timeout"))
        assertEquals("Error", Problems.reason(null, ""))
        val reason = Problems.reason("x.Y", "failed with Bearer abcdef1234567890 and token=zzz999")
        assertFalse(reason.contains("abcdef1234567890"))
        assertFalse(reason.contains("zzz999"))
    }

    @Test
    fun scrubRemovesSecretLookingText() {
        val raw = "sk-ABCDEFGH12345678 " + "a".repeat(64) + " password=hunter2 authorization: abc123 fine"
        val out = Problems.scrub(raw)
        assertFalse(out.contains("sk-ABCDEFGH"))
        assertFalse(out.contains("a".repeat(40)))
        assertFalse(out.contains("hunter2"))
        assertTrue(out.endsWith("fine"))
    }
}

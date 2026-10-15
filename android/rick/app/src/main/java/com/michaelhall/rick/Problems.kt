package com.michaelhall.rick

import java.io.IOException

/** The server answered, but not with success. 401 means the sign-in is no longer good. */
class ApiException(val status: Int, message: String) : Exception(message)

/**
 * Turns any failure into one plain sentence for the screen. Nothing here throws, and nothing here shows a stack.
 * Pure on purpose, so the unit tests can cover it.
 */
object Problems {
    const val SIGNED_OUT = "Your sign-in expired. Sign in again."
    const val UNREACHABLE =
        "Can't reach Rick right now. Check that the PC is on and Tailscale is connected, then tap Refresh."
    const val UNREADABLE = "Rick sent something the app could not read. Tap Refresh to try again."

    fun isSignedOut(error: Throwable): Boolean = error is ApiException && error.status == 401

    fun friendly(error: Throwable): String = when {
        isSignedOut(error) -> SIGNED_OUT
        error is ApiException -> error.message?.takeIf { it.isNotBlank() } ?: "Rick said no. Tap Refresh to try again."
        error is IOException -> UNREACHABLE
        error is org.json.JSONException -> UNREADABLE
        error is OutOfMemoryError -> "The phone ran low on memory. Close other apps and open Rick again."
        else -> "Something went wrong (${error.javaClass.simpleName}). Tap Refresh, or use Report a problem."
    }

    /** One line for the reason Rick shows after a crash: "Type: message". */
    fun reason(type: String?, message: String?): String {
        val t = type?.substringAfterLast('.')?.takeIf { it.isNotBlank() } ?: "Error"
        val m = scrub(message.orEmpty()).take(160)
        return if (m.isBlank()) t else "$t: $m"
    }

    private val BEARER = Regex("bearer\\s+[A-Za-z0-9._~+/=-]{6,}", RegexOption.IGNORE_CASE)
    private val KEYED = Regex("(token|password|passwd|secret|api[_-]?key|authorization)\\s*[:=]\\s*\\S+", RegexOption.IGNORE_CASE)
    private val SK = Regex("sk-[A-Za-z0-9_-]{8,}")
    private val HEX = Regex("\\b[A-Fa-f0-9]{32,}\\b")
    private val LONG = Regex("\\b[A-Za-z0-9+/_-]{40,}={0,2}")

    /** Removes anything that looks like a token or a password before a report is saved or sent. */
    fun scrub(text: String): String = text
        .replace(BEARER, "Bearer <hidden>")
        .replace(KEYED, "$1 <hidden>")
        .replace(SK, "<hidden>")
        .replace(HEX, "<hidden>")
        .replace(LONG, "<hidden>")
}

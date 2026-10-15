package com.michaelhall.rick

import android.app.Application
import android.content.Context
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.Instant

/**
 * Every uncaught crash is saved on the phone (one small file) before the app dies. On the next open Rick shows
 * "Rick crashed last time: <reason>" with a Send button; Send uploads it to the PC (Command Center Health page and
 * the doctor log). A report holds time, screen, action, error, short stack, build and phone model. Never a token.
 */
object CrashReporter {
    private const val PENDING = "pending-crash.json"
    private const val PREFS = "rick_problem_log"
    private const val RECENT_KEY = "recent"
    private const val MAX_RECENT = 12

    /** Where the user is and what they just did, kept up to date by the screens. */
    @Volatile var screen: String = "Home"
    @Volatile var action: String = "opened the app"

    fun install(app: Application) {
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            try {
                File(app.filesDir, PENDING).writeText(build(app, "crash", thread.name, error, null).toString())
            } catch (_: Throwable) {
                /* never let the reporter hide the real crash */
            }
            previous?.uncaughtException(thread, error)
        }
    }

    fun pending(context: Context): JSONObject? = try {
        val file = File(context.filesDir, PENDING)
        if (file.exists()) JSONObject(file.readText()) else null
    } catch (_: Throwable) {
        null
    }

    fun clearPending(context: Context) {
        try {
            File(context.filesDir, PENDING).delete()
        } catch (_: Throwable) {
            /* nothing to clear */
        }
    }

    fun reasonOf(report: JSONObject): String {
        val error = report.optJSONObject("error")
        val reason = Problems.reason(error?.optString("type"), error?.optString("message"))
        val where = report.optString("screen").takeIf { it.isNotBlank() }
        val doing = report.optString("action").takeIf { it.isNotBlank() }
        return buildString {
            append(reason)
            if (where != null) append(" on ").append(where)
            if (doing != null) append(" after ").append(doing)
        }
    }

    /** A problem the app handled without crashing. Kept as a short list so "Report a problem" can include it. */
    fun handled(context: Context, what: String, error: Throwable) {
        try {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val list = JSONArray(prefs.getString(RECENT_KEY, "[]"))
            val line = Problems.scrub("${Instant.now()} $screen / $what: ${Problems.reason(error.javaClass.name, error.message)}")
            val next = JSONArray()
            for (i in maxOf(0, list.length() - (MAX_RECENT - 1)) until list.length()) next.put(list.getString(i))
            next.put(line.take(220))
            prefs.edit().putString(RECENT_KEY, next.toString()).apply()
        } catch (_: Throwable) {
            /* logging must never cause a problem */
        }
    }

    fun recent(context: Context): List<String> = try {
        val list = JSONArray(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(RECENT_KEY, "[]"))
        (0 until list.length()).map { list.getString(it) }
    } catch (_: Throwable) {
        emptyList()
    }

    fun build(context: Context, kind: String, thread: String?, error: Throwable?, note: String?): JSONObject {
        val report = JSONObject()
        report.put("kind", kind)
        report.put("time", Instant.now().toString())
        report.put("screen", screen)
        report.put("action", action)
        report.put("thread", thread.orEmpty())
        report.put("appVersion", BuildConfig.VERSION_NAME)
        report.put("android", "${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
        report.put("device", "${Build.MANUFACTURER} ${Build.MODEL}")
        if (error != null) {
            report.put("error", JSONObject().put("type", error.javaClass.name).put("message", Problems.scrub(error.message.orEmpty()).take(300)))
            val stack = error.stackTrace.take(40).joinToString("\n") { "at $it" }
            val cause = error.cause?.let { "\nCaused by ${it.javaClass.name}: ${Problems.scrub(it.message.orEmpty()).take(160)}" }.orEmpty()
            report.put("stack", Problems.scrub(stack + cause))
        }
        if (!note.isNullOrBlank()) report.put("note", Problems.scrub(note).take(600))
        report.put("recent", JSONArray(recent(context)))
        report.put("health", AppHealth.snapshot(context))
        return report
    }
}

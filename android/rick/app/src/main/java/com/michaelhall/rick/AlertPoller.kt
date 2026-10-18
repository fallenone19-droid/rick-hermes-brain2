package com.michaelhall.rick

import android.content.Context
import org.json.JSONArray

/**
 * One check of the PC's alert list. Used by the always-on watcher, the 15-minute backup job, the "Check now" and
 * "Send test notification" buttons. Never throws: every failure becomes a result and a health note.
 */
object AlertPoller {
    private const val SEEN_PREFS = "rick_alert_seen"
    private const val MAX_POSTED_PER_CHECK = 8
    private val lock = Any()

    data class Result(val ok: Boolean, val posted: Int, val message: String)

    fun pollOnce(context: Context, via: String): Result = synchronized(lock) {
        val app = context.applicationContext
        try {
            Notifier.ensureChannels(app)
            val token = SessionStore(app).token()
            if (token == null) {
                AppHealth.recordPoll(app, via, false, "Not signed in")
                return Result(false, 0, "Not signed in. Open Rick and sign in.")
            }
            val allowed = AppHealth.notificationsAllowed(app)
            val alerts = RickApi(token).alerts(via, allowed).optJSONArray("alerts") ?: JSONArray()
            val prefs = app.getSharedPreferences(SEEN_PREFS, Context.MODE_PRIVATE)
            val fresh = mutableListOf<org.json.JSONObject>()
            val current = HashSet<String>()
            for (i in 0 until alerts.length()) {
                val item = alerts.optJSONObject(i) ?: continue
                val id = item.optString("id")
                if (id.isEmpty() || id == "quiet") continue
                current.add(id)
                // Only a row the PC marked "push" may buzz the phone; everything else is just in the Alerts list.
                if (item.optBoolean("push", false) && prefs.getString(id, "") != item.optString("revision", id)) fresh.add(item)
            }
            val editor = prefs.edit()
            var posted = 0
            if (allowed) {
                // Newest few are shown; older unseen ones are marked seen so a long gap does not bury the phone.
                for (item in fresh) editor.putString(item.optString("id"), item.optString("revision", item.optString("id")))
                for (item in fresh.takeLast(MAX_POSTED_PER_CHECK)) {
                    val shown = Notifier.postAlert(
                        app,
                        item.optString("id"),
                        item.optString("title", "Rick"),
                        item.optString("body"),
                        item.optString("screen", "Alerts"),
                    )
                    if (shown) posted += 1
                }
            }
            for (key in prefs.all.keys) if (key !in current && prefs.all.size > 200) editor.remove(key)
            editor.apply()
            val note = when {
                !allowed -> "OK, but notifications are off for Rick"
                else -> "OK, ${alerts.length()} alert(s), $posted new"
            }
            AppHealth.recordPoll(app, via, true, note)
            Result(true, posted, note)
        } catch (error: Throwable) {
            val message = Problems.friendly(error)
            CrashReporter.handled(app, "check alerts ($via)", error)
            AppHealth.recordPoll(app, via, false, message)
            if (Problems.isSignedOut(error)) announceSignedOut(app)
            Result(false, 0, message)
        }
    }

    /** Tell the user once a day that the phone needs a fresh sign-in, instead of failing silently. */
    private fun announceSignedOut(app: Context) {
        try {
            val prefs = app.getSharedPreferences(SEEN_PREFS, Context.MODE_PRIVATE)
            val today = java.time.LocalDate.now().toString()
            if (prefs.getString("signed-out", "") == today) return
            if (Notifier.postAlert(app, "signed-out", "Rick needs you to sign in", "Open Rick and sign in again so alerts keep coming.", "Home")) {
                prefs.edit().putString("signed-out", today).apply()
            }
        } catch (_: Throwable) {
            /* nothing more to do */
        }
    }
}

package com.michaelhall.rick

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.os.IBinder
import org.json.JSONArray
import org.json.JSONObject

class WatchService : Service() {
    private var stopped = false
    private var worker: Thread? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(WATCH_CHANNEL, "Rick", NotificationManager.IMPORTANCE_LOW),
        )
        manager.createNotificationChannel(
            NotificationChannel(ALERT_CHANNEL, "Rick alerts", NotificationManager.IMPORTANCE_HIGH),
        )
        val open = openIntent("Home", 40)
        val note = Notification.Builder(this, WATCH_CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Rick")
            .setContentText("Watching for alerts.")
            .setContentIntent(open)
            .build()
        startForeground(41, note)
        if (worker?.isAlive != true) {
            stopped = false
            worker = Thread {
                while (!stopped) {
                    poll(manager)
                    try {
                        Thread.sleep(POLL_MS)
                    } catch (_: InterruptedException) {
                        break
                    }
                }
            }
            worker?.start()
        }
        return START_STICKY
    }

    private fun poll(manager: NotificationManager) {
        try {
            val token = SessionStore(this).token() ?: return
            val alerts = RickApi(token).alerts().optJSONArray("alerts") ?: JSONArray()
            val prefs = getSharedPreferences(SEEN_PREFS, MODE_PRIVATE)
            val editor = prefs.edit()
            for (i in 0 until alerts.length()) {
                val item = alerts.optJSONObject(i) ?: continue
                notifyOne(manager, prefs, editor, item)
            }
            editor.apply()
        } catch (_: Exception) {
            /* the next pass tries again */
        }
    }

    private fun notifyOne(
        manager: NotificationManager,
        prefs: android.content.SharedPreferences,
        editor: android.content.SharedPreferences.Editor,
        item: JSONObject,
    ) {
        val id = item.optString("id")
        if (id.isEmpty() || id == "quiet") return
        val revision = item.optString("revision", id)
        if (prefs.getString(id, "") == revision) return
        val screen = item.optString("screen", "Alerts")
        manager.notify(
            noteId(id),
            Notification.Builder(this, ALERT_CHANNEL)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(item.optString("title", "Rick"))
                .setContentText(item.optString("body"))
                .setAutoCancel(true)
                .setContentIntent(openIntent(screen, id.hashCode()))
                .build(),
        )
        editor.putString(id, revision)
    }

    private fun openIntent(screen: String, request: Int): PendingIntent {
        val intent = Intent(this, MainActivity::class.java)
            .putExtra(EXTRA_SCREEN, screen)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return PendingIntent.getActivity(
            this,
            request,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    override fun onDestroy() {
        stopped = true
        worker?.interrupt()
        super.onDestroy()
    }

    companion object {
        const val EXTRA_SCREEN = "screen"
        private const val WATCH_CHANNEL = "rick-watch"
        private const val ALERT_CHANNEL = "rick-alerts"
        private const val SEEN_PREFS = "rick_alert_seen"
        private const val POLL_MS = 2 * 60 * 1000L

        fun noteId(alertId: String): Int = 1000 + ((alertId.hashCode() and 0x7fffffff) % 20000)
    }
}

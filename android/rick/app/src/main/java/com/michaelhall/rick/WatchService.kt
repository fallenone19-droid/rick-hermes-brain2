package com.michaelhall.rick

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.os.IBinder
import org.json.JSONArray

class WatchService : Service() {
    private var stopped = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val channelId = "rick-watch"
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(channelId, "Rick", NotificationManager.IMPORTANCE_DEFAULT),
        )
        val open = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE,
        )
        val note = Notification.Builder(this, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Rick")
            .setContentText("Watching for approvals.")
            .setContentIntent(open)
            .build()
        startForeground(41, note)
        Thread {
            while (!stopped) {
                try {
                    val token = SessionStore(this).token()
                    if (token != null) {
                        val alerts = RickApi(token).alerts().optJSONArray("alerts") ?: JSONArray()
                        for (i in 0 until alerts.length()) {
                            val item = alerts.getJSONObject(i)
                            if (item.optString("title") == "Needs your approval") {
                                manager.notify(
                                    42,
                                    Notification.Builder(this, channelId)
                                        .setSmallIcon(android.R.drawable.ic_dialog_info)
                                        .setContentTitle(item.optString("title"))
                                        .setContentText(item.optString("body"))
                                        .setContentIntent(open)
                                        .build(),
                                )
                            }
                        }
                    }
                } catch (_: Exception) {
                    /* the next pass tries again */
                }
                try {
                    Thread.sleep(15 * 60 * 1000L)
                } catch (_: InterruptedException) {
                    break
                }
            }
        }.start()
        return START_STICKY
    }

    override fun onDestroy() {
        stopped = true
        super.onDestroy()
    }
}

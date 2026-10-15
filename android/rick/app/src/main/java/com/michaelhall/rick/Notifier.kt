package com.michaelhall.rick

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent

/** Notification channels and the alert notification itself. */
object Notifier {
    const val WATCH_CHANNEL = "rick-watch"
    const val ALERT_CHANNEL = "rick-alerts"
    const val EXTRA_SCREEN = "screen"

    fun ensureChannels(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(WATCH_CHANNEL, "Rick is watching", NotificationManager.IMPORTANCE_LOW))
        val alerts = NotificationChannel(ALERT_CHANNEL, "Rick alerts", NotificationManager.IMPORTANCE_HIGH)
        alerts.description = "New approvals and urgent problems"
        alerts.enableVibration(true)
        manager.createNotificationChannel(alerts)
    }

    fun openIntent(context: Context, screen: String, request: Int): PendingIntent {
        val intent = Intent(context, MainActivity::class.java)
            .putExtra(EXTRA_SCREEN, screen)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return PendingIntent.getActivity(context, request, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    fun noteId(alertId: String): Int = 1000 + ((alertId.hashCode() and 0x7fffffff) % 20000)

    /** Returns true when the system accepted it. False when notifications are off for Rick. */
    fun postAlert(context: Context, id: String, title: String, body: String, screen: String): Boolean {
        val manager = context.getSystemService(NotificationManager::class.java)
        if (!manager.areNotificationsEnabled()) return false
        val note = Notification.Builder(context, ALERT_CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(Notification.BigTextStyle().bigText(body))
            .setCategory(Notification.CATEGORY_MESSAGE)
            .setWhen(System.currentTimeMillis())
            .setAutoCancel(true)
            .setContentIntent(openIntent(context, screen, id.hashCode()))
            .build()
        manager.notify(noteId(id), note)
        return true
    }
}

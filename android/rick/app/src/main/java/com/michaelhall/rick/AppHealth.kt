package com.michaelhall.rick

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.time.Instant

/** What the alert watcher last did, and whether the phone is set up so alerts can reach it. Shown in the app and in reports. */
object AppHealth {
    private const val PREFS = "rick_health"

    fun recordPoll(context: Context, via: String, ok: Boolean, message: String) {
        try {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("pollAt", Instant.now().toString())
                .putString("pollVia", via)
                .putBoolean("pollOk", ok)
                .putString("pollMessage", Problems.scrub(message).take(160))
                .apply()
        } catch (_: Throwable) {
            /* health notes are best effort */
        }
    }

    fun notificationsAllowed(context: Context): Boolean {
        val permission = Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        val manager = context.getSystemService(NotificationManager::class.java)
        return permission && manager.areNotificationsEnabled()
    }

    fun alertChannelOn(context: Context): Boolean {
        val channel = context.getSystemService(NotificationManager::class.java).getNotificationChannel(Notifier.ALERT_CHANNEL)
        return channel == null || channel.importance != NotificationManager.IMPORTANCE_NONE
    }

    fun batteryUnrestricted(context: Context): Boolean =
        context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)

    fun snapshot(context: Context): JSONObject {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return JSONObject()
            .put("notificationsAllowed", notificationsAllowed(context).toString())
            .put("alertChannelOn", alertChannelOn(context).toString())
            .put("batteryUnrestricted", batteryUnrestricted(context).toString())
            .put("lastCheck", prefs.getString("pollAt", "never").orEmpty())
            .put("lastCheckBy", prefs.getString("pollVia", "").orEmpty())
            .put("lastCheckOk", prefs.getBoolean("pollOk", false).toString())
            .put("lastCheckNote", prefs.getString("pollMessage", "").orEmpty())
    }

    /** One plain sentence about the watcher for the Alerts screen. */
    fun watcherLine(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val at = prefs.getString("pollAt", null) ?: return "The watcher has not checked yet."
        val minutes = try {
            ((System.currentTimeMillis() - Instant.parse(at).toEpochMilli()) / 60000).coerceAtLeast(0)
        } catch (_: Throwable) {
            -1
        }
        val ago = if (minutes < 0) "recently" else if (minutes == 0L) "just now" else "$minutes min ago"
        return if (prefs.getBoolean("pollOk", false)) "The watcher last checked $ago."
        else "The watcher's last check ($ago) failed: ${prefs.getString("pollMessage", "").orEmpty()}"
    }
}

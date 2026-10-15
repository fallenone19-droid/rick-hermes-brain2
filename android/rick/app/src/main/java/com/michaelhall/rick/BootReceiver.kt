package com.michaelhall.rick

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

/** After a restart or an app update, bring the watcher and the backup job back without opening the app. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        PollJobService.schedule(context)
        try {
            ContextCompat.startForegroundService(context, Intent(context, WatchService::class.java))
        } catch (error: Throwable) {
            CrashReporter.handled(context, "restart the watcher", error)
        }
    }
}

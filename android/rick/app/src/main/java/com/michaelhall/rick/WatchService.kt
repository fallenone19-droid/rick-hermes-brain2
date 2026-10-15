package com.michaelhall.rick

import android.app.Notification
import android.app.Service
import android.content.Intent
import android.os.IBinder
import android.os.PowerManager

/**
 * The always-on watcher. It checks the PC every minute and posts a notification for each new approval.
 * Nothing in here can crash the app: every step is guarded, and a failed start is recorded, not thrown.
 */
class WatchService : Service() {
    @Volatile private var stopped = false
    private var worker: Thread? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        try {
            Notifier.ensureChannels(this)
            val note = Notification.Builder(this, Notifier.WATCH_CHANNEL)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("Rick")
                .setContentText("Watching for approvals and alerts.")
                .setContentIntent(Notifier.openIntent(this, "Home", 40))
                .build()
            startForeground(41, note)
        } catch (error: Throwable) {
            // Android refuses a foreground start from the background at times. Record it; the 15-minute backup job still runs.
            CrashReporter.handled(this, "start the watcher", error)
            AppHealth.recordPoll(this, "service", false, "The watcher could not start: ${Problems.friendly(error)}")
            stopSelf()
            return START_NOT_STICKY
        }
        if (intent?.action == ACTION_CHECK_NOW) worker?.interrupt()
        if (worker?.isAlive != true) {
            stopped = false
            worker = Thread({ loop() }, "rick-watcher").also { it.isDaemon = true; it.start() }
        }
        return START_STICKY
    }

    private fun loop() {
        while (!stopped) {
            var lock: PowerManager.WakeLock? = null
            try {
                lock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "rick:check")
                lock.acquire(30_000L)
                AlertPoller.pollOnce(this, "service")
            } catch (error: Throwable) {
                CrashReporter.handled(this, "watcher loop", error)
            } finally {
                try {
                    if (lock?.isHeld == true) lock.release()
                } catch (_: Throwable) {
                    /* already released */
                }
            }
            try {
                Thread.sleep(CHECK_EVERY_MS)
            } catch (_: InterruptedException) {
                if (stopped) break
            }
        }
    }

    override fun onDestroy() {
        stopped = true
        worker?.interrupt()
        super.onDestroy()
    }

    companion object {
        const val ACTION_CHECK_NOW = "com.michaelhall.rick.CHECK_NOW"
        private const val CHECK_EVERY_MS = 60 * 1000L
    }
}

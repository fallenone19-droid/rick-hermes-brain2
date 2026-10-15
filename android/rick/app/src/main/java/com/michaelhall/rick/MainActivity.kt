package com.michaelhall.rick

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.mutableStateOf
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import java.io.File
import java.security.MessageDigest

class MainActivity : ComponentActivity() {
    val screenRequest = mutableStateOf("Home")
    private val askNotifications = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        screenRequest.value = intent?.getStringExtra(Notifier.EXTRA_SCREEN) ?: "Home"
        CrashReporter.screen = screenRequest.value
        Notifier.ensureChannels(this)
        askForNotificationsIfNeeded()
        startWatcher()
        PollJobService.schedule(this)
        setContent { RickApp(this) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        screenRequest.value = intent.getStringExtra(Notifier.EXTRA_SCREEN) ?: "Alerts"
    }

    override fun onResume() {
        super.onResume()
        // Coming back to the app is a good moment to make sure the watcher is alive.
        startWatcher()
    }

    fun askForNotificationsIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    fun startWatcher(checkNow: Boolean = false) {
        try {
            val intent = Intent(this, WatchService::class.java)
            if (checkNow) intent.action = WatchService.ACTION_CHECK_NOW
            ContextCompat.startForegroundService(this, intent)
        } catch (error: Throwable) {
            CrashReporter.handled(this, "start the watcher", error)
        }
    }

    /** Opens Android's own notification settings for Rick. */
    fun openNotificationSettings() {
        try {
            startActivity(
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
        } catch (error: Throwable) {
            CrashReporter.handled(this, "open notification settings", error)
        }
    }

    /** Asks Android to stop putting Rick to sleep, so alerts arrive while the phone is idle. */
    fun requestUnrestrictedBattery() {
        try {
            startActivity(
                Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
        } catch (error: Throwable) {
            CrashReporter.handled(this, "ask for unrestricted battery", error)
            try {
                startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (_: Throwable) {
                /* the user can still open it from Android settings */
            }
        }
    }

    /** Downloads the update, checks it is the same app signed by the same key, then opens Android's installer. */
    fun offerUpdate(versionCode: Int, sha256: String, path: String, onStatus: (String) -> Unit) {
        Thread {
            try {
                runOnUiThread { onStatus("Downloading build $versionCode.") }
                val dir = File(cacheDir, "updates").apply { mkdirs() }
                val apk = File(dir, "Rick-$versionCode.apk")
                RickApi(SessionStore(this).token()).downloadUpdate(path, apk)
                val digest = MessageDigest.getInstance("SHA-256").digest(apk.readBytes())
                    .joinToString("") { "%02x".format(it) }
                if (!digest.equals(sha256, ignoreCase = true)) {
                    runOnUiThread { onStatus("The download did not match what the PC offered, so it was not installed. Tap Refresh and try again.") }
                    return@Thread
                }
                if (!sameSigner(apk)) {
                    runOnUiThread { onStatus("This update is not signed by the same key as the installed Rick, so Android would refuse it. It was not installed.") }
                    return@Thread
                }
                val uri = FileProvider.getUriForFile(this, "com.michaelhall.rick.files", apk)
                val install = Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                runOnUiThread {
                    onStatus("Opening the Android installer. Tap Install, then open Rick again.")
                    startActivity(install)
                }
            } catch (error: Throwable) {
                CrashReporter.handled(this, "download the update", error)
                runOnUiThread { onStatus(Problems.friendly(error)) }
            }
        }.start()
    }

    private fun sameSigner(apk: File): Boolean {
        val flags = PackageManager.GET_SIGNING_CERTIFICATES
        val incoming = packageManager.getPackageArchiveInfo(apk.absolutePath, flags)
            ?.signingInfo?.apkContentsSigners ?: return false
        val mine = packageManager.getPackageInfo(packageName, flags)
            .signingInfo?.apkContentsSigners ?: return false
        if (incoming.isEmpty() || mine.isEmpty()) return false
        return incoming[0].toByteArray().contentEquals(mine[0].toByteArray())
    }
}

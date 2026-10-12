package com.michaelhall.rick

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import java.io.File
import java.security.MessageDigest

class MainActivity : ComponentActivity() {
    private val askNotifications = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            try {
                File(filesDir, "crash-report.txt").writeText(error.stackTraceToString())
            } catch (_: Exception) {
                /* keep the original crash */
            }
            previous?.uncaughtException(thread, error)
        }
        Thread {
            val report = File(filesDir, "crash-report.txt")
            if (!report.exists()) return@Thread
            try {
                RickApi(SessionStore(this).token()).uploadCrash(report.readText())
                report.delete()
            } catch (_: Exception) {
                /* try again next launch */
            }
        }.start()
        ContextCompat.startForegroundService(this, Intent(this, WatchService::class.java))
        setContent { RickApp(this) }
    }

    fun offerUpdate(versionCode: Int, sha256: String, path: String) {
        Thread {
            val dir = File(cacheDir, "updates").apply { mkdirs() }
            val apk = File(dir, "Rick-$versionCode.apk")
            RickApi(SessionStore(this).token()).downloadUpdate(path, apk)
            val digest = MessageDigest.getInstance("SHA-256").digest(apk.readBytes())
                .joinToString("") { "%02x".format(it) }
            if (!digest.equals(sha256, ignoreCase = true)) return@Thread
            if (!sameSigner(apk)) return@Thread
            val uri = FileProvider.getUriForFile(this, "com.michaelhall.rick.files", apk)
            val install = Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            runOnUiThread { startActivity(install) }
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

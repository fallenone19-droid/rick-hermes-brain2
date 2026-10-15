package com.michaelhall.rick

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKeys

/**
 * The saved sign-in. Android's secure storage can fail after a restore or a lock-screen change; that must never crash
 * the app, so a failure here means "signed out", and a broken store is cleared and rebuilt.
 */
class SessionStore(private val context: Context) {
    private val prefs: SharedPreferences? = open()

    private fun create(): SharedPreferences = EncryptedSharedPreferences.create(
        "rick_session",
        MasterKeys.getOrCreate(MasterKeys.AES256_GCM_SPEC),
        context,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    private fun open(): SharedPreferences? = try {
        create()
    } catch (first: Throwable) {
        CrashReporter.handled(context, "open the saved sign-in", first)
        try {
            context.deleteSharedPreferences("rick_session")
            create()
        } catch (_: Throwable) {
            null
        }
    }

    fun token(): String? = try {
        prefs?.getString("token", null)
    } catch (_: Throwable) {
        null
    }

    fun save(token: String) {
        val store = prefs ?: throw ApiException(0, "The phone's secure storage is not available. Restart the phone and try again.")
        store.edit().putString("token", token).apply()
    }

    fun clear() {
        try {
            prefs?.edit()?.remove("token")?.apply()
        } catch (_: Throwable) {
            /* already signed out */
        }
    }
}
